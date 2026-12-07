import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { readProducts } from '@/lib/productCatalog';
import { readSheetPromoCodes } from '@/lib/stockSheet';
import { getEffectiveShippingCost } from '@/lib/constants';
import { BusinessCardPromoUsedError, completeCardPaymentReservation, getIdempotencyEntry, getOrderByOrderNumberFromDb, markAbandonedCartsRecoveredByEmail, reserveCardPaymentOrder, upsertOrderInDb, type IdempotencyEntry } from '@/lib/ordersDb';
import { checkRateLimit } from '@/lib/rateLimit';
import { validateOrderPostalCodes } from '@/lib/postalValidation';
import { validateCustomer, validateShippingAddress, validateStockAvailability } from '@/lib/orderValidation';
import { getIdempotencyKey } from '@/lib/idempotency';
import { normalizeCartItemsWithTrustedPrices } from '@/lib/trustedCartPricing';
import { createOrderConfirmationToken } from '@/lib/orderConfirmationToken';
import { buildSafeApiError } from '@/lib/apiError';
import { cardPaymentCheckoutUrl, CardPaymentsApiError, createHostedCardPayment, getCardPaymentByReference, getCardPaymentsConnection } from '@/lib/cardPaymentsApi';
import { paymentCountryCode, paymentRegionCode } from '@/lib/paymentAddress';
import { createAffiliateCommissionSnapshot } from '@/lib/affiliateCommissions';
import { prepareMetaOrderTracking } from '@/lib/metaConversions';
import { calculateCheckoutPricing } from '@/lib/checkoutPricing';
import { creditCardPaymentsEnabled } from '@/lib/creditCardAvailability';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface OrderPayload {
	customer: {
		firstName: string;
		lastName: string;
		country: string;
		email: string;
		phone?: string;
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
		id: string | number;
		name: string;
		price: number;
		quantity: number;
		image: string;
		description: string;
	}>;
}

const NO_STORE_HEADERS = {
	'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
	Pragma: 'no-cache',
	Expires: '0',
} as const;

function json(body: unknown, init: ResponseInit = {}) {
	const headers = new Headers(init.headers);
	for (const [key, value] of Object.entries(NO_STORE_HEADERS)) {
		headers.set(key, value);
	}
	return NextResponse.json(body, { ...init, headers });
}

async function resumeCardPayment(entry: IdempotencyEntry, payloadHash: string) {
	// Entries created before the payload-hash migration can still resume their
	// original checkout URL. Every new reservation binds the key to its payload.
	if (entry.payloadHash && entry.payloadHash !== payloadHash) return json({ ok: false, error: 'This checkout attempt was changed. Please start a new checkout.' }, { status: 409 });
	const order = await getOrderByOrderNumberFromDb(entry.orderNumber);
	if (!order || order.paymentStatus !== 'pending') return json({ ok: false, error: 'This payment has already been processed. Please check your order confirmation.' }, { status: 409 });
	let redirectUrl = entry.redirectUrl;
	if (!redirectUrl) {
		try {
			const payment = await getCardPaymentByReference(entry.orderNumber);
			redirectUrl = cardPaymentCheckoutUrl(payment, entry.orderNumber, Math.round(Number(order.total) * 100));
			await upsertOrderInDb({ ...order, cardPayments: { ...(order.cardPayments as Record<string, unknown> | undefined), id: payment.id, outcome: payment.outcome, final: payment.final } });
			await completeCardPaymentReservation(entry.key, entry.orderNumber, redirectUrl);
		} catch (error) {
			if (!(error instanceof CardPaymentsApiError && error.status === 404)) console.error(JSON.stringify({ label: 'creditcard:resume_failed', orderNumber: entry.orderNumber }));
			return json({ ok: false, error: 'Payment setup is still being verified. Please wait a moment before trying again.' }, { status: 503, headers: { 'Retry-After': '10' } });
		}
	}
	return json({ ok: true, redirectUrl, orderNumber: entry.orderNumber, confirmationToken: createOrderConfirmationToken(entry.orderNumber) });
}

