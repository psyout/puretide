import { NextRequest, NextResponse } from 'next/server';
import { getOrderByOrderNumberFromDb, listOrdersFromDb, upsertOrderInDb } from '@/lib/ordersDb';
import { deliverAminoOrder } from '@/lib/aminoOrders';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
	const secret = process.env.CRON_SECRET;
	if (!secret || request.headers.get('x-cron-secret') !== secret) {
		return NextResponse.json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
	}
	if (!process.env.AMINO_ENGINE_SERVER_KEY) return NextResponse.json({ ok: false, error: 'Amino Engine server key is not configured.' }, { status: 503 });
	const startAt = Date.parse(process.env.AMINO_ENGINE_START_AT ?? '');
	if (!Number.isFinite(startAt)) return NextResponse.json({ ok: false, error: 'AMINO_ENGINE_START_AT is required.' }, { status: 503 });
	const candidates = (await listOrdersFromDb())
		.filter((order) => Date.parse(String(order.createdAt ?? '')) >= startAt)
		.filter((order) => {
			const tracking = order.aminoTracking as { created?: boolean; paid?: boolean } | undefined;
			return !tracking?.created || (order.paymentStatus === 'paid' && !tracking?.paid);
		})
		.slice(0, 50);
	let created = 0;
	let paid = 0;
	let failed = 0;
	for (const candidate of candidates) {
		const orderNumber = String(candidate.orderNumber ?? '');
		let order = await getOrderByOrderNumberFromDb(orderNumber);
		if (!order) continue;
		let tracking = (order.aminoTracking as { created?: boolean; paid?: boolean } | undefined) ?? {};
		try {
			if (!tracking.created) {
				if (!await deliverAminoOrder(order, 'order_created')) { failed++; continue; }
				order = await getOrderByOrderNumberFromDb(orderNumber);
				if (!order) continue;
				tracking = { ...((order.aminoTracking as object | undefined) ?? {}), created: true };
				await upsertOrderInDb({ ...order, aminoTracking: tracking });
				created++;
			}
			order = await getOrderByOrderNumberFromDb(orderNumber);
			if (!order || order.paymentStatus !== 'paid') continue;
			tracking = (order.aminoTracking as { created?: boolean; paid?: boolean } | undefined) ?? {};
			if (!tracking.paid) {
				if (!await deliverAminoOrder(order, 'order_paid')) { failed++; continue; }
				const latest = await getOrderByOrderNumberFromDb(orderNumber);
				if (latest?.paymentStatus === 'paid') {
					await upsertOrderInDb({ ...latest, aminoTracking: { ...((latest.aminoTracking as object | undefined) ?? {}), paid: true } });
					paid++;
				}
			}
		} catch {
			failed++;
		}
	}
	return NextResponse.json({ ok: true, created, paid, failed, remainingBatch: candidates.length === 50 });
}
