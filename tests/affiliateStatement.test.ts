import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { buildAffiliateReport } from '../lib/affiliateCommissions';
import { buildAffiliateStatement } from '../lib/affiliateStatement';
import { renderAffiliateStatementPdf } from '../lib/affiliateStatementPdf';
import type { PromoCode } from '../types/product';

const promo: PromoCode = { code: 'TEST15', discount: 0, affiliateName: 'Test Affiliate', commissionPercentage: 10, active: true };

test('half-month statements use Vancouver order dates and keep pending commission separate', () => {
	const report = buildAffiliateReport({
		month: '2026-12',
		promoCodes: [promo],
		orders: [
			{ orderNumber: 'EARLY', createdAt: '2026-12-16T07:59:00Z', paymentStatus: 'paid', promoCode: 'TEST15', subtotal: 100, discountAmount: 0, total: 100 },
			{ orderNumber: 'LATE', createdAt: '2026-12-16T08:01:00Z', paymentStatus: 'pending', promoCode: 'TEST15', subtotal: 200, discountAmount: 0, total: 200 },
		],
	});
	const first = buildAffiliateStatement(report, 'test15', 'first');
	const second = buildAffiliateStatement(report, 'TEST15', 'second');
	assert.equal(first?.startDate, '2026-12-01');
	assert.equal(first?.endDate, '2026-12-15');
	assert.equal(first?.paidConversions, 1);
	assert.equal(first?.confirmedCommission, 10);
	assert.equal(first?.pendingCommission, 0);
	assert.equal(second?.startDate, '2026-12-16');
	assert.equal(second?.endDate, '2026-12-31');
	assert.equal(second?.conversions, 1);
	assert.equal(second?.confirmedCommission, 0);
	assert.equal(second?.pendingCommission, 20);
	assert.equal(buildAffiliateStatement(report, 'UNKNOWN', 'first'), null);
});

test('PDF statement renders an empty period and paginates long conversion lists', async () => {
	const report = buildAffiliateReport({
		month: '2026-12',
		promoCodes: [promo],
		orders: Array.from({ length: 55 }, (_, index) => ({
			orderNumber: `ORDER-${index + 1}`,
			createdAt: '2026-12-05T18:00:00Z',
			paymentStatus: 'paid',
			promoCode: 'TEST15',
			subtotal: 100,
			discountAmount: 0,
			total: 100,
		})),
	});
	const first = buildAffiliateStatement(report, 'TEST15', 'first');
	const second = buildAffiliateStatement(report, 'TEST15', 'second');
	assert.ok(first && second);
	const firstPdf = await PDFDocument.load(await renderAffiliateStatementPdf(first));
	const secondPdf = await PDFDocument.load(await renderAffiliateStatementPdf(second));
	assert.ok(firstPdf.getPageCount() > 1);
	assert.equal(secondPdf.getPageCount(), 1);
});
