import { buildAffiliateReport } from '@/lib/affiliateCommissions';
import { listOrdersFromDb } from '@/lib/ordersDb';
import { readSheetPromoCodes } from '@/lib/stockSheet';
import { listWrikeAffiliateOrders, mergeAffiliateOrderSources } from '@/lib/wrikeAffiliateOrders';

export async function loadAffiliateReport(month: string, accountEmail?: string | null) {
	const [databaseOrders, promoCodes, wrikeOrders] = await Promise.all([
		listOrdersFromDb(),
		readSheetPromoCodes(),
		listWrikeAffiliateOrders().catch((error) => {
			console.warn('[dashboard:affiliates] Wrike history unavailable; using the order database only.', error);
			return [];
		}),
	]);
	const visiblePromoCodes = accountEmail === undefined
		? promoCodes
		: promoCodes.filter((promo) => Boolean(accountEmail) && promo.affiliateLoginEmail?.trim().toLowerCase() === accountEmail?.trim().toLowerCase());
	return buildAffiliateReport({ orders: mergeAffiliateOrderSources(databaseOrders, wrikeOrders), promoCodes: visiblePromoCodes, month });
}
