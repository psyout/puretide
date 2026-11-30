import { readSheetPromoCodes, readSheetClients, readSheetFriendsFamilyAllowlist, readSheetPromotionCampaigns } from './stockSheet';
import { readProducts } from './productCatalog';
import type { FriendsFamilySheetEntry } from './stockSheet';
import type { PromotionCampaign } from '@/types/product';
import type { Product } from '@/types/product';
import { getAutomaticSitewidePromo } from './promo';

// Product and operational data can tolerate longer caching. Promo codes use a
// short TTL so independently running production workers converge quickly when
// a campaign is toggled directly in Google Sheets.
const PRODUCT_CACHE_TTL_MS = 5 * 60 * 1000;
const PROMO_CACHE_TTL_MS = 10 * 60 * 1000;
const PROMO_CODE_CACHE_TTL_MS = 30 * 1000;

type CachedEntry<T> = {
	data: T;
	expiresAt: number;
};

const productCache = new Map<string, CachedEntry<any>>();
const promoCache = new Map<string, CachedEntry<any>>();
let promoInFlight: Promise<Awaited<ReturnType<typeof readSheetPromoCodes>>> | null = null;
let promoGeneration = 0;
const clientCache = new Map<string, CachedEntry<any>>();
const friendsFamilyCache = new Map<string, CachedEntry<any>>();
const promotionCampaignCache = new Map<string, CachedEntry<any>>();

function isExpired(entry: CachedEntry<any>): boolean {
	return Date.now() > entry.expiresAt;
}

function getFromCache<T>(cache: Map<string, CachedEntry<T>>, key: string): T | null {
	const entry = cache.get(key);
	if (!entry || isExpired(entry)) {
		return null;
	}
	return entry.data;
}

function setCache<T>(cache: Map<string, CachedEntry<T>>, key: string, data: T, ttlMs: number): void {
	cache.set(key, {
		data,
		expiresAt: Date.now() + ttlMs,
	});
}

function isPromotionInSchedule(campaign: PromotionCampaign, now: Date): boolean {
	if (!campaign.active || campaign.tiers.length === 0) return false;
	if (campaign.startDate) {
		const start = new Date(campaign.startDate);
		if (!Number.isNaN(start.getTime()) && now < start) return false;
	}
	if (campaign.endDate) {
		const end = new Date(campaign.endDate);
		if (!Number.isNaN(end.getTime()) && now > end) return false;
	}
	return true;
}

// Product caching
export async function getCachedProducts() {
	const cacheKey = 'products';
	const cached = getFromCache(productCache, cacheKey);
	if (cached) return cached;

	try {
		const products = await readProducts();
		setCache(productCache, cacheKey, products, PRODUCT_CACHE_TTL_MS);
		return products;
	} catch (error) {
		// If cache has stale data, return it as fallback
		const staleEntry = productCache.get(cacheKey);
		if (staleEntry) {
			console.warn('Using stale product cache due to fetch error:', error);
			return staleEntry.data;
		}
		throw error;
	}
}

// Promo code caching
export async function getCachedSheetPromoCodes() {
	const cacheKey = 'promos';
	const cached = getFromCache(promoCache, cacheKey);
	if (cached) return cached;
	if (promoInFlight) return promoInFlight;

	const generation = promoGeneration;
	const request = (async () => {
		try {
			const promos = await readSheetPromoCodes();
			if (generation === promoGeneration) setCache(promoCache, cacheKey, promos, PROMO_CODE_CACHE_TTL_MS);
			return promos;
		} catch (error) {
			const staleEntry = promoCache.get(cacheKey);
			if (staleEntry) {
				console.warn('Using stale promo cache due to fetch error:', error);
				return staleEntry.data;
			}
			throw error;
		}
	})();
	promoInFlight = request;
	try {
		return await request;
	} finally {
		if (promoInFlight === request) promoInFlight = null;
	}
}

export async function getCachedAutomaticSitewidePromo() {
	// Checkout endpoints read the sheet again before accepting an order. The
	// layout only needs a short-lived display value, shared with promo lookups.
	return getAutomaticSitewidePromo(await getCachedSheetPromoCodes());
}

