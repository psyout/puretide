import { buildAffiliateReport } from '@/lib/affiliateCommissions';
import { listOrdersFromDb } from '@/lib/ordersDb';
import { readSheetPromoCodes } from '@/lib/stockSheet';
import { listWrikeAffiliateOrders, mergeAffiliateOrderSources } from '@/lib/wrikeAffiliateOrders';

export async function loadAffiliateReport(month: string) {
	const [databaseOrders, promoCodes, wrikeOrders] = await Promise.all([
		listOrdersFromDb(),
		readSheetPromoCodes(),
		listWrikeAffiliateOrders().catch((error) => {
			console.warn('[dashboard:affiliates] Wrike history unavailable; using the order database only.', error);
			return [];
		}),
	]);
	return buildAffiliateReport({ orders: mergeAffiliateOrderSources(databaseOrders, wrikeOrders), promoCodes, month });
}
