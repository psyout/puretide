import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getAuth0Client, getDashboardRole } from '@/lib/auth0';

const COOKIE_NAME = 'dashboard_session';
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Bot detection patterns
const BOT_PATTERNS = [
	/googlebot/i,
	/bingbot/i,
	/slurp/i, // Yahoo
	/duckduckbot/i,
	/baiduspider/i,
	/yandexbot/i,
	/facebookexternalhit/i,
	/twitterbot/i,
	/whatsapp/i,
	/telegrambot/i,
	/linkedinbot/i,
	/pinterestbot/i,
	/applebot/i,
	/mj12bot/i,
	/ahrefsbot/i,
	/semrushbot/i,
	/mozbot/i,
];

async function verifyDashboardCookie(value: string | undefined): Promise<boolean> {
	const secret = process.env.DASHBOARD_SECRET;
	if (!secret || !value) return false;
	const [timestamp, signature] = value.split('.');
	if (!timestamp || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
	const signatureBytes = Uint8Array.from(signature.match(/../g) ?? [], (part) => parseInt(part, 16));
	return crypto.subtle.verify('HMAC', key, signatureBytes, encoder.encode(`dashboard-${timestamp}`));
}

function isExpired(timestamp: string): boolean {
	const t = Number(timestamp);
	return Number.isNaN(t) || t < Date.now() - COOKIE_MAX_AGE_MS;
}

function isBot(userAgent: string | null): boolean {
	if (!userAgent) return false;
	return BOT_PATTERNS.some((pattern) => pattern.test(userAgent));
}

export async function proxy(request: NextRequest) {
	const pathname = request.nextUrl.pathname;
	const userAgent = request.headers.get('user-agent');

	// Block bots from accessing the site
	if (isBot(userAgent)) {
		return new Response('Access denied', {
			status: 403,
			headers: {
				'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
			},
		});
	}

	const auth0 = getAuth0Client();
	if (auth0) {
		const authResponse = await auth0.middleware(request);
		if (pathname.startsWith('/auth')) return authResponse;

		if (pathname.startsWith('/dashboard')) {
			const session = await auth0.getSession(request);
			const role = getDashboardRole(session);
			const cookieValue = request.cookies.get(COOKIE_NAME)?.value;
			const timestamp = cookieValue?.split('.')[0] ?? '';
			const hasLegacySession = Boolean(cookieValue) && !isExpired(timestamp) && (await verifyDashboardCookie(cookieValue));

			if (pathname === '/dashboard/login') return authResponse;
			if (role === 'affiliate') {
				if (pathname === '/dashboard' || pathname === '/dashboard/') {
					return NextResponse.redirect(new URL('/dashboard/affiliates', request.url));
				}
				if (pathname !== '/dashboard/affiliates') {
					return NextResponse.redirect(new URL('/dashboard/affiliates', request.url));
				}
				return authResponse;
			}
			if (role !== 'manager' && !hasLegacySession) {
				return NextResponse.redirect(new URL('/dashboard/login', request.url));
			}
			if (pathname === '/dashboard/stock') {
				return NextResponse.redirect(new URL('/dashboard', request.url));
			}
		}

		return authResponse;
	}

	// Skip dashboard auth for API routes, static files, and favicon
	if (pathname.startsWith('/api') || pathname.startsWith('/_next') || pathname.includes('favicon.ico')) {
		return NextResponse.next();
	}

	// Apply dashboard auth if accessing dashboard routes
	if (pathname.startsWith('/dashboard')) {
		if (pathname === '/dashboard/login') {
			return NextResponse.next();
		}
		const cookieValue = request.cookies.get(COOKIE_NAME)?.value;
		const timestamp = cookieValue?.split('.')[0] ?? '';
		if (!cookieValue || isExpired(timestamp) || !(await verifyDashboardCookie(cookieValue))) {
			return NextResponse.redirect(new URL('/dashboard/login', request.url));
		}
		if (pathname === '/dashboard/stock') {
			return NextResponse.redirect(new URL('/dashboard', request.url));
		}
	}

	// Allow all other users (guests) to access the site
	return NextResponse.next();
}

export const config = {
	matcher: ['/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
};
