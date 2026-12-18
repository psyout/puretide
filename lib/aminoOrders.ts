import { createHmac } from 'node:crypto';
import type { StoredOrder } from './ordersDb';

type AminoOrderEventName = 'order_created' | 'order_paid';

const endpoint = 'https://app.aminoengine.com/api/v1/events';

function cents(value: unknown) {
	const amount = Number(value);
	return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

export function aminoOrderEvent(order: StoredOrder, name: AminoOrderEventName) {
	const orderId = String(order.id ?? '').trim();
	const orderNumber = String(order.orderNumber ?? '').trim();
	const customer = order.customer as { email?: string } | undefined;
	const email = String(customer?.email ?? '').trim().toLowerCase();
	const placedAt = String(order.createdAt ?? '');
	const paidAt = String(order.paidAt ?? '');
	if (!orderId || !orderNumber || !email || !Number.isFinite(Date.parse(placedAt))) return null;
	if (name === 'order_paid' && (order.paymentStatus !== 'paid' || !Number.isFinite(Date.parse(paidAt)))) return null;
	const items = Array.isArray(order.cartItems) ? order.cartItems : [];
	const orderItems = items.map((raw) => {
		const item = raw as Record<string, unknown>;
		const quantity = Math.max(1, Number(item.quantity) || 1);
		const unitPrice = cents(item.price);
		return {
			product_id: String(item.id ?? ''),
			name: String(item.name ?? ''),
			quantity,
			unit_price: unitPrice,
			line_total: unitPrice * quantity,
		};
	});
	return {
		name,
		email,
		occurredAt: name === 'order_paid' ? paidAt : placedAt,
		dedupeKey: `${name}:${orderId}`,
		payload: {
			order_id: orderId,
			order_number: orderNumber,
			status: name === 'order_paid' ? 'paid' : 'processing',
			placed_at: placedAt,
			items: orderItems,
			item_count: orderItems.reduce((sum, item) => sum + item.quantity, 0),
			money: {
				currency: 'CAD',
				subtotal: cents(order.subtotal),
				discount: cents(order.discountAmount),
				shipping: cents(order.shippingCost),
				total: cents(order.total),
			},
			promo_code: String(order.promoCode ?? ''),
		},
	};
}

export async function deliverAminoOrder(order: StoredOrder, name: AminoOrderEventName, fetchImpl: typeof fetch = fetch): Promise<boolean> {
	const key = process.env.AMINO_ENGINE_SERVER_KEY;
	const event = aminoOrderEvent(order, name);
	if (!key || !event) return false;
	const body = JSON.stringify({ source: 'puretide-store', events: [event] });
	const timestamp = String(Math.floor(Date.now() / 1000));
	const signature = createHmac('sha256', key).update(`${timestamp}.${body}`).digest('hex');
	const response = await fetchImpl(endpoint, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${key}`,
			'Content-Type': 'application/json',
			'X-AE-Timestamp': timestamp,
			'X-AE-Signature': `sha256=${signature}`,
			'X-AE-Site-URL': 'https://puretide.ca',
		},
		body,
		signal: AbortSignal.timeout(10000),
	});
	if (!response.ok) return false;
	const result = await response.json() as { results?: Array<{ status?: string }> };
	return result.results?.[0]?.status === 'accepted' || result.results?.[0]?.status === 'duplicate';
}
