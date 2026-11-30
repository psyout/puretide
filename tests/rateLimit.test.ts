import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRateLimit } from '../lib/rateLimit';

test('rate limiting uses the proxy address before client supplied forwarding headers', () => {
	const key = `proxy-ip-${crypto.randomUUID()}`;
	const first = new Request('https://puretide.ca/api/contact', {
		headers: { 'x-real-ip': '203.0.113.8', 'cf-connecting-ip': '203.0.113.9' },
	});
	const second = new Request('https://puretide.ca/api/contact', {
		headers: { 'x-real-ip': '203.0.113.8', 'cf-connecting-ip': '203.0.113.10' },
	});
	assert.deepEqual(checkRateLimit(first, key, 1), { allowed: true, ip: '203.0.113.8' });
	assert.deepEqual(checkRateLimit(second, key, 1), { allowed: false, ip: '203.0.113.8' });
});

test('invalid IP addresses share the anonymous rate limit bucket', () => {
	const key = `invalid-ip-${crypto.randomUUID()}`;
	const request = new Request('https://puretide.ca/api/contact', {
		headers: { 'x-real-ip': '999.999.999.999' },
	});
	assert.deepEqual(checkRateLimit(request, key, 1), { allowed: true, ip: 'anonymous' });
	assert.deepEqual(checkRateLimit(request, key, 1), { allowed: false, ip: 'anonymous' });
});
