import assert from 'node:assert/strict';
import test from 'node:test';
import { isStaleFulfillmentRetry } from '../lib/retryJobs';
import { shouldSendPaidFulfillmentEmail } from '../lib/orderFulfillment';
import { matchesOrderTaskTitle } from '../lib/wrike';

test('old fulfillment jobs require manual review, while recent retries can resume', () => {
	const now = Date.parse('2026-12-02T12:00:00Z');
	assert.equal(isStaleFulfillmentRetry('2026-11-03T23:09:00Z', now), true);
	assert.equal(isStaleFulfillmentRetry('2026-12-02T11:00:00Z', now), false);
});

test('paid card email is not resent after a recorded successful send', () => {
	const order = { emailStatus: { sent: true }, adminEmailStatus: { sent: true } };
	assert.equal(shouldSendPaidFulfillmentEmail(order, 'customer', 'creditcard'), false);
	assert.equal(shouldSendPaidFulfillmentEmail(order, 'admin', 'creditcard'), false);
});

test('earlier transfer instructions do not suppress a paid transfer receipt', () => {
	const order = { emailStatus: { sent: true }, adminEmailStatus: { sent: true } };
	assert.equal(shouldSendPaidFulfillmentEmail(order, 'customer', 'etransfer'), true);
	assert.equal(shouldSendPaidFulfillmentEmail({ ...order, paidCustomerEmailSentAt: '2026-12-02T12:00:00Z' }, 'customer', 'etransfer'), false);
});

test('Wrike order task lookup matches the complete order number', () => {
	assert.equal(matchesOrderTaskTitle('Order #c5ba4cea08 - Carol Thatcher', 'c5ba4cea08'), true);
	assert.equal(matchesOrderTaskTitle('Order #c5ba4cea080 - Another Order', 'c5ba4cea08'), false);
});
