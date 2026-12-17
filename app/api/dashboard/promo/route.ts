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
		const codes = (payload?.codes ?? []).map((code) => ({ ...code, code: code.code.trim() })).filter((code) => code.code);
		const normalizedCodes = codes.map((code) => code.code.toUpperCase());
		const codeCounts = normalizedCodes.reduce<Record<string, number>>((counts, code) => ({ ...counts, [code]: (counts[code] ?? 0) + 1 }), {});
		const duplicates = Object.keys(codeCounts).filter((code) => codeCounts[code] > 1);
		if (duplicates.length > 0) {
			return NextResponse.json({ ok: false, error: `Duplicate promo code${duplicates.length > 1 ? 's' : ''}: ${duplicates.join(', ')}. Each promo code must appear only once — put products with different rates in one code.` }, { status: 400 });
		}
		for (const code of codes) {
			if (!Number.isFinite(code.discount) || code.discount < 0 || code.discount > 100) {
				return NextResponse.json({ ok: false, error: `${code.code}: discount must be between 0% and 100%.` }, { status: 400 });
			}
			const selected = new Set(code.productIds ?? []);
			for (const [id, rate] of Object.entries(code.productDiscounts ?? {})) {
				if (!selected.has(id) || !Number.isFinite(rate) || rate <= 0 || rate > 100) {
					return NextResponse.json({ ok: false, error: `${code.code}: select each product and enter a rate between 1% and 100%.` }, { status: 400 });
				}
			}
		}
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
