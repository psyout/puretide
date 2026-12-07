import { NextResponse } from 'next/server';
import { requireDashboardAuth } from '@/lib/dashboardAuth';
import { readSheetPromoCodes, writeSheetPromoCodes } from '@/lib/stockSheet';
import type { PromoCode } from '@/types/product';
import { invalidatePromoCache } from '@/lib/sheetCache';

export async function GET(request: Request) {
	const authError = await requireDashboardAuth(request);
	if (authError) return authError;
	try {
		const codes = await readSheetPromoCodes();
		return NextResponse.json({ ok: true, codes });
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Failed to read promo codes';
		return NextResponse.json({ ok: false, error: message }, { status: 500 });
	}
}

export async function POST(request: Request) {
	const authError = await requireDashboardAuth(request);
	if (authError) return authError;
	try {
		const payload = (await request.json()) as { codes?: PromoCode[] };
		const codes = payload?.codes ?? [];
		const cardCodes = codes.filter((code) => code.businessCardPromo);
		if (cardCodes.some((code) => code.discount !== 25 && code.discount !== 30)) {
			return NextResponse.json({ ok: false, error: 'Printed-card offers must have a 25% or 30% discount.' }, { status: 400 });
		}
		if (cardCodes.some((code) => !code.affiliateName?.trim())) {
			return NextResponse.json({ ok: false, error: 'Enter the card distributor name for each printed-card offer.' }, { status: 400 });
		}
		if (new Set(cardCodes.map((code) => code.code.trim().toUpperCase())).size !== cardCodes.length) {
			return NextResponse.json({ ok: false, error: 'Printed-card codes must be unique.' }, { status: 400 });
		}
		await writeSheetPromoCodes(codes);
		invalidatePromoCache();
		return NextResponse.json({ ok: true });
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Failed to update promo codes';
		return NextResponse.json({ ok: false, error: message }, { status: 500 });
	}
}
