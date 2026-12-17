import test from 'node:test';
import assert from 'node:assert/strict';
import { matomoOrderPayload } from '../lib/matomoOrders';

test('Matomo receives paid orders with numeric totals and full item details', () => {
	const params = matomoOrderPayload({
		orderNumber: 'PT-123', paymentStatus: 'paid', total: 104.5, subtotal: 100,
		shippingCost: 9.5, discountAmount: 5,
		cartItems: [{ id: 'sku-1', name: 'Product', price: 50, quantity: 2 }],
	});
	assert.ok(params);
	assert.equal(params.get('ec_id'), 'PT-123');
	assert.equal(params.get('revenue'), '104.5');
	assert.equal(params.get('ec_sh'), '9.5');
	assert.deepEqual(JSON.parse(params.get('ec_items') ?? ''), [['sku-1', 'Product', '', 50, 2]]);
});

test('Matomo never receives pending or failed orders', () => {
	for (const paymentStatus of ['pending', 'failed']) {
		assert.equal(matomoOrderPayload({ orderNumber: 'PT-123', paymentStatus, total: 104.5 }), null);
	}
});
