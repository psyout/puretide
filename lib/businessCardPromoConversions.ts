import { listBusinessCardPromoOrders } from './ordersDb';
import { writeBusinessCardPromoConversions } from './stockSheet';

const amount = (value: unknown): number => {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
};

export async function syncBusinessCardPromoConversions(): Promise<number> {
	// SQLite is the source of truth; rewriting the sheet makes retries safe and
	// ensures a pending order becomes a paid conversion after payment confirmation.
	const orders = await listBusinessCardPromoOrders();
	const rows = orders.map((order) => {
		const customer = (order.customer ?? {}) as Record<string, unknown>;
		const attribution = (order.businessCardAttribution ?? {}) as Record<string, unknown>;
		const commission = (order.affiliateCommission ?? {}) as Record<string, unknown>;
		const paid = order.paymentStatus === 'paid';
		return [
			String(order.orderNumber ?? ''),
			String(order.createdAt ?? ''),
			paid ? String(order.paidAt ?? '') : '',
			String(order.paymentStatus ?? ''),
			String(customer.email ?? '').trim().toLowerCase(),
			String(attribution.code ?? order.promoCode ?? ''),
			amount(attribution.discountPercentage),
			amount(order.discountAmount),
			amount(order.total),
			String(attribution.affiliateName ?? ''),
			amount(attribution.commissionPercentage),
			paid ? amount(commission.commissionAmount) : 0,
		];
	});
	await writeBusinessCardPromoConversions(rows);
	return rows.length;
}
