import Link from 'next/link';
import Header from '@/components/Header';
import { OrderConfirmationCartClear } from '@/components/OrderConfirmationCartClear';
import { AutoRefresh } from '@/components/AutoRefresh';
import OrderConfirmationSurvey from '@/components/OrderConfirmationSurvey';
import { getOrderByOrderNumberFromDb, upsertOrderInDb } from '@/lib/ordersDb';
import { verifyOrderConfirmationToken } from '@/lib/orderConfirmationToken';
import { CopyToClipboardButton } from '@/components/CopyToClipboardButton';
import { reconcileCardPayment } from '@/lib/cardPaymentsReconciliation';
import { getCurrentCardPayment } from '@/lib/cardPaymentsApi';
import { shouldReturnToCart } from '@/lib/cardPaymentReturn';
import { redirect } from 'next/navigation';

// Force dynamic rendering - don't cache this page
export const dynamic = 'force-dynamic';
export const revalidate = 0;

type Order = {
	orderNumber?: string;
	createdAt: string;
	paymentMethod?: string;
	paymentStatus?: string;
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
	subtotal: number;
	shippingCost: number;
	discountAmount?: number;
	promoCode?: string;
	total: number;
	cartItems: Array<{
		id: number;
		name: string;
		price: number;
		quantity: number;
		image: string;
		description: string;
	}>;
};

const paymentDetails = {
	recipientName: 'Pure Tide Payments',
	recipientEmail: 'orders@puretide.ca',
	supportEmail: 'info@puretide.ca',
};

const formatMoney = (value: number) =>
	new Intl.NumberFormat('en-CA', {
		style: 'currency',
		currency: 'CAD',
	}).format(value);

function nowMs() {
	return Date.now();
}

function nowIso() {
	return new Date().toISOString();
}

function isOrderStale(createdAt: string): boolean {
	const createdAtMs = Date.parse(createdAt);
	return Number.isFinite(createdAtMs) ? nowMs() - createdAtMs > 15 * 60 * 1000 : false;
}

async function getOrderByNumber(orderNumber: string | null): Promise<Order | null> {
	if (!orderNumber?.trim()) return null;
	return (await getOrderByOrderNumberFromDb(orderNumber.trim())) as Order | null;
}

