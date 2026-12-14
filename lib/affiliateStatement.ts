import type { AffiliateOrderCommission, AffiliateReport } from '@/lib/affiliateCommissions';

export type AffiliateStatementPeriod = 'first' | 'second';

export type AffiliateStatement = {
	code: string;
	affiliateName: string;
	month: string;
	period: AffiliateStatementPeriod;
	startDate: string;
	endDate: string;
	timeZone: string;
	conversions: number;
	paidConversions: number;
	commissionableRevenue: number;
	confirmedCommission: number;
	pendingCommission: number;
	orders: AffiliateOrderCommission[];
};

function localDate(isoDate: string, timeZone: string): string | null {
	const date = new Date(isoDate);
	if (Number.isNaN(date.getTime())) return null;
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).formatToParts(date);
	const year = parts.find((part) => part.type === 'year')?.value;
	const month = parts.find((part) => part.type === 'month')?.value;
	const day = parts.find((part) => part.type === 'day')?.value;
	return year && month && day ? `${year}-${month}-${day}` : null;
}

function cents(value: number): number {
	return Math.round((value + Number.EPSILON) * 100);
}

export function buildAffiliateStatement(report: AffiliateReport, code: string, period: AffiliateStatementPeriod): AffiliateStatement | null {
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(report.month)) throw new Error('Invalid report month.');
	const affiliate = report.affiliates.find((item) => item.code === code.trim().toUpperCase());
	if (!affiliate) return null;
	const [year, month] = report.month.split('-').map(Number);
	const firstDay = `${report.month}-01`;
	const fifteenth = `${report.month}-15`;
	const sixteenth = `${report.month}-16`;
	const lastDay = `${report.month}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
	const startDate = period === 'first' ? firstDay : sixteenth;
	const endDate = period === 'first' ? fifteenth : lastDay;
	const orders = affiliate.orders
		.filter((order) => {
			const date = localDate(order.createdAt, report.timeZone);
			return date !== null && date >= startDate && date <= endDate;
		})
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	return {
		code: affiliate.code,
		affiliateName: affiliate.affiliateName,
		month: report.month,
		period,
		startDate,
		endDate,
		timeZone: report.timeZone,
		conversions: orders.length,
		paidConversions: orders.filter((order) => order.paymentStatus === 'paid').length,
		commissionableRevenue: orders.reduce((sum, order) => sum + cents(order.commissionableAmount), 0) / 100,
		confirmedCommission: orders.filter((order) => order.paymentStatus === 'paid').reduce((sum, order) => sum + cents(order.commissionAmount), 0) / 100,
		pendingCommission: orders.filter((order) => order.paymentStatus === 'pending').reduce((sum, order) => sum + cents(order.commissionAmount), 0) / 100,
		orders,
	};
}
