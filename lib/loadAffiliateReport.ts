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
	const report = buildAffiliateReport({ orders: mergeAffiliateOrderSources(databaseOrders, wrikeOrders), promoCodes: visiblePromoCodes, month });
	if (accountEmail === undefined) return report;
	// Historical commission snapshots can recreate codes even when they are no
	// longer in PromoCodes, so enforce the account scope after report building too.
	const allowedCodes = new Set(visiblePromoCodes.map((promo) => promo.code.trim().toUpperCase()));
	report.affiliates = report.affiliates.filter((affiliate) => allowedCodes.has(affiliate.code));
	report.usageCount = report.affiliates.reduce((sum, affiliate) => sum + affiliate.usageCount, 0);
	report.paidUsageCount = report.affiliates.reduce((sum, affiliate) => sum + affiliate.paidUsageCount, 0);
	report.grossOrderAmount = report.affiliates.reduce((sum, affiliate) => sum + affiliate.grossOrderAmount, 0);
	report.commissionableRevenue = report.affiliates.reduce((sum, affiliate) => sum + affiliate.commissionableRevenue, 0);
	report.totalCommission = report.affiliates.reduce((sum, affiliate) => sum + affiliate.totalCommission, 0);
	report.pendingCommission = report.affiliates.reduce((sum, affiliate) => sum + affiliate.pendingCommission, 0);
	return report;
}