// Promotion campaign caching
export async function getCachedSheetPromotionCampaigns(): Promise<PromotionCampaign[]> {
	const cacheKey = 'promotion-campaigns';
	const cached = getFromCache(promotionCampaignCache, cacheKey);
	if (cached) return cached;

	try {
		const campaigns = await readSheetPromotionCampaigns();
		setCache(promotionCampaignCache, cacheKey, campaigns, PROMO_CACHE_TTL_MS);
		return campaigns;
	} catch (error) {
		const staleEntry = promotionCampaignCache.get(cacheKey);
		if (staleEntry) {
			console.warn('Using stale promotion campaign cache due to fetch error:', error);
			return staleEntry.data;
		}
		throw error;
	}
}

export async function getCachedActivePromotionCampaign(): Promise<PromotionCampaign | null> {
	const campaigns = await getCachedSheetPromotionCampaigns();
	const now = new Date();
	return campaigns.find((campaign) => isPromotionInSchedule(campaign, now)) ?? null;
}

// Friends & Family allowlist caching
export async function getCachedSheetFriendsFamilyAllowlist(): Promise<FriendsFamilySheetEntry[]> {
	const cacheKey = 'friends-family';
	const cached = getFromCache(friendsFamilyCache, cacheKey);
	if (cached) return cached;

	try {
		const entries = await readSheetFriendsFamilyAllowlist();
		setCache(friendsFamilyCache, cacheKey, entries, PROMO_CACHE_TTL_MS);
		return entries;
	} catch (error) {
		// If cache has stale data, return it as fallback
		const staleEntry = friendsFamilyCache.get(cacheKey);
		if (staleEntry) {
			console.warn('Using stale Friends & Family cache due to fetch error:', error);
			return staleEntry.data;
		}
		throw error;
	}
}

// Client caching
export async function getCachedSheetClients() {
	const cacheKey = 'clients';
	const cached = getFromCache(clientCache, cacheKey);
	if (cached) return cached;

	try {
		const clients = await readSheetClients();
		setCache(clientCache, cacheKey, clients, PROMO_CACHE_TTL_MS);
		return clients;
	} catch (error) {
		// If cache has stale data, return it as fallback
		const staleEntry = clientCache.get(cacheKey);
		if (staleEntry) {
			console.warn('Using stale client cache due to fetch error:', error);
			return staleEntry.data;
		}
		throw error;
	}
}

// Cache warming function (call during app startup)
export async function warmCaches() {
	try {
		await Promise.all([
			getCachedProducts(),
			getCachedSheetPromoCodes(),
			getCachedSheetClients(),
			getCachedSheetFriendsFamilyAllowlist(),
			getCachedSheetPromotionCampaigns(),
		]);
		console.log('Cache warming completed');
	} catch (error) {
		console.warn('Cache warming failed:', error);
	}
}

/**
 * Refresh Google Sheets-backed caches atomically. Existing cached values remain
 * available if any upstream read fails.
 */
export async function refreshSheetCaches() {
	const [promos, clients, friendsFamily, promotionCampaigns] = await Promise.all([
		readSheetPromoCodes(),
		readSheetClients(),
		readSheetFriendsFamilyAllowlist(),
		readSheetPromotionCampaigns(),
	]);

	setCache(promoCache, 'promos', promos, PROMO_CODE_CACHE_TTL_MS);
	promoGeneration++;
	promoInFlight = null;
	setCache(clientCache, 'clients', clients, PROMO_CACHE_TTL_MS);
	setCache(friendsFamilyCache, 'friends-family', friendsFamily, PROMO_CACHE_TTL_MS);
	setCache(promotionCampaignCache, 'promotion-campaigns', promotionCampaigns, PROMO_CACHE_TTL_MS);

	return {
		promoCodes: promos.length,
		clients: clients.length,
		friendsFamily: friendsFamily.length,
		promotionCampaigns: promotionCampaigns.length,
	};
}

export function primeProductCache(products: Product[]) {
	setCache(productCache, 'products', products, PRODUCT_CACHE_TTL_MS);
}

// Cache invalidation functions
export function invalidateProductCache() {
	productCache.clear();
}

export function invalidatePromoCache() {
	promoCache.clear();
	promoGeneration++;
	promoInFlight = null;
}

export function invalidateClientCache() {
	clientCache.clear();
}

export function invalidateFriendsFamilyCache() {
	friendsFamilyCache.clear();
}

export function invalidatePromotionCampaignCache() {
	promotionCampaignCache.clear();
}

export function invalidateAllCaches() {
	productCache.clear();
	promoCache.clear();
	promoGeneration++;
	promoInFlight = null;
	clientCache.clear();
	friendsFamilyCache.clear();
	promotionCampaignCache.clear();
}
