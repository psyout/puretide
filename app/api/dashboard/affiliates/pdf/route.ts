import { NextResponse } from 'next/server';
import { buildSafeApiError } from '@/lib/apiError';
import { DEFAULT_AFFILIATE_REPORT_TIME_ZONE } from '@/lib/affiliateCommissions';
import { buildAffiliateStatement, type AffiliateStatementPeriod } from '@/lib/affiliateStatement';
import { renderAffiliateStatementPdf } from '@/lib/affiliateStatementPdf';
import { getDashboardAffiliateScope, requireAffiliateDashboardAuth } from '@/lib/dashboardAuth';
import { loadAffiliateReport } from '@/lib/loadAffiliateReport';

const currentMonth = () => {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_AFFILIATE_REPORT_TIME_ZONE, year: 'numeric', month: '2-digit' }).formatToParts(new Date());
	return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`;
};

export async function GET(request: Request) {
	const authError = await requireAffiliateDashboardAuth(request);
	if (authError) return authError;
	const params = new URL(request.url).searchParams;
	const month = params.get('month') ?? currentMonth();
	const period = params.get('period');
	const code = params.get('code')?.trim().toUpperCase() ?? '';
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || (period !== 'first' && period !== 'second') || !/^[A-Z0-9_-]{1,80}$/.test(code)) {
		return NextResponse.json({ ok: false, error: 'Provide a valid month, period, and affiliate code.' }, { status: 400 });
	}
	try {
		const scope = await getDashboardAffiliateScope();
		const report = await loadAffiliateReport(month, scope.isAffiliate ? scope.email : undefined);
		const statement = buildAffiliateStatement(report, code, period as AffiliateStatementPeriod);
		if (!statement) return NextResponse.json({ ok: false, error: 'Affiliate code not found.' }, { status: 404 });
		const bytes = await renderAffiliateStatementPdf(statement);
		return new NextResponse(Buffer.from(bytes), {
			headers: {
				'Content-Type': 'application/pdf',
				'Content-Disposition': `attachment; filename="puretide-affiliate-${code}-${statement.startDate}-to-${statement.endDate}.pdf"`,
				'Cache-Control': 'private, no-store',
			},
		});
	} catch (error) {
		const safe = buildSafeApiError({ defaultMessage: 'Failed to generate affiliate statement.', error, logLabel: 'dashboard:affiliates:pdf' });
		return NextResponse.json({ ok: false, error: safe.message, errorId: safe.errorId }, { status: 500 });
	}
}
