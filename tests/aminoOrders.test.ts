import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { aminoOrderEvent, deliverAminoOrder } from '../lib/aminoOrders';

const order = {
	id: 'order_123',
	orderNumber: '123',
	createdAt: '2026-12-18T12:00:00.000Z',
	paidAt: '2026-12-18T12:05:00.000Z',
	paymentStatus: 'paid',
	customer: { email: ' Buyer@Example.com ' },
	cartItems: [{ id: '5-amino', name: '5-Amino-1MQ', price: 80, quantity: 2 }],
	subtotal: 160,
	discountAmount: 64,
	shippingCost: 20,
	total: 116,
	promoCode: 'PUREFIRE',
};

test('Amino order event carries cents, promo code, and buyer identity', () => {
	const event = aminoOrderEvent(order, 'order_paid');
	assert.equal(event?.email, 'buyer@example.com');
	assert.equal(event?.occurredAt, order.paidAt);
	assert.equal(event?.payload.money.total, 11600);
	assert.equal(event?.payload.money.discount, 6400);
	assert.equal(event?.payload.promo_code, 'PUREFIRE');
	assert.equal(event?.payload.items[0].line_total, 16000);
	assert.equal(event?.dedupeKey, 'order_paid:order_123');
});

test('Amino order delivery signs exactly the submitted body and checks the event result', async () => {
	const previous = process.env.AMINO_ENGINE_SERVER_KEY;
	process.env.AMINO_ENGINE_SERVER_KEY = 'test-key';
	try {
		const fakeFetch = async (_url: string | URL | Request, init?: RequestInit) => {
			const body = String(init?.body);
			const headers = new Headers(init?.headers);
			const expected = createHmac('sha256', 'test-key').update(`${headers.get('X-AE-Timestamp')}.${body}`).digest('hex');
			assert.equal(headers.get('X-AE-Signature'), `sha256=${expected}`);
			assert.equal(headers.get('X-AE-Site-URL'), 'https://puretide.ca');
			return new Response(JSON.stringify({ results: [{ status: 'accepted' }] }), { status: 200 });
		};
		assert.equal(await deliverAminoOrder(order, 'order_created', fakeFetch as typeof fetch), true);
	} finally {
		if (previous === undefined) delete process.env.AMINO_ENGINE_SERVER_KEY;
		else process.env.AMINO_ENGINE_SERVER_KEY = previous;
	}
});
