import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { readProducts } from '@/lib/productCatalog';
import { readSheetPromoCodes } from '@/lib/stockSheet';
import { getEffectiveShippingCost } from '@/lib/constants';
import { createOrderWithBusinessCardPromo, isBusinessCardPromoAvailable, listOrdersFromDb, markAbandonedCartsRecoveredByEmail, upsertOrderInDb } from '@/lib/ordersDb';
import { checkRateLimit } from '@/lib/rateLimit';
import { validateOrderPostalCodes } from '@/lib/postalValidation';
import { validateCustomer, validateShippingAddress, validateStockAvailability } from '@/lib/orderValidation';
import { getIdempotencyKey, getCachedOrder, setCachedOrder } from '@/lib/idempotency';
import { normalizeCartItemsWithTrustedPrices } from '@/lib/trustedCartPricing';
import { createOrderConfirmationToken } from '@/lib/orderConfirmationToken';
import { buildSafeApiError } from '@/lib/apiError';
import { sendPendingManualEtransferNotifications, type FulfillmentOrder } from '@/lib/orderFulfillment';
import { createOrderTask } from '@/lib/wrike';
import { decidePaymentPathWithFeatureFlag, getVerifiedFriendsFamilyEmailFromCookie } from '@/lib/friendsFamily';
import { createAffiliateCommissionSnapshot } from '@/lib/affiliateCommissions';
import { prepareMetaOrderTracking } from '@/lib/metaConversions';
import { calculateCheckoutPricing } from '@/lib/checkoutPricing';

interface OrderPayload {
	customer: {
		firstName: string;
		lastName: string;
		country: string;
		email: string;
		address: string;
		addressLine2: string;
		city: string;
		province: string;
		zipCode: string;
		orderNotes: string;
	};
	shipToDifferentAddress: boolean;
	shippingAddress?: {
		address: string;
		addressLine2: string;
		city: string;
		province: string;
		zipCode: string;
	};
	shippingMethod: 'express';
	paymentMethod: 'etransfer' | 'creditcard';
	cardFee?: number;
	subtotal: number;
	shippingCost: number;
	discountAmount?: number;
	promoCode?: string;
	total: number;
	cartItems: Array<{
		id: number | string;
		name: string;
		price: number;
		quantity: number;
		image: string;
		description: string;
	}>;
}

function requireOrdersApiKey(request: Request): boolean {
	const key = process.env.ORDERS_API_KEY;
	if (!key) return false;
	const provided =
		request.headers.get('x-api-key') ??
		request.headers
			.get('authorization')
			?.replace(/^Bearer\s+/i, '')
			.trim();
	return provided === key;
}

export async function GET(request: Request) {
	try {
		if (!requireOrdersApiKey(request)) {
			return NextResponse.json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
		}
		const orders = await listOrdersFromDb();
		const sorted = [...orders].sort((a, b) => {
			const aT = String(a.createdAt ?? '');
			const bT = String(b.createdAt ?? '');
			return bT.localeCompare(aT);
		});
		return NextResponse.json({ ok: true, orders: sorted });
	} catch (error) {
		const safe = buildSafeApiError({ defaultMessage: 'Failed to read orders.', error, logLabel: 'orders:get' });
		return NextResponse.json({ ok: false, error: safe.message, errorId: safe.errorId }, { status: 500 });
	}
}

