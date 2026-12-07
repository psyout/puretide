import assert from 'node:assert/strict';
import test from 'node:test';
import { awaitingPaymentStatusId, isPaidStatusChange, paidStatusId } from '../lib/wrikeOrderWorkflow';

test('the order workflow uses distinct awaiting and paid statuses', () => {
	assert.notEqual(awaitingPaymentStatusId, paidStatusId);
});

test('only a transition into Paid confirms payment', () => {
	assert.equal(isPaidStatusChange({ oldCustomStatusId: awaitingPaymentStatusId, customStatusId: paidStatusId }), true);
	assert.equal(isPaidStatusChange({ oldCustomStatusId: paidStatusId, customStatusId: paidStatusId }), false);
	assert.equal(isPaidStatusChange({ oldCustomStatusId: awaitingPaymentStatusId, customStatusId: 'completed' }), false);
});
