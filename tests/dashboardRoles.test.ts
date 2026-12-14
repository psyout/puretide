import test from 'node:test';
import assert from 'node:assert/strict';
import type { SessionData } from '@auth0/nextjs-auth0/types';
import { getDashboardRole } from '../lib/auth0';

const originalManagerEmails = process.env.DASHBOARD_AUTH0_EMAILS;
const originalAffiliateEmails = process.env.DASHBOARD_AFFILIATE_EMAILS;

function session(email: string, emailVerified = true): SessionData {
	return { user: { email, email_verified: emailVerified } } as SessionData;
}

test.afterEach(() => {
	if (originalManagerEmails === undefined) delete process.env.DASHBOARD_AUTH0_EMAILS;
	else process.env.DASHBOARD_AUTH0_EMAILS = originalManagerEmails;
	if (originalAffiliateEmails === undefined) delete process.env.DASHBOARD_AFFILIATE_EMAILS;
	else process.env.DASHBOARD_AFFILIATE_EMAILS = originalAffiliateEmails;
});

test('verified users receive the role assigned to their email', () => {
	process.env.DASHBOARD_AUTH0_EMAILS = ' manager@example.com ';
	process.env.DASHBOARD_AFFILIATE_EMAILS = 'Affiliate@Example.com';
	assert.equal(getDashboardRole(session('MANAGER@example.com')), 'manager');
	assert.equal(getDashboardRole(session('affiliate@example.com')), 'affiliate');
	assert.equal(getDashboardRole(session('affiliate@example.com', false)), null);
	assert.equal(getDashboardRole(session('unknown@example.com')), null);
});

test('affiliate assignment takes precedence over manager assignment', () => {
	process.env.DASHBOARD_AUTH0_EMAILS = 'both@example.com';
	process.env.DASHBOARD_AFFILIATE_EMAILS = 'both@example.com';
	assert.equal(getDashboardRole(session('both@example.com')), 'affiliate');
});
