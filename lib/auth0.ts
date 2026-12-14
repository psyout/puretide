import { Auth0Client } from '@auth0/nextjs-auth0/server';
import type { SessionData } from '@auth0/nextjs-auth0/types';

export function isAuth0Configured(): boolean {
	// Keep these references explicit. Next.js can inline statically referenced
	// environment variables into the Edge middleware bundle, but not dynamic
	// lookups such as process.env[name].
	return Boolean(
		process.env.AUTH0_DOMAIN?.trim() &&
			process.env.AUTH0_CLIENT_ID?.trim() &&
			process.env.AUTH0_CLIENT_SECRET?.trim() &&
			process.env.AUTH0_SECRET?.trim()
	);
}

function allowedDashboardEmails(envValue: string | undefined): Set<string> {
	return new Set(
		(envValue ?? '')
			.split(',')
			.map((email) => email.trim().toLowerCase())
			.filter(Boolean)
	);
}

export type DashboardRole = 'manager' | 'affiliate' | null;

export function getDashboardRole(session: SessionData | null): DashboardRole {
	const email = typeof session?.user?.email === 'string' ? session.user.email.trim().toLowerCase() : '';
	const emailVerified = session?.user?.email_verified === true;
	if (!emailVerified || !email) return null;
	if (allowedDashboardEmails(process.env.DASHBOARD_AUTH0_EMAILS).has(email)) return 'manager';
	if (allowedDashboardEmails(process.env.DASHBOARD_AFFILIATE_EMAILS).has(email)) return 'affiliate';
	return null;
}

export function isAllowedDashboardSession(session: SessionData | null): boolean {
	return getDashboardRole(session) !== null;
}

export function getDashboardSessionEmail(session: SessionData | null): string | null {
	const email = session?.user?.email;
	return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
}

let auth0Client: Auth0Client | null = null;

export function getAuth0Client(): Auth0Client | null {
	if (!isAuth0Configured()) return null;
	if (!auth0Client) {
		auth0Client = new Auth0Client({
			domain: process.env.AUTH0_DOMAIN?.trim(),
			clientId: process.env.AUTH0_CLIENT_ID?.trim(),
			clientSecret: process.env.AUTH0_CLIENT_SECRET?.trim(),
			secret: process.env.AUTH0_SECRET?.trim(),
			appBaseUrl: process.env.APP_BASE_URL?.trim() || undefined,
			// The dashboard only needs the user's identity. Omitting offline_access
			// avoids storing an unnecessary refresh token in the session cookie.
			authorizationParameters: { scope: 'openid profile email' },
			signInReturnToPath: '/dashboard',
		});
	}
	return auth0Client;
}