export async function POST(request: Request) {
	if (!creditCardPaymentsEnabled()) {
		return json({ ok: false, error: 'Credit card payments are temporarily unavailable. Please use e-transfer.' }, { status: 503 });
	}
	const CHECKOUT_RATE_LIMIT = 10;
	const CHECKOUT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

	try {
		const { allowed, ip } = checkRateLimit(request, 'checkout', CHECKOUT_RATE_LIMIT, CHECKOUT_WINDOW_MS);
		if (!allowed) {
			return json({ ok: false, error: 'Too many requests. Please try again later.' }, { status: 429 });
		}

		const rawPayload = (await request.json()) as OrderPayload & { company?: string; idempotencyKey?: string };

		const idemKey = getIdempotencyKey(request, rawPayload);
		if (!idemKey || !/^[A-Za-z0-9_-]{20,128}$/.test(idemKey)) return json({ ok: false, error: 'A valid checkout attempt key is required.' }, { status: 400 });

		const { company: _hp, idempotencyKey: _idem, ...orderPayload } = rawPayload;
		const payloadHash = crypto.createHash('sha256').update(JSON.stringify(orderPayload)).digest('hex');
		const existingReservation = await getIdempotencyEntry(idemKey, 'card-payments:create');
		if (existingReservation) return resumeCardPayment(existingReservation, payloadHash);

		// This route is for credit card only; e-transfer uses POST /api/orders
		if (orderPayload.paymentMethod !== 'creditcard') {
			return json({ ok: false, error: 'Invalid payment method for this endpoint.' }, { status: 400 });
		}
		// Validate cart
		if (!Array.isArray(orderPayload.cartItems) || orderPayload.cartItems.length === 0) {
			return json({ ok: false, error: 'Invalid cart' }, { status: 400 });
		}

		const postalError = validateOrderPostalCodes(orderPayload);
		if (postalError) {
			return json({ ok: false, error: postalError }, { status: 400 });
		}
		if (orderPayload.shipToDifferentAddress) {
			const shippingError = validateShippingAddress(orderPayload.shippingAddress);
			if (shippingError) {
				return json({ ok: false, error: shippingError }, { status: 400 });
			}
		}

		const customerError = validateCustomer(orderPayload.customer);
		if (customerError) {
			return json({ ok: false, error: customerError }, { status: 400 });
		}
		const phone = String(orderPayload.customer.phone ?? '').trim();
		if (!/^\+?[0-9 ()-]{7,32}$/.test(phone)) {
			return json({ ok: false, error: 'A valid phone number is required for card payment.' }, { status: 400 });
		}
		const billingLine1 = [orderPayload.customer.address, orderPayload.customer.addressLine2].filter(Boolean).join(', ').trim();
		if (billingLine1.length > 256) {
			return json({ ok: false, error: 'Billing address is too long for card payment.' }, { status: 400 });
		}
		const shippingLine1 = orderPayload.shipToDifferentAddress
			? [orderPayload.shippingAddress?.address, orderPayload.shippingAddress?.addressLine2].filter(Boolean).join(', ').trim()
			: '';
		if (shippingLine1.length > 256) {
			return json({ ok: false, error: 'Shipping address is too long for card payment.' }, { status: 400 });
		}
		const ipAddress = ip;
		if (ipAddress === 'anonymous') {
			return json({ ok: false, error: 'Unable to verify your connection. Please try again.' }, { status: 400 });
		}

		let stockError: string | null;
		try {
			stockError = await validateStockAvailability(
				orderPayload.cartItems.map((item) => ({ id: String(item.id), name: item.name, quantity: item.quantity })),
				readProducts,
			);
		} catch (error) {
			return json(
				{
					ok: false,
					error: 'Unable to verify product availability. Please try again later.',
				},
				{ status: 503 },
			);
		}
		if (stockError) {
			return json({ ok: false, error: stockError }, { status: 400 });
		}

		// Validate credit card limit
		if (orderPayload.paymentMethod === 'creditcard' && orderPayload.total > 500) {
			return json(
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
			return json({ ok: false, error: trustedCart.error }, { status: 400 });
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
		if (!pricing.ok) return json({ ok: false, error: pricing.error }, { status: 400 });
		const { cartItems, appliedPromo, subtotal, shippingCost, discountAmount, cardFee, total } = pricing;
		if (appliedPromo?.businessCardPromo && appliedPromo.discount !== 25 && appliedPromo.discount !== 30) {
			return json({ ok: false, error: 'Business-card discount must be 25% or 30%.' }, { status: 400 });
		}
		const amountMinor = Math.round(total * 100);
		const connection = await getCardPaymentsConnection();
		if (process.env.NODE_ENV === 'production' && connection.environment !== 'live') {
			return json({ ok: false, error: 'Credit card payments are not yet available.' }, { status: 503 });
		}
		if (!connection.limits?.some((limit) => limit.currency === 'CAD' && amountMinor <= limit.max_amount_minor)) {
			return json({ ok: false, error: 'The payment amount is not supported.' }, { status: 400 });
		}

		// Reject tampered totals
		if (Math.abs(total - orderPayload.total) > 0.01) {
			return json({ ok: false, error: 'Order total mismatch. Please refresh and try again.' }, { status: 400 });
		}

		const payload: OrderPayload = {
			...orderPayload,
			cartItems: cartItems.map((item) => ({ ...item, id: item.id })),
			subtotal,
			shippingCost,
			discountAmount,
			promoCode: appliedPromo?.code,
			cardFee,
			total,
		};

		const orderNumber = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
		const orderId = `order_${crypto.randomUUID()}`;
		const createdAt = new Date().toISOString();
		const metaTracking = prepareMetaOrderTracking(request);

		const confirmationToken = createOrderConfirmationToken(orderNumber);
		const confirmationParams = new URLSearchParams({ orderNumber });
		if (confirmationToken) {
			confirmationParams.set('token', confirmationToken);
		}

		const isProduction = process.env.NODE_ENV === 'production';
		const configuredBaseUrl = process.env.APP_BASE_URL?.replace(/\/$/, '');
		if (isProduction && configuredBaseUrl !== 'https://puretide.ca') throw new Error('APP_BASE_URL must be https://puretide.ca for card payments');
		const tcompleteBase = isProduction ? configuredBaseUrl : (process.env.NGROK_URL ?? configuredBaseUrl);
		if (!tcompleteBase || !tcompleteBase.startsWith('https://')) throw new Error('An HTTPS APP_BASE_URL is required for card payments');
		const tcomplete = `${tcompleteBase.replace(/\/$/, '')}/order-confirmation?${confirmationParams.toString()}`;

		// Build order record
		const orderRecord = {
			id: orderId,
			orderNumber,
			createdAt,
			...metaTracking,
			paymentStatus: 'pending' as const,
			paymentProvider: 'gatewaylinx_api',
			...payload,
			affiliateCommission: createAffiliateCommissionSnapshot(appliedPromo, payload),
			businessCardAttribution: appliedPromo?.businessCardPromo ? {
				code: appliedPromo.code,
				discountPercentage: appliedPromo.discount,
				affiliateName: appliedPromo.affiliateName ?? '',
				commissionPercentage: appliedPromo.commissionPercentage ?? 0,
			} : undefined,
			cardPayments: {
				environment: connection.environment,
				final: false,
				nextCheckAt: new Date(Date.now() + 60_000).toISOString(),
			},
		};
		const reservation = await reserveCardPaymentOrder({
			key: idemKey,
			orderNumber,
			orderId,
			payloadHash,
			expiresAt: new Date(Date.now() + 25 * 60 * 1000).toISOString(),
		}, orderRecord as Record<string, unknown>, appliedPromo?.businessCardPromo ? { code: appliedPromo.code, email: payload.customer.email } : undefined);
		if (!reservation.reserved) return resumeCardPayment(reservation.entry, payloadHash);
		const country = paymentCountryCode(payload.customer.country);
		const payment = await createHostedCardPayment({
			reference: orderNumber,
			amountMinor,
			currency: 'CAD',
			merchant_redirect_url: tcomplete,
			customer: {
				first_name: payload.customer.firstName,
				last_name: payload.customer.lastName,
				email: payload.customer.email,
				phone,
				ip_address: ipAddress,
				billing_address: {
					line1: billingLine1,
					city: payload.customer.city,
					state: paymentRegionCode(payload.customer.province, country),
					postal_code: payload.customer.zipCode,
					country,
				},
			},
			shipping: {
				first_name: payload.customer.firstName,
				last_name: payload.customer.lastName,
				phone,
				address: payload.shipToDifferentAddress && payload.shippingAddress
					? {
						line1: payload.shippingAddress.address,
						...(payload.shippingAddress.addressLine2 ? { line2: payload.shippingAddress.addressLine2 } : {}),
						city: payload.shippingAddress.city,
						state: paymentRegionCode(payload.shippingAddress.province, country),
						postal_code: payload.shippingAddress.zipCode,
						country,
					}
					: {
						line1: payload.customer.address,
						...(payload.customer.addressLine2 ? { line2: payload.customer.addressLine2 } : {}),
						city: payload.customer.city,
						state: paymentRegionCode(payload.customer.province, country),
						postal_code: payload.customer.zipCode,
						country,
					},
			},
		});
		await upsertOrderInDb({ ...orderRecord, cardPayments: { ...orderRecord.cardPayments, id: payment.id, outcome: payment.outcome, final: payment.final, nextCheckAt: new Date(Date.now() + Math.max(60, payment.poll_after_seconds ?? 300) * 1000).toISOString() } });
		await markAbandonedCartsRecoveredByEmail(payload.customer.email, createdAt);

		console.log(
			JSON.stringify({
				label: 'creditcard:create',
				orderNumber,
				total,
				paymentProvider: 'gatewaylinx_api',
				paymentId: payment.id,
			}),
		);

		await completeCardPaymentReservation(idemKey, orderNumber, payment.checkout_url!);
		return json({
			ok: true,
			redirectUrl: payment.checkout_url,
			orderNumber,
			confirmationToken: confirmationToken ?? null,
		});
	} catch (error) {
		if (error instanceof BusinessCardPromoUsedError) return json({ ok: false, error: error.message }, { status: 409 });
		const safe = buildSafeApiError({ defaultMessage: 'Failed to create payment.', error, logLabel: 'creditcard:create' });
		console.error(JSON.stringify({ label: 'creditcard:create:error', errorId: safe.errorId }));
		return json({ ok: false, error: safe.message, errorId: safe.errorId }, { status: 500 });
	}
}
