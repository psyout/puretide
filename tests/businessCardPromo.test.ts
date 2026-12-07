import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { calculateCheckoutPricing } from '../lib/checkoutPricing';

test('checkout does not silently drop an unavailable printed-card code', () => {
	const result = calculateCheckoutPricing({ trustedCartItems: [{ id: 'item', price: 100, quantity: 1 }], promoCodes: [], requestedPromoCode: 'CARD25', paymentMethod: 'etransfer', baseShippingCost: 15, sitewideSaleEnabled: false });
	assert.equal(result.ok, false);
});

test('shared 25% and 30% card codes allow one active order per email', async () => {
	const directory = mkdtempSync(path.join(tmpdir(), 'puretide-card-promo-'));
	process.env.ORDERS_DB_PATH = path.join(directory, 'orders.sqlite');
	try {
		const db = await import('../lib/ordersDb');
		const first = { id: 'order_card_promo_1', orderNumber: 'PROMO-1', createdAt: new Date().toISOString(), paymentStatus: 'pending', customer: { email: 'Customer@Example.com' }, promoCode: 'CARD25' };
		assert.equal(await db.createOrderWithBusinessCardPromo(first, 'CARD25', 'Customer@Example.com'), true);
		assert.equal(await db.isBusinessCardPromoAvailable('customer@example.com'), false);
		assert.equal(await db.createOrderWithBusinessCardPromo({ ...first, id: 'order_card_promo_2', orderNumber: 'PROMO-2', promoCode: 'CARD30' }, 'CARD30', 'customer@example.com'), false);
		assert.equal(await db.getOrderByOrderNumberFromDb('PROMO-2'), null);
		await assert.rejects(
			db.reserveCardPaymentOrder(
				{ key: 'business-card-card-attempt-key', orderNumber: 'PROMO-CARD', orderId: 'order_card_promo_card', payloadHash: 'card-payload', expiresAt: new Date(Date.now() + 60_000).toISOString() },
				{ ...first, id: 'order_card_promo_card', orderNumber: 'PROMO-CARD', promoCode: 'CARD30' },
				{ code: 'CARD30', email: 'customer@example.com' },
			),
			db.BusinessCardPromoUsedError,
		);
		assert.equal(await db.getOrderByOrderNumberFromDb('PROMO-CARD'), null);
		assert.equal((await db.listBusinessCardPromoOrders()).length, 1);
		await db.upsertOrderInDb({ ...first, paymentStatus: 'failed' });
		assert.equal(await db.isBusinessCardPromoAvailable('customer@example.com'), true);
		assert.equal(await db.createOrderWithBusinessCardPromo({ ...first, id: 'order_card_promo_2', orderNumber: 'PROMO-2', promoCode: 'CARD30' }, 'CARD30', 'customer@example.com'), true);
		await db.upsertOrderInDb({ ...first, id: 'order_card_promo_2', orderNumber: 'PROMO-2', promoCode: 'CARD30', paymentStatus: 'paid' });
		assert.equal(await db.isBusinessCardPromoAvailable('customer@example.com'), false);
		await db.upsertOrderInDb({ ...first, id: 'order_card_promo_2', orderNumber: 'PROMO-2', promoCode: 'CARD30', paymentStatus: 'refunded' });
		assert.equal(await db.isBusinessCardPromoAvailable('customer@example.com'), false);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
