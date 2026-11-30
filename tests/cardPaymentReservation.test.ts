import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('a card checkout key reserves exactly one order and retains its payload binding', async () => {
	const directory = mkdtempSync(path.join(tmpdir(), 'puretide-card-reservation-'));
	process.env.ORDERS_DB_PATH = path.join(directory, 'orders.sqlite');
	try {
		const { reserveCardPaymentOrder, completeCardPaymentReservation, getOrderByOrderNumberFromDb, listPendingCardOrdersFromDb } = await import('../lib/ordersDb');
		const expiresAt = new Date(Date.now() + 60_000).toISOString();
		const first = await reserveCardPaymentOrder(
			{ key: 'checkout-reservation-test-key', orderNumber: 'CARD-ONE', orderId: 'order_card_one', payloadHash: 'hash-one', expiresAt },
			{ id: 'order_card_one', orderNumber: 'CARD-ONE', createdAt: new Date().toISOString(), paymentStatus: 'pending', paymentProvider: 'gatewaylinx_api', total: 42 },
		);
		const second = await reserveCardPaymentOrder(
			{ key: 'checkout-reservation-test-key', orderNumber: 'CARD-TWO', orderId: 'order_card_two', payloadHash: 'hash-two', expiresAt },
			{ id: 'order_card_two', orderNumber: 'CARD-TWO', createdAt: new Date().toISOString(), paymentStatus: 'pending', paymentProvider: 'gatewaylinx_api', total: 52 },
		);
		assert.equal(first.reserved, true);
		assert.equal(second.reserved, false);
		assert.equal(second.entry.orderNumber, 'CARD-ONE');
		assert.equal(second.entry.payloadHash, 'hash-one');
		assert.equal(await getOrderByOrderNumberFromDb('CARD-TWO'), null);
		await completeCardPaymentReservation(first.entry.key, first.entry.orderNumber, 'https://api.gatewaylinx.com/checkout/test');
		assert.equal((await listPendingCardOrdersFromDb()).length, 1);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
