import assert from 'node:assert/strict';
import test from 'node:test';
import { extractShippingRecipientFromWrikeTask } from '../lib/wrikeShipping';

test('reads the current Wrike order contact format', () => {
	assert.deepEqual(
		extractShippingRecipientFromWrikeTask({
			title: 'Order #abc123 - Alex Rivera',
			description: '<h4>Customer Contact</h4><br /><b>✉️ Email:</b> alex&#64;example.com<br />',
		}),
		{ email: 'alex@example.com', name: 'Alex Rivera' },
	);
});

test('reads a legacy Wrike order contact format', () => {
	assert.deepEqual(
		extractShippingRecipientFromWrikeTask({
			title: 'Order #abc123',
			description: '<b>Name:</b> Alex Rivera<br><b>Email:</b> alex@example.com<br>',
		}),
		{ email: 'alex@example.com', name: 'Alex Rivera' },
	);
});

test('rejects a task without a valid customer email', () => {
	assert.equal(
		extractShippingRecipientFromWrikeTask({ title: 'Order #abc123 - Alex Rivera', description: '<b>✉️ Email:</b> missing' }),
		null,
	);
});
