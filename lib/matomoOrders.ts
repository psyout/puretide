import type { StoredOrder } from './ordersDb';

const MATOMO_URL = 'https://puretide.matomo.cloud/matomo.php';

export function matomoOrderPayload(order: StoredOrder): URLSearchParams | null {
	const orderNumber = String(order.orderNumber ?? '').trim();
	const revenue = Number(order.total);
	if (order.paymentStatus !== 'paid' || !orderNumber || !Number.isFinite(revenue) || revenue < 0) return null;
	const items = Array.isArray(order.cartItems) ? order.cartItems : [];
	const ecommerceItems = items.map((raw) => {
		const item = raw as Record<string, unknown>;
		return [String(item.id ?? ''), String(item.name ?? ''), '', Number(item.price) || 0, Number(item.quantity) || 1];
	}).filter((item) => item[0]);
	const params = new URLSearchParams({
		idsite: '1', rec: '1', idgoal: '0', send_image: '0',
		url: 'https://puretide.ca/order-confirmation',
		ec_id: orderNumber,
		revenue: String(revenue),
		ec_items: JSON.stringify(ecommerceItems),
	});
	const subtotal = Number(order.subtotal);
	const shipping = Number(order.shippingCost);
	const discount = Number(order.discountAmount);
	if (Number.isFinite(subtotal)) params.set('ec_st', String(subtotal));
	if (Number.isFinite(shipping)) params.set('ec_sh', String(shipping));
	if (Number.isFinite(discount)) params.set('ec_dt', String(discount));
	return params;
}

export async function deliverMatomoOrder(order: StoredOrder, fetchImpl: typeof fetch = fetch): Promise<boolean> {
	const params = matomoOrderPayload(order);
	if (!params) return false;
	const response = await fetchImpl(MATOMO_URL, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: params.toString(),
		signal: AbortSignal.timeout(10000),
	});
	return response.ok;
}
