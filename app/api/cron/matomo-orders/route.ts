import { NextRequest, NextResponse } from 'next/server';
import { getOrderByOrderNumberFromDb, listOrdersFromDb, upsertOrderInDb } from '@/lib/ordersDb';
import { deliverMatomoOrder } from '@/lib/matomoOrders';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
	const secret = process.env.CRON_SECRET;
	if (!secret || request.headers.get('x-cron-secret') !== secret) {
		return NextResponse.json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
	}
	const startAt = Date.parse(process.env.MATOMO_ECOMMERCE_START_AT ?? '');
	if (!Number.isFinite(startAt)) {
		return NextResponse.json({ ok: false, error: 'MATOMO_ECOMMERCE_START_AT is required.' }, { status: 503 });
	}
	const candidates = (await listOrdersFromDb())
		.filter((order) => order.paymentStatus === 'paid' && Date.parse(String(order.paidAt ?? order.createdAt ?? '')) >= startAt)
		.filter((order) => (order.matomoTracking as { delivered?: boolean } | undefined)?.delivered !== true)
		.slice(0, 50);
	let delivered = 0;
	let failed = 0;
	for (const candidate of candidates) {
		const orderNumber = String(candidate.orderNumber ?? '');
		const order = await getOrderByOrderNumberFromDb(orderNumber);
		if (!order || order.paymentStatus !== 'paid' || (order.matomoTracking as { delivered?: boolean } | undefined)?.delivered) continue;
		try {
			if (!await deliverMatomoOrder(order)) { failed++; continue; }
			const latest = await getOrderByOrderNumberFromDb(orderNumber);
			if (latest?.paymentStatus === 'paid') {
				await upsertOrderInDb({ ...latest, matomoTracking: { delivered: true, deliveredAt: new Date().toISOString() } });
				delivered++;
			}
		} catch {
			failed++;
		}
	}
	return NextResponse.json({ ok: true, delivered, failed, remainingBatch: candidates.length === 50 });
}
