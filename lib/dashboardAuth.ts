import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuth0Client, getDashboardRole, getDashboardSessionEmail } from '@/lib/auth0';

export const DASHBOARD_COOKIE_NAME = 'dashboard_session';
const COOKIE_NAME = DASHBOARD_COOKIE_NAME;
const COOKIE_MAX_AGE_DAYS = 7;

function getSecret(): string | undefined {
	return process.env.DASHBOARD_SECRET;
}

function signValue(value: string, secret: string): string {
	return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function createSessionCookie(): { name: string; value: string; options: string } {
	const secret = getSecret();
	if (!secret) {
		throw new Error('DASHBOARD_SECRET is not set');
	}
	const timestamp = String(Date.now());
	const signature = signValue(`dashboard-${timestamp}`, secret);
	const value = `${timestamp}.${signature}`;
	const maxAge = COOKIE_MAX_AGE_DAYS * 24 * 60 * 60;
	const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
	const options = `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
	return { name: COOKIE_NAME, value, options };
}

export function verifySessionCookie(cookieHeader: string | null): boolean {
	const secret = getSecret();
	if (!secret) return false;
	if (!cookieHeader) return false;
	const cookies = cookieHeader.split(';').map((c) => c.trim());
	const sessionCookie = cookies.find((c) => c.startsWith(`${COOKIE_NAME}=`));
	if (!sessionCookie) return false;
	const value = sessionCookie.slice(COOKIE_NAME.length + 1).trim();
	const [timestamp, signature] = value.split('.');
	if (!timestamp || !signature) return false;
	const expected = signValue(`dashboard-${timestamp}`, secret);
	let signatureBuffer: Buffer;
	let expectedBuffer: Buffer;
	try {
		signatureBuffer = Buffer.from(signature, 'hex');
		expectedBuffer = Buffer.from(expected, 'hex');
	} catch {
		return false;
	}
	if (signatureBuffer.length === 0 || expectedBuffer.length === 0 || signatureBuffer.length !== expectedBuffer.length) {
		return false;
	}
	if (!crypto.timingSafeEqual(signatureBuffer, expectedBuffer)) {
		return false;
	}
	const ts = Number(timestamp);
	if (Number.isNaN(ts) || ts < Date.now() - COOKIE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
		return false;
	}
	return true;
}

async function requireDashboardRole(request: Request, allowAffiliate: boolean): Promise<NextResponse | null> {
	const auth0 = getAuth0Client();
	if (auth0) {
		const session = await auth0.getSession();
		const role = getDashboardRole(session);
		if (role === 'manager' || (allowAffiliate && role === 'affiliate')) return null;
		if (role === 'affiliate') return NextResponse.json({ ok: false, error: 'Forbidden.' }, { status: 403 });
	}

	const cookieHeader = request.headers.get('cookie');
	if (!verifySessionCookie(cookieHeader)) {
		return NextResponse.json({ ok: false, error: 'Unauthorized.' }, { status: 401 });
	}
	return null;
}

export function requireDashboardAuth(request: Request): Promise<NextResponse | null> {
	return requireDashboardRole(request, false);
}

export function requireAffiliateDashboardAuth(request: Request): Promise<NextResponse | null> {
	return requireDashboardRole(request, true);
}

export async function getDashboardAccountEmail(): Promise<string | null> {
	const auth0 = getAuth0Client();
	if (!auth0) return null;
	const session = await auth0.getSession();
	const email = session?.user?.email;
	return typeof email === 'string' ? email.trim().toLowerCase() : null;
}

export async function getDashboardAffiliateScope(): Promise<{ isAffiliate: boolean; email: string | null }> {
	const auth0 = getAuth0Client();
	if (!auth0) return { isAffiliate: false, email: null };
	const session = await auth0.getSession();
	return { isAffiliate: getDashboardRole(session) === 'affiliate', email: getDashboardSessionEmail(session) };
}