function normalizeProviderStatus(value: unknown): string {
	return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isApprovedProviderStatus(statusRaw: string): boolean {
	return statusRaw === 'approved' || statusRaw === 'success' || statusRaw === 'completed';
}

export default async function OrderConfirmationPage({ searchParams }: { searchParams: Promise<{ orderNumber?: string; token?: string; status?: string; result?: string; payment_id?: string }> }) {
	const { orderNumber: queryOrderNumber, token, status, result, payment_id: paymentId } = await searchParams;
	const orderNumberParam = queryOrderNumber?.trim();
	const isAllowed = orderNumberParam ? verifyOrderConfirmationToken(orderNumberParam, token?.trim()) : false;
	let order = isAllowed && orderNumberParam ? await getOrderByNumber(orderNumberParam) : null;
	if (order?.paymentStatus === 'pending' && (order as unknown as Record<string, unknown>).paymentProvider === 'gatewaylinx_api' && orderNumberParam && !paymentId) {
		const savedPaymentId = ((order as unknown as Record<string, unknown>).cardPayments as { id?: string } | undefined)?.id;
		if (savedPaymentId) {
			let returnToCart = false;
			try {
				const payment = await getCurrentCardPayment(orderNumberParam, savedPaymentId);
				returnToCart = shouldReturnToCart(payment, orderNumberParam, savedPaymentId);
			} catch {
				console.error(JSON.stringify({ label: 'card_payments:return_state_failed', orderNumber: orderNumberParam }));
			}
			if (returnToCart) redirect('/cart');
		}
	}
	if (order?.paymentStatus === 'pending' && (order as unknown as Record<string, unknown>).paymentProvider === 'gatewaylinx_api' && orderNumberParam) {
		try {
			order = (await reconcileCardPayment(orderNumberParam, Boolean(paymentId))) as Order | null;
		} catch {
			console.error(JSON.stringify({ label: 'card_payments:return_read_failed', orderNumber: orderNumberParam }));
		}
	}

	// Additional security: If token is valid and order exists, mark it as accessed.
	// Gatewaylinx uses the signed token too, but its confirmation URL may be revisited after
	// an iframe payment flow, so it remains refreshable while still requiring possession of it.
	const isRefreshableGatewaylinxOrder = order?.paymentMethod === 'creditcard' && ['gatewaylinx', 'gatewaylinx_api'].includes(String((order as unknown as Record<string, unknown>).paymentProvider));
	if (isAllowed && order && token && !isRefreshableGatewaylinxOrder) {
		// Check if this token was already used
		if ((order as unknown as Record<string, unknown>).tokenAccessedAt) {
			// Token was already used, show security message
			return (
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Link already used</h1>
							<p className='text-deep-tidal-teal-800 mb-6'>
								This order confirmation link has already been accessed. For security reasons, confirmation links can only be used once.
							</p>
							<p className='text-deep-tidal-teal-600 mb-6 text-sm'>
								If you need to view your order details again, please check your email for the order confirmation or contact support.
							</p>
							<Link
								href='/'
								className='site-cta cta-primary'>
								Return to shop
							</Link>
						</div>
					</div>
				</div>
			);
		}

		// E-transfer paid: show a dedicated payment-received state.
		if (order.paymentStatus === 'paid' && (order.paymentMethod === 'etransfer' || (order as unknown as Record<string, unknown>).paymentProvider === 'bluepeak')) {
			const et = (order as unknown as Record<string, unknown>).etransfer as Record<string, unknown> | undefined;
			const amountReceived = typeof et?.amountReceived === 'string' && et.amountReceived ? et.amountReceived : formatMoney(order.total);
			return (
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Payment received</h1>
							<p className='text-deep-tidal-teal-800 mb-6'>We’ve confirmed your Interac e-Transfer payment. Your order is now being processed.</p>
							<div className='grid grid-cols-1 gap-4'>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Order number</div>
									<div className='text-deep-tidal-teal-800 font-semibold text-2xl tracking-wide'>{order.orderNumber}</div>
								</div>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Amount received</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{amountReceived}</div>
								</div>
							</div>
							<div className='mt-6'>
								<Link
									href='/'
									className='site-cta cta-primary'>
									Return to shop
								</Link>
							</div>
						</div>
					</div>
				</div>
			);
		}

		// Store that this token has been used by adding a timestamp to the order
		const orderWithTokenAccess = {
			...(order as unknown as Record<string, unknown>),
			tokenAccessedAt: nowIso(),
		};
		await upsertOrderInDb(orderWithTokenAccess);
	}

	if (!order) {
		return (
			<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<Header />
				<div
					id='main-content'
					tabIndex={-1}
					role='main'
					className='max-w-6xl mx-auto px-6 py-24'>
					<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
						<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Order not found</h1>
						<p className='text-deep-tidal-teal-800 mb-6'>We could not find a recent order. Please return to the shop.</p>
						<Link
							href='/'
							className='site-cta cta-primary'>
							Continue shopping
						</Link>
					</div>
				</div>
			</div>
		);
	}

	const paymentProvider = (order as unknown as Record<string, unknown>).paymentProvider;
	const isDigipayOrder = paymentProvider === 'digipay' || order.paymentMethod === 'creditcard';
	const isEtransferOrder = order.paymentMethod === 'etransfer' || paymentProvider === 'bluepeak';
	const providerStatusRaw = paymentProvider === 'gatewaylinx_api' ? '' : normalizeProviderStatus(status) || normalizeProviderStatus(result);
	const hasExplicitProviderStatus = Boolean(providerStatusRaw);
	const isIndeterminateStatus = providerStatusRaw === 'indeterminate';

	// Gatewaylinx indeterminate: charge outcome unclear — auto-refresh while we wait for postback.
	if (isDigipayOrder && isIndeterminateStatus) {
		return (
			<AutoRefresh
				interval={5000}
				maxRefreshes={24}>
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Confirming your payment</h1>
							<p className='text-deep-tidal-teal-800 mb-4'>
								Your order was received, but we could not immediately confirm whether your card was charged. Please do not retry payment — this page will update automatically
								once we receive confirmation.
							</p>
							<p className='text-deep-tidal-teal-600 text-sm mb-4'>Order number: {order.orderNumber ?? orderNumberParam}</p>
							<p className='text-deep-tidal-teal-600 text-sm mb-4'>
								If this page does not update within a few minutes, contact support with your order number so we can verify you were not charged twice.
							</p>
							<Link
								href='/'
								className='site-cta cta-primary'>
								Return to shop
							</Link>
						</div>
					</div>
				</div>
			</AutoRefresh>
		);
	}

	// CLIENT-SIDE FALLBACK: If DigiPay returns explicit non-approved status, show failure immediately
	// This ensures users always see the right message on first load, even if server update fails
	if (isDigipayOrder && hasExplicitProviderStatus && !isApprovedProviderStatus(providerStatusRaw)) {
		return (
			<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<Header />
				<div
					id='main-content'
					tabIndex={-1}
					role='main'
					className='max-w-6xl mx-auto px-6 py-24'>
					<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
						<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Payment not completed</h1>
						<p className='text-deep-tidal-teal-800 mb-6'>
							Your order was received, but the payment was not completed. No charge was captured. Please try again or contact support if you need help.
						</p>
						<div className='flex flex-col sm:flex-row gap-3'>
							<Link
								href='/checkout'
								className='site-cta cta-primary text-center'>
								Try again
							</Link>
							<Link
								href='/'
								className='site-cta cta-secondary text-center'>
								Return to shop
							</Link>
						</div>
					</div>
				</div>
			</div>
		);
	}

	// If the customer returns from DigiPay with an explicit non-approved status, persist failure so we don't show "processing".
	if (order.paymentStatus === 'pending' && isDigipayOrder && hasExplicitProviderStatus && !isApprovedProviderStatus(providerStatusRaw)) {
		await upsertOrderInDb({
			...(order as unknown as Record<string, unknown>),
			paymentStatus: 'failed',
			paymentFailure: {
				reason: 'return_not_approved',
				providerStatus: providerStatusRaw,
				updatedAt: nowIso(),
			},
		} as Record<string, unknown>);
		order = { ...(order as Order), paymentStatus: 'failed' };
	}

	if (order.paymentStatus === 'pending') {
		const cardTracking = (order as unknown as Record<string, unknown>).cardPayments as { manualReview?: string; final?: boolean } | undefined;
		if (paymentProvider === 'gatewaylinx_api' && cardTracking?.final && cardTracking.manualReview) {
			return (
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Payment under review</h1>
							<p className='text-deep-tidal-teal-800 mb-4'>We need to verify this card payment before processing your order. Please do not pay again.</p>
							<p className='text-deep-tidal-teal-600 text-sm'>Contact info@puretide.ca with order number {order.orderNumber} if you need help.</p>
						</div>
					</div>
				</div>
			);
		}
		const isStale = isOrderStale(order.createdAt);
		if (isDigipayOrder && isStale && paymentProvider !== 'gatewaylinx_api') {
			return (
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Payment not confirmed</h1>
							<p className='text-deep-tidal-teal-800 mb-6'>
								Your order was received, but we could not confirm your card payment. This can happen if the payment was declined or canceled. Please try again.
							</p>
							<div className='flex flex-col sm:flex-row gap-3'>
								<Link
									href='/checkout'
									className='site-cta cta-primary text-center'>
									Try again
								</Link>
								<Link
									href='/'
									className='site-cta cta-secondary text-center'>
									Return to shop
								</Link>
							</div>
						</div>
					</div>
				</div>
			);
		}

		// DigiPay / Gatewaylinx pending: auto-refresh while we wait for postback or charge confirmation.
		if (isDigipayOrder) {
			return (
				<AutoRefresh
					interval={5000}
					maxRefreshes={24}>
					<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
						<Header />
						<div
							id='main-content'
							tabIndex={-1}
							role='main'
							className='max-w-6xl mx-auto px-6 py-24'>
							<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
								<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Processing your payment</h1>
								<p className='text-deep-tidal-teal-800 mb-4'>
									Your order was received. Payment is being processed. This page will update when payment is confirmed, or you can check back shortly.
								</p>
								<p className='text-deep-tidal-teal-600 text-sm mb-4'>Order number: {order.orderNumber ?? orderNumberParam}</p>
								<Link
									href='/'
									className='site-cta cta-primary'>
									Return to shop
								</Link>
							</div>
						</div>
					</div>
				</AutoRefresh>
			);
		}

		// E-transfer pending: show deposit instructions (do not imply paid/processing).
		if (isEtransferOrder) {
			let et = (order as unknown as Record<string, unknown>).etransfer as Record<string, unknown> | undefined;
			const depositEmailRaw = typeof et?.depositEmail === 'string' ? String(et.depositEmail).trim() : '';
			const checkoutIdRaw = typeof et?.checkoutId === 'string' ? String(et.checkoutId).trim() : '';
			const etransferProviderRaw = String(process.env.ETRANSFER_PROVIDER ?? 'manual');
			const storedProviderRaw = typeof et?.provider === 'string' ? String(et.provider).trim().toLowerCase() : '';
			const paymentPath = String((order as unknown as Record<string, unknown>).paymentPath ?? '');
			const etransferProvider = storedProviderRaw === 'bluepeak' ? 'bluepeak' : etransferProviderRaw.toLowerCase() === 'bluepeak' ? 'bluepeak' : 'manual';

			console.info(
				JSON.stringify({
					label: 'order_confirmation:etransfer:branch',
					orderNumber: String(order.orderNumber ?? ''),
					etransferProviderRaw,
					etransferProvider,
					paymentMethod: order.paymentMethod,
					paymentProvider: String((order as unknown as Record<string, unknown>).paymentProvider ?? ''),
					storedEtransferProvider: typeof et?.provider === 'string' ? String(et.provider) : null,
					paymentPath,
					hasDepositEmail: Boolean(depositEmailRaw),
					hasCheckoutId: Boolean(checkoutIdRaw),
				}),
			);

			// Security: Only create BluePeak checkout if paymentPath is 'bluepeak'
			// This prevents overwriting manual_friends_family orders with BluePeak details
			if (paymentPath === 'bluepeak' && etransferProvider === 'bluepeak' && (!depositEmailRaw || !checkoutIdRaw)) {
				try {
					const { bluepeakCreateCheckout } = await import('@/lib/bluepeak');
					const customer = (order as unknown as Record<string, unknown>).customer as Record<string, unknown> | undefined;
					const firstName = String(customer?.firstName ?? '').trim();
					const lastName = String(customer?.lastName ?? '').trim();
					const email = String(customer?.email ?? '')
						.trim()
						.toLowerCase();
					const amountExpected = typeof et?.amountExpected === 'string' ? String(et.amountExpected).trim() : '';

					console.info(
						JSON.stringify({
							label: 'order_confirmation:etransfer:attempt_bluepeak_checkout',
							orderNumber: String(order.orderNumber ?? ''),
							hasCustomer: Boolean(firstName && lastName && email),
							hasAmountExpected: Boolean(amountExpected),
						}),
					);

					if (firstName && lastName && email && amountExpected) {
						const startedAt = nowMs();
						console.info(
							JSON.stringify({
								label: 'order_confirmation:etransfer:bluepeak_checkout_start',
								orderNumber: String(order.orderNumber ?? ''),
								amountExpected,
							}),
						);
						const checkout = await bluepeakCreateCheckout({
							amount: amountExpected,
							reference: String(order.orderNumber ?? '').trim(),
							customer: { first_name: firstName, last_name: lastName, email },
							idempotencyKey: `etransfer-${String(order.orderNumber ?? '').trim()}`.slice(0, 64),
						});
						console.info(
							JSON.stringify({
								label: 'order_confirmation:etransfer:bluepeak_checkout_success',
								orderNumber: String(order.orderNumber ?? ''),
								durationMs: nowMs() - startedAt,
								status: String(checkout.status ?? ''),
								hasCheckoutId: Boolean(String(checkout.checkout_id ?? '').trim()),
								hasDepositEmail: Boolean(String(checkout.deposit_email ?? '').trim()),
								hasRecipientName: Boolean(String(checkout.recipient_name ?? '').trim()),
							}),
						);

						await upsertOrderInDb({
							...(order as unknown as Record<string, unknown>),
							paymentProvider: 'bluepeak',
							etransfer: {
								...(et ?? {}),
								provider: 'bluepeak',
								status: checkout.status,
								checkoutId: checkout.checkout_id,
								depositEmail: checkout.deposit_email,
								recipientName: checkout.recipient_name ?? null,
								currency: checkout.currency,
								amountExpected: checkout.amount,
								amountReceived: checkout.total_credited,
								paymentReference: checkout.reference,
								overpaid: checkout.overpaid,
								memoMismatch: checkout.memo_mismatch ?? null,
								clientToken: checkout.client_token,
								paidAt: null,
								lastEventAt: checkout.created_at,
							},
						});

						order = (await getOrderByNumber(String(order.orderNumber ?? '').trim())) ?? order;
						et = (order as unknown as Record<string, unknown>).etransfer as Record<string, unknown> | undefined;
					}
				} catch (error) {
					console.error(
						JSON.stringify({
							label: 'order_confirmation:etransfer:bluepeak_checkout_failed',
							orderNumber: String(order.orderNumber ?? ''),
							hasDepositEmail: Boolean(depositEmailRaw),
							hasCheckoutId: Boolean(checkoutIdRaw),
							errorName: error instanceof Error ? error.name : typeof error,
							errorMessage: error instanceof Error ? error.message : String(error),
						}),
					);
				}
			}

			const depositEmail = typeof et?.depositEmail === 'string' && String(et.depositEmail).trim() ? String(et.depositEmail).trim() : paymentDetails.recipientEmail;
			const recipientName = typeof et?.recipientName === 'string' && et.recipientName ? et.recipientName : paymentDetails.recipientName;
			const amountExpected = typeof et?.amountExpected === 'string' && et.amountExpected ? et.amountExpected : formatMoney(order.total);
			const memo = order.orderNumber ?? '';

			return (
				<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
					<Header />
					<div
						id='main-content'
						tabIndex={-1}
						role='main'
						className='max-w-6xl mx-auto px-6 py-24'>
						<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
							<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Interac e-Transfer required</h1>
							<p className='text-deep-tidal-teal-800 mb-4'>Your order was received. Please send an Interac e-Transfer using the details below.</p>
							<div className='mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4'>
								<div className='font-bold text-amber-900 mb-1'>IMPORTANT</div>
								<div className='text-amber-900 text-sm'>You must include your order number in the Interac memo/message field so your payment can be matched to your order.</div>
							</div>
							<p className='text-deep-tidal-teal-800 mb-6 text-sm'>Once payment is confirmed, we will email you a confirmation and begin processing your order.</p>
							<div className='grid grid-cols-1 gap-4'>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Recipient name</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{recipientName}</div>
								</div>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='flex items-center justify-between gap-3'>
										<div>
											<div className='text-sm text-deep-tidal-teal-600 mb-1'>Autodeposit email</div>
											<div className='text-deep-tidal-teal-800 font-semibold break-all'>{depositEmail}</div>
										</div>
										<CopyToClipboardButton
											value={depositEmail}
											label='Copy autodeposit email'
										/>
									</div>
								</div>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Amount</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{amountExpected}</div>
								</div>
								<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
									<div className='flex items-center justify-between gap-3'>
										<div>
											<div className='text-sm text-deep-tidal-teal-600 mb-1'>Memo / message (Order number)</div>
											<div className='text-deep-tidal-teal-800 font-semibold text-sm tracking-wide'>{memo}</div>
										</div>
										<CopyToClipboardButton
											value={memo}
											label='Copy order number'
										/>
									</div>
								</div>
							</div>
							{depositEmailRaw && depositEmailRaw.includes('@etransfercanada.ca') ? (
								<p className='mt-4 text-deep-tidal-teal-700 text-sm'>
									Note: The recipient email is an unique email securely assigned by our payment provider for this order. We do not generate these email addresses — they are
									used to safely match your Interac e-Transfer to your order. Please send the e-Transfer only to the email shown above and include your order number in the
									memo/message. Once payment is received and confirmed, you’ll automatically get a payment confirmation email and your order will begin processing.
								</p>
							) : (
								<p className='mt-4 text-deep-tidal-teal-700 text-sm'>
									Note: Please send your e-Transfer to the email address shown above and include your order number in the memo/message field. Once payment is received and
									confirmed, you’ll automatically get a payment confirmation email and your order will begin processing.
								</p>
							)}
							<div className='mt-6'>
								<Link
									href='/'
									className='site-cta cta-primary'>
									Return to shop
								</Link>
							</div>
						</div>
					</div>
				</div>
			);
		}

		// Default pending fallback.
		return (
			<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<Header />
				<div
					id='main-content'
					tabIndex={-1}
					role='main'
					className='max-w-6xl mx-auto px-6 py-24'>
					<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
						<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Order received</h1>
						<p className='text-deep-tidal-teal-800 mb-4'>Your order was received and is awaiting payment confirmation.</p>
						<Link
							href='/'
							className='site-cta cta-primary'>
							Return to shop
						</Link>
					</div>
				</div>
			</div>
		);
	}

	if (order.paymentStatus === 'failed') {
		const cardMessage = ((order as unknown as Record<string, unknown>).cardPayments as { cardholderMessage?: { headline?: string; guidance?: string } } | undefined)?.cardholderMessage;
		const headline = typeof cardMessage?.headline === 'string' ? cardMessage.headline : 'Payment not completed';
		const guidance =
			typeof cardMessage?.guidance === 'string'
				? cardMessage.guidance
				: 'Your order was received, but the payment was not completed. No charge was captured. Please try again or contact support if you need help.';
		return (
			<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<Header />
				<div
					id='main-content'
					tabIndex={-1}
					role='main'
					className='max-w-6xl mx-auto px-6 py-24'>
					<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
						<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>{headline}</h1>
						<p className='text-deep-tidal-teal-800 mb-6'>{guidance}</p>
						<div className='flex flex-col sm:flex-row gap-3'>
							<Link
								href='/checkout'
								className='site-cta cta-primary text-center'>
								Try again
							</Link>
							<Link
								href='/'
								className='site-cta cta-secondary text-center'>
								Return to shop
							</Link>
						</div>
					</div>
				</div>
			</div>
		);
	}

	// Only show success confirmation for paid orders
	if (order.paymentStatus !== 'paid') {
		return (
			<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<Header />
				<div
					id='main-content'
					tabIndex={-1}
					role='main'
					className='max-w-6xl mx-auto px-6 py-24'>
					<div className='max-w-2xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
						<h1 className='text-4xl font-bold text-deep-tidal-teal-800 mb-6'>Payment not completed</h1>
						<p className='text-deep-tidal-teal-800 mb-6'>
							Your order was received, but the payment was not completed. No charge was captured. Please try again or contact support if you need help.
						</p>
						<div className='flex flex-col sm:flex-row gap-3'>
							<Link
								href='/checkout'
								className='site-cta cta-primary text-center'>
								Try again
							</Link>
							<Link
								href='/'
								className='site-cta cta-secondary text-center'>
								Return to shop
							</Link>
						</div>
					</div>
				</div>
			</div>
		);
	}

	const confirmedOrder = order;

	const orderNumber = confirmedOrder.orderNumber ?? confirmedOrder.createdAt.replace(/\D/g, '').slice(-6);
	const orderDate = new Date(confirmedOrder.createdAt).toLocaleDateString('en-CA', {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});
	const paymentMethod = confirmedOrder.paymentMethod;
	const isCreditCardOrder = paymentMethod === 'creditcard';
	const shippingLabel = confirmedOrder.shippingMethod === 'express' ? 'Express Shipping' : '';
	const billingAddressLines = [
		`${confirmedOrder.customer.firstName} ${confirmedOrder.customer.lastName}`,
		confirmedOrder.customer.address,
		confirmedOrder.customer.addressLine2,
		`${confirmedOrder.customer.city} ${confirmedOrder.customer.province} ${confirmedOrder.customer.zipCode}`,
		confirmedOrder.customer.country,
		confirmedOrder.customer.email,
	].filter(Boolean);
	const shippingAddressSource = confirmedOrder.shipToDifferentAddress && confirmedOrder.shippingAddress ? confirmedOrder.shippingAddress : confirmedOrder.customer;
	const shippingAddressLines = [
		`${confirmedOrder.customer.firstName} ${confirmedOrder.customer.lastName}`,
		shippingAddressSource.address,
		shippingAddressSource.addressLine2,
		`${shippingAddressSource.city} ${shippingAddressSource.province} ${shippingAddressSource.zipCode}`,
	].filter(Boolean);

	return (
		<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
			<OrderConfirmationCartClear
				orderNumber={orderNumber}
				paymentStatus={confirmedOrder.paymentStatus ?? undefined}
				paymentMethod={confirmedOrder.paymentMethod ?? undefined}
			/>
			<Header />
			<div
				id='main-content'
				tabIndex={-1}
				role='main'
				className='max-w-6xl mx-auto pt-40 pb-6 py-24'>
				<div className='max-w-4xl mx-auto bg-mineral-white backdrop-blur-sm rounded-lg ui-border p-6 shadow-lg'>
					<h1 className='text-4xl font-bold mb-8 text-deep-tidal-teal-800'>Thank you. Your order has been received.</h1>
					<p className='text-deep-tidal-teal-800 mb-8'>
						{isCreditCardOrder ? 'Your credit card payment has been received.' : 'Payment is completed only via Interac e-Transfer in Canada.'}
					</p>

					<div className='grid grid-cols-1 md:grid-cols-4 gap-4 mb-8'>
						<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
							<div className='text-sm text-deep-tidal-teal-600 mb-1'>Order number</div>
							<div className='text-deep-tidal-teal-800 font-semibold'>{orderNumber}</div>
						</div>
						<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
							<div className='text-sm text-deep-tidal-teal-600 mb-1'>Date</div>
							<div className='text-deep-tidal-teal-800 font-semibold'>{orderDate}</div>
						</div>
						<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
							<div className='text-sm text-deep-tidal-teal-600 mb-1'>Total</div>
							<div className='text-deep-tidal-teal-800 font-semibold'>{formatMoney(confirmedOrder.total)}</div>
						</div>
						<div className='rounded-lg border border-deep-tidal-teal/10 p-4'>
							<div className='text-sm text-deep-tidal-teal-600 mb-1'>Payment method</div>
							<div className='text-deep-tidal-teal-800 font-semibold'>{isCreditCardOrder ? 'Credit card' : 'Interac e-Transfer'}</div>
						</div>
					</div>

					{!isCreditCardOrder && (
						<div className='mb-8 pt-8 border-t border-deep-tidal-teal/10'>
							<h2 className='text-2xl font-bold text-deep-tidal-teal-800 mb-4 pb-4 border-b border-deep-tidal-teal/10'>Interac e&ndash;Transfer Payment</h2>
							<p className='text-sm text-deep-tidal-teal-800 mb-4'>
								After placing your order, please send an Interac e&ndash;Transfer to complete your payment. We use auto-deposit, so funds will be deposited directly into our
								bank account without requiring a security question.
							</p>
							<div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
								<div>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Recipient Name</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{paymentDetails.recipientName}</div>
								</div>
								<div>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Recipient Email</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{paymentDetails.recipientEmail}</div>
								</div>
								<div>
									<div className='text-sm text-deep-tidal-teal-600 mb-1'>Memo / Message</div>
									<div className='text-deep-tidal-teal-800 font-semibold'>{orderNumber}</div>
								</div>
							</div>
							{paymentProvider === 'bluepeak' ? (
								<p className='text-sm text-deep-tidal-teal-800 mt-4'>
									Note: The recipient email is an unique email securely assigned by our payment provider for this order. We do not generate these email addresses — they are
									used to safely match your Interac e-Transfer to your order. Please send the e-Transfer only to the email shown above and include your order number in the
									memo/message. Once payment is received and confirmed, you’ll automatically get a payment confirmation email and your order will begin processing.
								</p>
							) : (
								<p className='text-sm text-deep-tidal-teal-800 mt-4'>
									Note: Please send your e-Transfer to the email address shown above and include your order number in the memo/message field. Once payment is received and
									confirmed, you’ll automatically get a payment confirmation email and your order will begin processing.
								</p>
							)}
							<div className='text-xs text-deep-tidal-teal-600 mt-4 pt-4 border-t border-deep-tidal-teal/10 space-y-2'>
								<p>IMPORTANT: Include your order number in the memo/message field for proper tracking.</p>
								<p>We only accept e&ndash;Transfers sent to the email listed above. Do not send payments to any other email address.</p>
								<p>
									Should you encounter any payment&ndash;related issues, please contact our support at: <span className='font-semibold'>{paymentDetails.supportEmail}</span>
								</p>
							</div>
						</div>
					)}

					<div className='grid grid-cols-1 lg:grid-cols-3 gap-8 pt-8 border-t border-deep-tidal-teal/10'>
						<div className='lg:col-span-2'>
							<h2 className='text-2xl font-bold text-deep-tidal-teal-800 mb-4 pb-4 border-b border-deep-tidal-teal/10'>Order details</h2>
							<div className='space-y-4'>
								{confirmedOrder.cartItems.map((item, index) => (
									<div
										key={item.id}
										className={`flex justify-between items-center text-deep-tidal-teal-800 ${index < confirmedOrder.cartItems.length - 1 ? 'pb-4 mb-4 border-b border-deep-tidal-teal/10' : ''}`}>
										<span className='font-medium'>
											{item.name} × {item.quantity}
										</span>
										<span className='font-semibold text-deep-tidal-teal'>{formatMoney(item.price * item.quantity)}</span>
									</div>
								))}
							</div>
							<div className='border-t border-deep-tidal-teal/10 pt-4 mt-4 space-y-2 text-sm'>
								<div className='flex justify-between text-deep-tidal-teal-700'>
									<span>Subtotal</span>
									<span className='text-deep-tidal-teal-800 font-semibold'>{formatMoney(confirmedOrder.subtotal)}</span>
								</div>
								{confirmedOrder.discountAmount != null && confirmedOrder.discountAmount > 0 && (
									<div className='flex justify-between text-deep-tidal-teal-700'>
										<span>Discount{confirmedOrder.promoCode ? ` (${confirmedOrder.promoCode})` : ''}</span>
										<span className='text-deep-tidal-teal-800 font-semibold'>-{formatMoney(confirmedOrder.discountAmount)}</span>
									</div>
								)}
								<div className='flex justify-between text-deep-tidal-teal-700'>
									<span>Shipping</span>
									<span className='text-deep-tidal-teal-800 font-semibold'>
										{formatMoney(confirmedOrder.shippingCost)} via {shippingLabel}
									</span>
								</div>
								<div className='flex justify-between text-xl font-bold pt-3 border-t border-deep-tidal-teal/10'>
									<span className='text-deep-tidal-teal-800'>Total</span>
									<span className='text-deep-tidal-teal'>{formatMoney(confirmedOrder.total)}</span>
								</div>
							</div>
						</div>
						<div className='space-y-6'>
							<div>
								<h3 className='text-2xl font-bold text-deep-tidal-teal-800 mb-4 pb-4 border-b border-deep-tidal-teal/10'>Billing address</h3>
								<div className='text-sm text-deep-tidal-teal-700 space-y-1'>
									{billingAddressLines.map((line) => (
										<div key={line}>{line}</div>
									))}
								</div>
							</div>
							<div>
								<h3 className='text-2xl font-bold text-deep-tidal-teal-800 mb-4 pb-4 border-b border-deep-tidal-teal/10'>Shipping address</h3>
								<div className='text-sm text-deep-tidal-teal-700 space-y-1'>
									{shippingAddressLines.map((line) => (
										<div key={line}>{line}</div>
									))}
								</div>
							</div>
						</div>
					</div>

					<OrderConfirmationSurvey
						orderNumber={orderNumber}
						customerEmail={confirmedOrder.customer.email}
						confirmationToken={token ?? ''}
					/>

					<div className='mt-8 pt-6 border-t border-deep-tidal-teal/10 text-xs text-deep-tidal-teal-600 space-y-2'>
						<p>Your personal data will be used to process your order, support your experience on this website, and for other purposes described in our privacy policy.</p>
						<p>Research peptide products are for research use only and are not intended for human or animal consumption. Follow the directions on topical skincare products.</p>
					</div>
					<div className='mt-8'>
						<Link
							href='/'
							className='site-cta cta-primary'>
							Continue shopping
						</Link>
					</div>
				</div>
			</div>
		</div>
	);
}