const CHECKOUT_RATE_LIMIT = 10;
const CHECKOUT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export async function POST(request: Request) {
	try {
		const { allowed } = checkRateLimit(request, 'checkout', CHECKOUT_RATE_LIMIT, CHECKOUT_WINDOW_MS);
		if (!allowed) {
			return NextResponse.json({ ok: false, error: 'Too many requests. Please try again later.' }, { status: 429 });
		}

		const rawPayload = (await request.json()) as OrderPayload & { company?: string; idempotencyKey?: string };
		const checkoutHost = (request.headers.get('host') ?? new URL(request.url).host).toLowerCase();
		const isLocalCheckout = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(checkoutHost);
		const hasLiveOrderNotifications =
			String(process.env.ENABLE_WRIKE_INTEGRATION ?? '').toLowerCase() === 'true' ||
			String(process.env.ENABLE_EMAIL_NOTIFICATIONS ?? '').toLowerCase() !== 'false';
		if (isLocalCheckout && rawPayload.paymentMethod === 'etransfer' && hasLiveOrderNotifications) {
			return NextResponse.json(
				{ ok: false, error: 'Place e-Transfer orders on puretide.ca to use the payment and fulfillment workflow.' },
				{ status: 409 },
			);
		}

		const idemKey = getIdempotencyKey(request, rawPayload);
		if (idemKey) {
			const cached = await getCachedOrder(idemKey);
			if (cached) {
				const confirmationToken = createOrderConfirmationToken(cached.orderNumber);
				return NextResponse.json({
					ok: true,
					orderNumber: cached.orderNumber,
					orderId: cached.orderId,
					confirmationToken,
				});
			}
		}

		const { company: _hp, idempotencyKey: _idem, ...orderPayload } = rawPayload;

		// Validate cart
		if (!Array.isArray(orderPayload.cartItems) || orderPayload.cartItems.length === 0) {
			return NextResponse.json({ ok: false, error: 'Invalid cart' }, { status: 400 });
		}

		const postalError = validateOrderPostalCodes(orderPayload);
		if (postalError) {
			return NextResponse.json({ ok: false, error: postalError }, { status: 400 });
		}
		if (orderPayload.shipToDifferentAddress) {
			const shippingError = validateShippingAddress(orderPayload.shippingAddress);
			if (shippingError) {
				return NextResponse.json({ ok: false, error: shippingError }, { status: 400 });
			}
		}

		const customerError = validateCustomer(orderPayload.customer);
		if (customerError) {
			return NextResponse.json({ ok: false, error: customerError }, { status: 400 });
		}

		let stockError: string | null;
		try {
			stockError = await validateStockAvailability(
				orderPayload.cartItems.map((item) => ({ id: String(item.id), name: item.name, quantity: item.quantity })),
				readProducts,
			);
		} catch (error) {
			return NextResponse.json(
				{
					ok: false,
					error: 'Unable to verify product availability. Please try again later.',
				},
				{ status: 503 },
			);
		}
		if (stockError) {
			return NextResponse.json({ ok: false, error: stockError }, { status: 400 });
		}

		// Validate credit card limit
		if (orderPayload.paymentMethod === 'creditcard' && orderPayload.total > 500) {
			return NextResponse.json(
				{
					ok: false,
					error: 'Credit card payments are limited to $500 per transaction. Please select another payment method.',
				},
				{ status: 400 },
			);
		}
		const products = await readProducts();
		const trustedCart = normalizeCartItemsWithTrustedPrices(orderPayload.cartItems, products);
		if (!trustedCart.ok) {
			return NextResponse.json({ ok: false, error: trustedCart.error }, { status: 400 });
		}
		const trustedCartItems = trustedCart.items;

		const destinationZipCode = orderPayload.shipToDifferentAddress ? orderPayload.shippingAddress?.zipCode : orderPayload.customer.zipCode;
		const destinationProvince = orderPayload.shipToDifferentAddress ? orderPayload.shippingAddress?.province : orderPayload.customer.province;
		const promoCodes = await readSheetPromoCodes();
		const pricing = calculateCheckoutPricing({
			trustedCartItems,
			promoCodes,
			requestedPromoCode: orderPayload.promoCode,
			paymentMethod: orderPayload.paymentMethod,
			baseShippingCost: getEffectiveShippingCost(destinationZipCode, destinationProvince),
		});
		if (!pricing.ok) return NextResponse.json({ ok: false, error: pricing.error }, { status: 400 });
		const { cartItems, appliedPromo, subtotal, shippingCost, discountAmount, cardFee, total } = pricing;
		if (appliedPromo?.businessCardPromo && appliedPromo.discount !== 25 && appliedPromo.discount !== 30) {
			return NextResponse.json({ ok: false, error: 'Business-card discount must be 25% or 30%.' }, { status: 400 });
		}
		const normalizedCustomer = {
			...orderPayload.customer,
			email: String(orderPayload.customer.email ?? '').trim(),
		};

		const payload: OrderPayload = {
			...orderPayload,
			customer: normalizedCustomer,
			cartItems: cartItems.map((item) => ({ ...item, id: item.id })),
			subtotal,
			shippingCost,
			discountAmount,
			promoCode: appliedPromo?.code,
			cardFee,
			total,
		};

		const orderNumber = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
		const orderId = `order_${orderNumber}`;
		const createdAt = new Date().toISOString();
		const metaTracking = prepareMetaOrderTracking(request);
		const etransferProviderRaw = String(process.env.ETRANSFER_PROVIDER ?? 'manual');
		const etransferProvider = etransferProviderRaw.toLowerCase() === 'bluepeak' ? 'bluepeak' : 'manual';
		const verifiedFriendsFamilyEmail = getVerifiedFriendsFamilyEmailFromCookie(request.headers.get('cookie'));
		const paymentPath =
			orderPayload.paymentMethod === 'etransfer'
				? decidePaymentPathWithFeatureFlag({
						etransferProvider,
						customerEmail: normalizedCustomer.email,
						verifiedFriendsFamilyEmail,
					})
				: undefined;

		console.info(
			JSON.stringify({
				label: 'orders:create:family_friends_debug',
				orderNumber,
				customerEmail: normalizedCustomer.email,
				verifiedFriendsFamilyEmail,
				isFamilyFriend: Boolean(verifiedFriendsFamilyEmail && verifiedFriendsFamilyEmail === normalizedCustomer.email),
				paymentMethod: orderPayload.paymentMethod,
				paymentPath,
				etransferProvider,
			}),
		);
		const orderRecord = {
			id: orderId,
			orderNumber,
			createdAt,
			...metaTracking,
			paymentStatus: 'pending' as const,
			paymentProvider: orderPayload.paymentMethod === 'etransfer' && paymentPath === 'bluepeak' ? 'bluepeak' : undefined,
			etransfer:
				orderPayload.paymentMethod === 'etransfer'
					? paymentPath === 'bluepeak'
						? {
								provider: 'bluepeak',
								status: 'awaiting_payment',
								depositEmail: '',
								currency: 'CAD',
								amountExpected: Number(total).toFixed(2),
								amountReceived: '0.00',
								paymentReference: orderNumber,
								paidAt: null,
							}
						: {
								provider: 'manual',
								currency: 'CAD',
								amountExpected: Number(total).toFixed(2),
								amountReceived: '0.00',
								paymentReference: orderNumber,
								paidAt: null,
							}
					: undefined,
			paymentPath,
			...payload,
			affiliateCommission: createAffiliateCommissionSnapshot(appliedPromo, payload),
			businessCardAttribution: appliedPromo?.businessCardPromo ? {
				code: appliedPromo.code,
				discountPercentage: appliedPromo.discount,
				affiliateName: appliedPromo.affiliateName ?? '',
				commissionPercentage: appliedPromo.commissionPercentage ?? 0,
			} : undefined,
		};

		console.info(
			JSON.stringify({
				label: 'orders:create:payment_flow',
				orderNumber,
				paymentMethod: orderPayload.paymentMethod,
				etransferProviderRaw,
				etransferProvider,
				storedEtransferProvider: (orderRecord as unknown as { etransfer?: { provider?: string } }).etransfer?.provider ?? null,
			}),
		);

		// Save order to DB first so it's always stored even if email fails
		if (appliedPromo?.businessCardPromo) {
			if (!(await isBusinessCardPromoAvailable(normalizedCustomer.email)) || !(await createOrderWithBusinessCardPromo(orderRecord as Record<string, unknown>, appliedPromo.code, normalizedCustomer.email))) {
				return NextResponse.json({ ok: false, error: 'This business-card offer has already been used by this email.' }, { status: 409 });
			}
		} else {
			await upsertOrderInDb(orderRecord as Record<string, unknown>);
		}
		await markAbandonedCartsRecoveredByEmail(normalizedCustomer.email, createdAt);

		// Generate confirmation token and return immediately to avoid request timeouts.
		// Slow downstream side-effects (emails, sheets, Wrike) run asynchronously below.
		if (idemKey) await setCachedOrder(idemKey, orderRecord.orderNumber, orderRecord.id);
		const confirmationToken = createOrderConfirmationToken(orderRecord.orderNumber);
		const response = NextResponse.json({ ok: true, orderId: orderRecord.id, orderNumber: orderRecord.orderNumber, confirmationToken });

		const emailEnabled = String(process.env.ENABLE_EMAIL_NOTIFICATIONS ?? '').toLowerCase() !== 'false';
		const wrikeEnabled = String(process.env.ENABLE_WRIKE_INTEGRATION ?? '').toLowerCase() === 'true';
		const isManualEtransfer =
			orderPayload.paymentMethod === 'etransfer' && (paymentPath === 'manual' || paymentPath === 'manual_friends_family');
		if (isManualEtransfer && (emailEnabled || wrikeEnabled)) {
			void (async () => {
				try {
					const fulfillmentOrder = {
						...(orderRecord as unknown as Record<string, unknown>),
						paymentMethod: 'etransfer',
						cardFee,
					} as unknown as FulfillmentOrder;
					const pendingEmailResult = emailEnabled
						? await sendPendingManualEtransferNotifications(fulfillmentOrder)
						: {
								emailStatus: { sent: false, skipped: true },
								adminEmailStatus: { sent: false, skipped: true },
							};
					const task = wrikeEnabled
						? await createOrderTask({
						orderNumber: orderRecord.orderNumber,
						createdAt: orderRecord.createdAt,
						customer: orderRecord.customer,
						shipToDifferentAddress: orderRecord.shipToDifferentAddress,
						shippingAddress: orderRecord.shippingAddress,
						shippingMethod: orderRecord.shippingMethod,
						paymentMethod: 'etransfer',
						paymentPath,
						paymentConfirmed: false,
						cardFee,
						subtotal: orderRecord.subtotal,
						shippingCost: orderRecord.shippingCost,
						discountAmount: orderRecord.discountAmount,
						promoCode: orderRecord.promoCode,
						total: orderRecord.total,
						cartItems: orderRecord.cartItems,
							})
						: null;
					const wrikeTaskId = task && typeof task === 'object' && 'id' in task ? String(task.id) : '';
					await upsertOrderInDb({
						...(orderRecord as unknown as Record<string, unknown>),
						wrikeTaskId: wrikeTaskId || undefined,
						fulfillmentStatus: {
							stockUpdated: false,
							emailsSent: false,
							clientSynced: false,
							awaitingPayment: true,
						},
						emailStatus: pendingEmailResult.emailStatus,
						adminEmailStatus: pendingEmailResult.adminEmailStatus,
					});
				} catch (err) {
					console.error('[orders] Failed to create pending manual e-transfer Wrike task', err);
				}
			})();
		}

		// IMPORTANT: For e-transfer orders, fulfillment (emails, stock decrement, Wrike) must only
		// happen after payment is confirmed. Manual payments are confirmed through the
		// Manual payments are confirmed by the Wrike "Paid" task status (legacy "Transferred" field also works);
		// BluePeak payments are confirmed via webhook.
		// Credit card orders are created via /api/creditcard/create.

		return response;
	} catch (error) {
		const safe = buildSafeApiError({ defaultMessage: 'Failed to store order.', error, logLabel: 'orders:post' });
		return NextResponse.json({ ok: false, error: safe.message, errorId: safe.errorId }, { status: 500 });
	}
}
