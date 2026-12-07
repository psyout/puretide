import { NextResponse } from 'next/server';
import { syncBusinessCardPromoConversions } from '@/lib/businessCardPromoConversions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
	const secret = process.env.CRON_SECRET;
	if (!secret || request.headers.get('x-cron-secret') !== secret) return NextResponse.json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
	try {
		const orders = await syncBusinessCardPromoConversions();
		return NextResponse.json({ ok: true, orders });
	} catch (error) {
		console.error('[business-card-promos] Sheet sync failed', error);
		return NextResponse.json({ ok: false, error: 'Could not sync business-card conversions.' }, { status: 500 });
	}
}
