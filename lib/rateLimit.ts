/**
 * In-memory rate limit by IP. No third party; resets on process restart.
 * Use for contact form and checkout to reduce bot/abuse.
 */
import { isIP } from 'node:net';

function normalizeIp(value: string): string {
	let candidate = value.trim();
	if (!candidate) return '';
	if (candidate.startsWith('[') && candidate.endsWith(']')) {
		candidate = candidate.slice(1, -1);
	}
	// Remove optional port from IPv4 "1.2.3.4:1234" format.
	if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(candidate)) {
		candidate = candidate.split(':')[0];
	}
	return isIP(candidate) ? candidate : '';
}

function getClientIp(request: Request): string {
	// Nginx overwrites X-Real-IP with its observed peer address. Other forwarding
	// headers can be supplied by clients and must not outrank that value.
	const directHeaders = ['x-real-ip', 'x-vercel-forwarded-for', 'cf-connecting-ip'];
	for (const header of directHeaders) {
		const value = request.headers.get(header);
		if (!value) continue;
		const normalized = normalizeIp(value);
		if (normalized) return normalized;
	}
	const forwarded = request.headers.get('x-forwarded-for');
	if (forwarded) {
		const candidates = forwarded.split(',').map((part) => normalizeIp(part));
		const firstValid = candidates.find(Boolean);
		if (firstValid) return firstValid;
	}
	return '';
}

const store = new Map<string, { count: number; resetAt: number }>();

const WINDOW_MS = 60 * 60 * 1000; // 1 hour
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // 10 min
let lastCleanup = Date.now();

function cleanup(): void {
	const now = Date.now();
	if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
	lastCleanup = now;
	Array.from(store.entries()).forEach(([key, value]) => {
		if (value.resetAt < now) store.delete(key);
	});
}

/**
 * Returns true if the request is allowed, false if rate limited.
 * Call this at the start of the handler; if false, return 429.
 */
export function checkRateLimit(
	request: Request,
	key: string,
	maxRequests: number,
	windowMs: number = WINDOW_MS,
): { allowed: boolean; ip: string } {
	const rawIp = getClientIp(request);
	const ip = rawIp || 'anonymous'; // treat missing IP as single bucket to avoid bypass

	const storeKey = `${key}:${ip}`;
	const now = Date.now();
	let entry = store.get(storeKey);

	if (!entry) {
		store.set(storeKey, { count: 1, resetAt: now + windowMs });
		cleanup();
		return { allowed: true, ip };
	}

	if (now >= entry.resetAt) {
		entry = { count: 1, resetAt: now + windowMs };
		store.set(storeKey, entry);
		cleanup();
		return { allowed: true, ip };
	}

	entry.count += 1;
	if (entry.count > maxRequests) {
		return { allowed: false, ip };
	}
	return { allowed: true, ip };
}
