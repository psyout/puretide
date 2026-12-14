import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { AffiliateStatement } from '@/lib/affiliateStatement';

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const INK = rgb(0.12, 0.16, 0.18);
const MUTED = rgb(0.39, 0.44, 0.46);
const TEAL = rgb(0.08, 0.32, 0.35);
const LIGHT = rgb(0.93, 0.96, 0.95);
const MONEY = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

function printable(value: string, font: PDFFont): string {
	return Array.from(value).map((character) => {
		try {
			font.encodeText(character);
			return character;
		} catch {
			return '?';
		}
	}).join('');
}

function drawText(page: PDFPage, value: string, x: number, y: number, font: PDFFont, size: number, color = INK) {
	page.drawText(printable(value, font), { x, y, font, size, color });
}

function drawRight(page: PDFPage, value: string, right: number, y: number, font: PDFFont, size: number, color = INK) {
	const safe = printable(value, font);
	page.drawText(safe, { x: right - font.widthOfTextAtSize(safe, size), y, font, size, color });
}

export async function renderAffiliateStatementPdf(statement: AffiliateStatement, generatedAt = new Date()): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const regular = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
	let y = PAGE_HEIGHT - 180;

	const drawPageHeader = (continued = false) => {
		page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, color: rgb(1, 1, 1) });
		page.drawRectangle({ x: 0, y: PAGE_HEIGHT - 132, width: PAGE_WIDTH, height: 132, color: TEAL });
		drawText(page, 'PURETIDE', MARGIN, PAGE_HEIGHT - 45, bold, 13, rgb(1, 1, 1));
		drawText(page, continued ? 'Affiliate earnings statement - continued' : 'Affiliate earnings statement', MARGIN, PAGE_HEIGHT - 78, bold, 21, rgb(1, 1, 1));
		drawText(page, `${statement.startDate} to ${statement.endDate}  |  ${statement.timeZone}`, MARGIN, PAGE_HEIGHT - 105, regular, 10, rgb(0.83, 0.92, 0.91));
	};

	const drawTableHeader = () => {
		page.drawRectangle({ x: MARGIN, y: y - 6, width: PAGE_WIDTH - 2 * MARGIN, height: 25, color: LIGHT });
		drawText(page, 'Date', MARGIN + 8, y + 2, bold, 9);
		drawText(page, 'Status', MARGIN + 103, y + 2, bold, 9);
		drawRight(page, 'Revenue', MARGIN + 360, y + 2, bold, 9);
		drawRight(page, 'Commission', PAGE_WIDTH - MARGIN - 8, y + 2, bold, 9);
		y -= 31;
	};

	drawPageHeader();
	drawText(page, 'AFFILIATE', MARGIN, y, bold, 9, MUTED);
	drawText(page, statement.affiliateName, MARGIN, y - 23, bold, 17);
	drawText(page, `Code: ${statement.code}`, MARGIN, y - 43, regular, 10, MUTED);
	drawRight(page, `Generated ${generatedAt.toISOString().slice(0, 10)}`, PAGE_WIDTH - MARGIN, y, regular, 9, MUTED);
	y -= 83;

	const cardWidth = (PAGE_WIDTH - 2 * MARGIN - 12) / 2;
	const cards = [
		{ label: 'Conversions', value: `${statement.conversions} (${statement.paidConversions} paid)` },
		{ label: 'Commissionable revenue', value: MONEY.format(statement.commissionableRevenue) },
		{ label: 'Confirmed commission', value: MONEY.format(statement.confirmedCommission) },
		{ label: 'Pending commission', value: MONEY.format(statement.pendingCommission) },
	];
	cards.forEach((card, index) => {
		const x = MARGIN + (index % 2) * (cardWidth + 12);
		const top = y - Math.floor(index / 2) * 70;
		page.drawRectangle({ x, y: top - 57, width: cardWidth, height: 60, color: LIGHT });
		drawText(page, card.label, x + 13, top - 20, regular, 9, MUTED);
		drawText(page, card.value, x + 13, top - 43, bold, 16, index === 2 ? TEAL : INK);
	});
	y -= 165;
	drawText(page, 'Confirmed commission counts paid orders only. Pending amounts are not owed yet.', MARGIN, y, regular, 9, MUTED);
	y -= 38;
	drawText(page, 'CONVERSIONS IN THIS PERIOD', MARGIN, y, bold, 10, TEAL);
	y -= 30;

	if (statement.orders.length === 0) {
		page.drawRectangle({ x: MARGIN, y: y - 50, width: PAGE_WIDTH - 2 * MARGIN, height: 58, color: LIGHT });
		drawText(page, 'No conversions for this code during this period.', MARGIN + 14, y - 19, regular, 11, MUTED);
	} else {
		drawTableHeader();
		for (const order of statement.orders) {
			if (y < 88) {
				page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
				drawPageHeader(true);
				y = PAGE_HEIGHT - 174;
				drawTableHeader();
			}
			const date = new Intl.DateTimeFormat('en-CA', { timeZone: statement.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(order.createdAt));
			drawText(page, date, MARGIN + 8, y, regular, 9);
			drawText(page, order.paymentStatus === 'paid' ? 'Paid' : 'Pending', MARGIN + 103, y, regular, 9, order.paymentStatus === 'paid' ? TEAL : MUTED);
			drawRight(page, MONEY.format(order.commissionableAmount), MARGIN + 360, y, regular, 9);
			drawRight(page, MONEY.format(order.commissionAmount), PAGE_WIDTH - MARGIN - 8, y, bold, 9);
			page.drawLine({ start: { x: MARGIN, y: y - 9 }, end: { x: PAGE_WIDTH - MARGIN, y: y - 9 }, color: LIGHT, thickness: 0.6 });
			y -= 27;
		}
	}

	const pages = pdf.getPages();
	pages.forEach((pdfPage, index) => {
		pdfPage.drawLine({ start: { x: MARGIN, y: 54 }, end: { x: PAGE_WIDTH - MARGIN, y: 54 }, color: LIGHT, thickness: 1 });
		drawText(pdfPage, 'Information statement - not proof of payment', MARGIN, 36, regular, 8, MUTED);
		drawRight(pdfPage, `${index + 1} / ${pages.length}`, PAGE_WIDTH - MARGIN, 36, regular, 8, MUTED);
	});
	return pdf.save();
}
