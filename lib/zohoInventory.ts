import type { Product } from '@/types/product';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

type ZohoCustomField = {
	customfield_id?: string | number;
	label?: string;
	api_name?: string;
	value?: unknown;
	value_formatted?: unknown;
};

export type ZohoInventoryItem = {
	item_id?: string | number;
	group_id?: string | number;
	group_name?: string;
	name?: string;
	sku?: string;
	status?: string;
	rate?: string | number;
	purchase_rate?: string | number;
	stock_on_hand?: string | number;
	available_stock?: string | number;
	actual_available_stock?: string | number;
	attribute_name1?: string;
	attribute_option_name1?: string;
	image_id?: string | number;
	image_name?: string;
	image_type?: string;
	locations?: Array<{
		status?: string;
		location_stock_on_hand?: string | number;
		location_available_stock?: string | number;
		location_actual_available_stock?: string | number;
	}>;
	custom_fields?: ZohoCustomField[];
	[key: string]: unknown;
};

type ZohoItemsResponse = {
	code?: number;
	message?: string;
	items?: ZohoInventoryItem[];
	page_context?: { has_more_page?: boolean };
};

type ZohoItemResponse = {
	code?: number;
	message?: string;
	item?: ZohoInventoryItem;
};

type ZohoTokenResponse = {
	access_token?: string;
	expires_in?: number;
	error?: string;
	error_description?: string;
};

type ZohoApiResponse = {
	code?: number;
	message?: string;
};

export type StockDeductionItem = {
	id: string;
	name?: string;
	quantity: number;
};

export type ZohoStockSnapshotItem = {
	slug: string;
	stock: number;
	zohoItemId: string;
	sku?: string;
	name: string;
	status: NonNullable<Product['status']>;
};

export type ZohoWebsiteStatus = 'published' | 'draft' | 'inactive';

let cachedAccessToken: { value: string; expiresAt: number } | null = null;
type ProductCatalogCache = { products: Product[]; refreshedAt: number; expiresAt: number };
type ItemDetailCache = { item: ZohoInventoryItem; expiresAt: number };
type ItemListCache = { items: ZohoInventoryItem[]; refreshedAt: number; expiresAt: number };

let cachedProductCatalog: ProductCatalogCache | null = null;
let pendingProductCatalogRead: Promise<Product[]> | null = null;
let pendingForcedProductCatalogRefresh: Promise<Product[]> | null = null;
let persistentCatalogLoaded = false;
const cachedItemDetails = new Map<string, ItemDetailCache>();
let cachedItemList: ItemListCache | null = null;
let pendingItemListRead: Promise<ZohoInventoryItem[]> | null = null;
let zohoBlockedUntil = 0;
let zohoApiCallsSinceStart = 0;
let lastZohoApiCallAt: number | null = null;
let lastZohoApiError: string | null = null;

const DEFAULT_CATALOG_CACHE_TTL_MS = 30 * 60 * 1000;
// Keep this below the 30-minute cron interval so each scheduled stock sync gets
// one fresh list while storefront reads in the same window reuse it.
const DEFAULT_ITEM_LIST_CACHE_TTL_MS = 25 * 60 * 1000;
const DEFAULT_ITEM_DETAIL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const DEFAULT_BURST_RATE_LIMIT_COOLDOWN_MS = 2 * 60 * 1000;

const positiveDuration = (value: unknown, fallback: number) => {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const getCatalogCacheTtlMs = () => positiveDuration(process.env.ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS, DEFAULT_CATALOG_CACHE_TTL_MS);
const getItemListCacheTtlMs = () => positiveDuration(process.env.ZOHO_INVENTORY_ITEMS_CACHE_TTL_MS, DEFAULT_ITEM_LIST_CACHE_TTL_MS);
const getItemDetailCacheTtlMs = () => positiveDuration(process.env.ZOHO_INVENTORY_DETAIL_CACHE_TTL_MS, DEFAULT_ITEM_DETAIL_CACHE_TTL_MS);
const getRateLimitCooldownMs = () => positiveDuration(process.env.ZOHO_INVENTORY_RATE_LIMIT_COOLDOWN_MS, DEFAULT_RATE_LIMIT_COOLDOWN_MS);
const getBurstRateLimitCooldownMs = () => positiveDuration(process.env.ZOHO_INVENTORY_BURST_RATE_LIMIT_COOLDOWN_MS, DEFAULT_BURST_RATE_LIMIT_COOLDOWN_MS);
const getPersistentCachePath = () => {
	const configuredPath = process.env.ZOHO_INVENTORY_CACHE_PATH?.trim();
	if (configuredPath) return configuredPath;
	const ordersDatabasePath = process.env.ORDERS_DB_PATH?.trim();
	if (ordersDatabasePath) return path.join(path.dirname(ordersDatabasePath), 'zoho-products-cache.json');
	return path.join(process.cwd(), 'data', 'zoho-products-cache.json');
};

const cloneProducts = (products: Product[]) =>
	products.map((product) => ({
		...product,
		...(product.icons ? { icons: [...product.icons] } : {}),
		...(product.variants ? { variants: product.variants.map((variant) => ({ ...variant })) } : {}),
	}));

async function loadPersistentCatalog() {
	if (persistentCatalogLoaded) return;
	persistentCatalogLoaded = true;
	try {
		const payload = JSON.parse(await readFile(getPersistentCachePath(), 'utf8')) as { refreshedAt?: unknown; products?: unknown };
		const refreshedAt = Number(payload.refreshedAt);
		if (!Number.isFinite(refreshedAt) || !Array.isArray(payload.products) || payload.products.length === 0) return;
		cachedProductCatalog = {
			products: payload.products as Product[],
			refreshedAt,
			expiresAt: refreshedAt + getCatalogCacheTtlMs(),
		};
	} catch (error) {
		if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') {
			console.warn(JSON.stringify({ label: 'zoho:catalog_cache:load_failed', message: error instanceof Error ? error.message : String(error) }));
		}
	}
}

async function persistCatalog(cache: ProductCatalogCache) {
	try {
		const cachePath = getPersistentCachePath();
		await mkdir(path.dirname(cachePath), { recursive: true });
		const temporaryPath = `${cachePath}.${process.pid}.tmp`;
		await writeFile(temporaryPath, JSON.stringify({ version: 1, refreshedAt: cache.refreshedAt, products: cache.products }), { mode: 0o600 });
		await rename(temporaryPath, cachePath);
	} catch (error) {
		console.warn(JSON.stringify({ label: 'zoho:catalog_cache:persist_failed', message: error instanceof Error ? error.message : String(error) }));
	}
}

const canonicalize = (value: unknown) =>
	String(value ?? '')
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '');

const asTrimmedString = (value: unknown) => String(value ?? '').trim();

const asFiniteNumber = (value: unknown): number | null => {
	const normalized = typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
	if (normalized === '' || normalized == null) return null;
	const number = Number(normalized);
	return Number.isFinite(number) ? number : null;
};

const normalizeWebsiteStatus = (value: unknown): NonNullable<Product['status']> => {
	switch (asTrimmedString(value).toLowerCase()) {
		case 'published':
		case 'active':
			return 'published';
		case 'draft':
			return 'draft';
		case 'stock-out':
		case 'stock out':
			return 'stock-out';
		case 'inactive':
		default:
			return 'inactive';
	}
};

const getCustomField = (item: ZohoInventoryItem, label: string): string => {
	const target = canonicalize(label);
	const directValue = item[`cf_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`];
	if (directValue != null && asTrimmedString(directValue)) return asTrimmedString(directValue);

	const field = item.custom_fields?.find((candidate) => canonicalize(candidate.label) === target || canonicalize(candidate.api_name) === target || canonicalize(candidate.api_name) === `cf${target}`);
	return asTrimmedString(field?.value ?? field?.value_formatted);
};

const getStockOnHand = (item: ZohoInventoryItem): number => {
	const direct = asFiniteNumber(item.stock_on_hand) ?? asFiniteNumber(item.actual_available_stock) ?? asFiniteNumber(item.available_stock);
	if (direct != null) return Math.max(0, Math.round(direct));

	const activeLocations = (item.locations ?? []).filter((location) => String(location.status ?? 'active').toLowerCase() === 'active');
	const locationStocks = activeLocations
		.map((location) => asFiniteNumber(location.location_stock_on_hand) ?? asFiniteNumber(location.location_actual_available_stock) ?? asFiniteNumber(location.location_available_stock))
		.filter((value): value is number => value != null);
	if (locationStocks.length === 0) return 0;
	return Math.max(0, Math.round(locationStocks.reduce((sum, value) => sum + value, 0)));
};

const hasStockValue = (item: ZohoInventoryItem) =>
	[item.stock_on_hand, item.actual_available_stock, item.available_stock].some((value) => asFiniteNumber(value) != null) ||
	(item.locations ?? []).some((location) =>
		[location.location_stock_on_hand, location.location_actual_available_stock, location.location_available_stock].some((value) => asFiniteNumber(value) != null),
	);

const normalizeCoaFile = (value: string): string | undefined => {
	if (!value || value.toUpperCase() === 'N/A') return undefined;
	try {
		const url = new URL(value);
		const filename = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '');
		return filename || undefined;
	} catch {
		return value.includes('/') || value.includes('\\') ? undefined : value;
	}
};

const getNativeItemImage = (item: ZohoInventoryItem): string => {
	const itemId = asTrimmedString(item.item_id);
	return itemId && (asTrimmedString(item.image_id) || asTrimmedString(item.image_name))
		? `/api/products/image/${encodeURIComponent(itemId)}`
		: '';
};

const getWebsiteImage = (item: ZohoInventoryItem): string => getCustomField(item, 'Website Image') || getNativeItemImage(item);

const normalizeVariantKeyPart = (value: string) =>
	value
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

const getVariantSortValue = (value: string) => {
	const parsed = Number.parseFloat(value.replace(/,/g, ''));
	return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
};

export function mapZohoItemToProduct(item: ZohoInventoryItem): Product | null {
	const slug = getCustomField(item, 'Website Slug');
	if (!slug) return null;

	const name = asTrimmedString(item.name);
	const description = getCustomField(item, 'Website Description');
	const category = getCustomField(item, 'Website Category');
	const price = asFiniteNumber(item.rate);
	const zohoItemId = asTrimmedString(item.item_id);
	const missingFields = [
		...(!zohoItemId ? ['Item ID'] : []),
		...(!name ? ['Item Name'] : []),
		...(!description ? ['Website Description'] : []),
		...(!category ? ['Website Category'] : []),
		...(price == null ? ['Selling Price'] : []),
	];
	if (missingFields.length > 0) {
		throw new Error(`Zoho item ${zohoItemId || name || slug} is missing required website data: ${missingFields.join(', ')}.`);
	}

	const icons = getCustomField(item, 'Website Icons')
		.split(',')
		.map((icon) => icon.trim())
		.filter(Boolean);
	const subtitle = getCustomField(item, 'Website Subtitle');
	const details = getCustomField(item, 'Website Details');
	const ingredients = getCustomField(item, 'Web Ingredients');
	const strength = getCustomField(item, 'Strength');
	const purity = getCustomField(item, 'Purity');
	const coaFile = normalizeCoaFile(getCustomField(item, 'COA File'));
	const displayOrder = asFiniteNumber(getCustomField(item, 'Website Sort Order'));

	return {
		id: slug,
		slug,
		zohoItemId,
		sku: asTrimmedString(item.sku) || undefined,
		name,
		description,
		price: price!,
		stock: getStockOnHand(item),
		image: getWebsiteImage(item),
		category,
		icons,
		status: normalizeWebsiteStatus(getCustomField(item, 'Website Status')),
		...(displayOrder != null ? { displayOrder } : {}),
		...(subtitle ? { subtitle } : {}),
		...(details ? { details } : {}),
		...(ingredients ? { ingredients } : {}),
		...(strength ? { mg: strength } : {}),
		...(purity ? { purity } : {}),
		...(coaFile ? { coaFile } : {}),
		...(asFiniteNumber(item.purchase_rate) != null ? { cost: asFiniteNumber(item.purchase_rate) ?? undefined } : {}),
	};
}

/**
 * Collapse Zoho variants that share a group_id into one storefront product.
 * Exactly one item in the group carries Website Slug and the shared website
 * metadata; its siblings remain independent Zoho stock items.
 */
export function mapZohoItemsToProducts(items: ZohoInventoryItem[]): Product[] {
	const groupedItems = new Map<string, ZohoInventoryItem[]>();
	for (const item of items) {
		const groupId = asTrimmedString(item.group_id);
		if (!groupId) continue;
		groupedItems.set(groupId, [...(groupedItems.get(groupId) ?? []), item]);
	}

	const consumedItemIds = new Set<string>();
	const products: Product[] = [];
	for (const item of items) {
		const slug = getCustomField(item, 'Website Slug');
		if (!slug) continue;
		const itemId = asTrimmedString(item.item_id);
		if (consumedItemIds.has(itemId)) continue;

		const groupId = asTrimmedString(item.group_id);
		const siblings = groupId ? (groupedItems.get(groupId) ?? []) : [];
		const isOralTabletGroup = asTrimmedString(item.group_name).toLowerCase() === 'bpc/kpv/slu-322 oral tablets' || slug === 'bpc-157-oral-tablets';
		const anchors = siblings.filter((candidate) => Boolean(getCustomField(candidate, 'Website Slug')));
		if (siblings.length > 1 && anchors.length > 1) {
			throw new Error(`Zoho variant group ${groupId} has more than one Website Slug. Keep the slug only on the existing website item.`);
		}

		const product = mapZohoItemToProduct(item);
		if (!product) continue;
		if (siblings.length <= 1) {
			products.push(product);
			consumedItemIds.add(itemId);
			continue;
		}

		const variants = siblings
			.map((variant) => {
				const variantId = asTrimmedString(variant.item_id);
				const variantName = asTrimmedString(variant.name);
				const oralFormulaLabel = isOralTabletGroup ? variantName.replace(/\s+Oral Tablets$/i, '') : '';
				const label = asTrimmedString(variant.attribute_option_name1) || getCustomField(variant, 'Strength') || oralFormulaLabel;
				const price = asFiniteNumber(variant.rate);
				const status = normalizeWebsiteStatus(getCustomField(variant, 'Website Status'));
				const coaFile = normalizeCoaFile(getCustomField(variant, 'COA File'));
				if (!variantId || !label || price == null) {
					throw new Error(`Zoho variant ${variantId || asTrimmedString(variant.name) || groupId} is missing its item ID, Strength option, or Selling Price.`);
				}
				return {
					key: `${slug}-${normalizeVariantKeyPart(label)}`,
					label,
					zohoItemId: variantId,
					sku: asTrimmedString(variant.sku) || undefined,
					price,
					stock: getStockOnHand(variant),
					image: getWebsiteImage(variant) || product.image,
					subtitle: getCustomField(variant, 'Website Subtitle') || product.subtitle,
					...(coaFile ? { coaFile } : {}),
					status,
					...(asFiniteNumber(variant.purchase_rate) != null ? { cost: asFiniteNumber(variant.purchase_rate) ?? undefined } : {}),
				};
			})
			.sort((left, right) => getVariantSortValue(left.label) - getVariantSortValue(right.label));

		const anchorVariant = variants.find((variant) => variant.zohoItemId === product.zohoItemId) ?? variants[0];
		products.push({
			...product,
			name: asTrimmedString(item.group_name) || product.name,
			price: anchorVariant.price,
			stock: variants.reduce((total, variant) => total + variant.stock, 0),
			image: anchorVariant.image || product.image,
			mg: anchorVariant.label,
			variants,
		});
		for (const sibling of siblings) consumedItemIds.add(asTrimmedString(sibling.item_id));
	}

	return products;
}

function getApiBaseUrl() {
	return String(process.env.ZOHO_INVENTORY_API_BASE_URL ?? 'https://www.zohoapis.com/inventory/v1').replace(/\/+$/, '');
}

function getOrganizationId() {
	const organizationId = asTrimmedString(process.env.ZOHO_INVENTORY_ORGANIZATION_ID);
	if (!organizationId) throw new Error('ZOHO_INVENTORY_ORGANIZATION_ID is required because Zoho Inventory is the product source of truth.');
	return organizationId;
}

async function getAccessToken(): Promise<string> {
	const fixedToken = asTrimmedString(process.env.ZOHO_INVENTORY_ACCESS_TOKEN);
	if (fixedToken) return fixedToken;
	if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now()) return cachedAccessToken.value;

	const clientId = asTrimmedString(process.env.ZOHO_INVENTORY_CLIENT_ID);
	const clientSecret = asTrimmedString(process.env.ZOHO_INVENTORY_CLIENT_SECRET);
	const refreshToken = asTrimmedString(process.env.ZOHO_INVENTORY_REFRESH_TOKEN);
	if (!clientId || !clientSecret || !refreshToken) {
		throw new Error('Zoho Inventory OAuth is not configured. Set an access token or the client ID, client secret, and refresh token.');
	}

	const accountsBase = String(process.env.ZOHO_ACCOUNTS_BASE_URL ?? 'https://accounts.zoho.com').replace(/\/+$/, '');
	const body = new URLSearchParams({
		client_id: clientId,
		client_secret: clientSecret,
		refresh_token: refreshToken,
		grant_type: 'refresh_token',
	});
	const response = await fetch(`${accountsBase}/oauth/v2/token`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body,
		cache: 'no-store',
	});
	const payload = (await response.json()) as ZohoTokenResponse;
	if (!response.ok || !payload.access_token) {
		throw new Error(`Zoho OAuth refresh failed: ${payload.error_description || payload.error || response.statusText}`);
	}

	const expiresInSeconds = Math.max(60, Number(payload.expires_in ?? 3600));
	cachedAccessToken = { value: payload.access_token, expiresAt: Date.now() + Math.max(30, expiresInSeconds - 120) * 1000 };
	return cachedAccessToken.value;
}

async function zohoRequest<T extends ZohoApiResponse>(path: string, init?: RequestInit, query?: Record<string, string>): Promise<T> {
	if (zohoBlockedUntil > Date.now()) {
		throw new Error(`Zoho Inventory requests are paused until ${new Date(zohoBlockedUntil).toISOString()} after a rate-limit response.`);
	}
	const url = new URL(`${getApiBaseUrl()}/${path.replace(/^\/+/, '')}`);
	url.searchParams.set('organization_id', getOrganizationId());
	for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
	const token = await getAccessToken();
	const startedAt = Date.now();
	const response = await fetch(url, {
		...init,
		headers: {
			Accept: 'application/json',
			Authorization: `Zoho-oauthtoken ${token}`,
			...(init?.body ? { 'Content-Type': 'application/json' } : {}),
			...(init?.headers ?? {}),
		},
		cache: 'no-store',
	});
	zohoApiCallsSinceStart += 1;
	lastZohoApiCallAt = Date.now();
	const payload = (await response.json()) as T;
	if (!response.ok || (typeof payload.code === 'number' && payload.code !== 0)) {
		const message = payload.message || response.statusText;
		lastZohoApiError = message;
		if (response.status === 429 || payload.code === 44 || payload.code === 45) {
			const isDailyLimit = payload.code === 45 || /daily|maximum call rate limit/i.test(message);
			zohoBlockedUntil = Date.now() + (isDailyLimit ? getRateLimitCooldownMs() : getBurstRateLimitCooldownMs());
		}
		console.warn(
			JSON.stringify({
				label: 'zoho:api_request',
				method: init?.method ?? 'GET',
				path: url.pathname,
				status: response.status,
				durationMs: Date.now() - startedAt,
				callsSinceStart: zohoApiCallsSinceStart,
				blockedUntil: zohoBlockedUntil > Date.now() ? new Date(zohoBlockedUntil).toISOString() : null,
			}),
		);
		throw new Error(`Zoho Inventory request failed (${response.status}): ${message}`);
	}
	lastZohoApiError = null;
	console.info(
		JSON.stringify({
			label: 'zoho:api_request',
			method: init?.method ?? 'GET',
			path: url.pathname,
			status: response.status,
			durationMs: Date.now() - startedAt,
			callsSinceStart: zohoApiCallsSinceStart,
		}),
	);
	return payload;
}

async function fetchZohoItemList(): Promise<ZohoInventoryItem[]> {
	const items: ZohoInventoryItem[] = [];
	for (let page = 1; page <= 100; page += 1) {
		const response = await zohoRequest<ZohoItemsResponse>('items', undefined, { page: String(page), per_page: '200' });
		items.push(...(response.items ?? []));
		if (!response.page_context?.has_more_page) break;
		if (page === 100) throw new Error('Zoho Inventory pagination exceeded 100 pages.');
	}
	return items;
}

async function readZohoItemList(force = false): Promise<ZohoInventoryItem[]> {
	if (!force && cachedItemList && cachedItemList.expiresAt > Date.now()) return cachedItemList.items;
	if (pendingItemListRead) return pendingItemListRead;
	if (!force && zohoBlockedUntil > Date.now() && cachedItemList) return cachedItemList.items;

	pendingItemListRead = (async () => {
		try {
			const items = await fetchZohoItemList();
			const refreshedAt = Date.now();
			cachedItemList = { items, refreshedAt, expiresAt: refreshedAt + getItemListCacheTtlMs() };
			return items;
		} catch (error) {
			if (!force && cachedItemList?.items.length) return cachedItemList.items;
			throw error;
		} finally {
			pendingItemListRead = null;
		}
	})();
	return pendingItemListRead;
}

export async function readZohoItemImage(itemIdRaw: string): Promise<{ bytes: ArrayBuffer; contentType: string }> {
	const itemId = asTrimmedString(itemIdRaw);
	if (!itemId) throw new Error('A Zoho item ID is required.');
	if (zohoBlockedUntil > Date.now()) {
		throw new Error(`Zoho Inventory requests are paused until ${new Date(zohoBlockedUntil).toISOString()} after a rate-limit response.`);
	}
	const url = new URL(`${getApiBaseUrl()}/items/${encodeURIComponent(itemId)}/image`);
	url.searchParams.set('organization_id', getOrganizationId());
	url.searchParams.set('preview', 'false');
	const startedAt = Date.now();
	const response = await fetch(url, {
		headers: {
			Accept: '*/*',
			Authorization: `Zoho-oauthtoken ${await getAccessToken()}`,
		},
		cache: 'no-store',
	});
	zohoApiCallsSinceStart += 1;
	lastZohoApiCallAt = Date.now();
	if (!response.ok) {
		lastZohoApiError = response.statusText;
		if (response.status === 429) zohoBlockedUntil = Date.now() + getBurstRateLimitCooldownMs();
		console.warn(
			JSON.stringify({
				label: 'zoho:api_request',
				method: 'GET',
				path: url.pathname,
				status: response.status,
				durationMs: Date.now() - startedAt,
				callsSinceStart: zohoApiCallsSinceStart,
				blockedUntil: zohoBlockedUntil > Date.now() ? new Date(zohoBlockedUntil).toISOString() : null,
			}),
		);
		throw new Error(`Zoho Inventory image request failed (${response.status}): ${response.statusText}`);
	}
	lastZohoApiError = null;
	console.info(
		JSON.stringify({
			label: 'zoho:api_request',
			method: 'GET',
			path: url.pathname,
			status: response.status,
			durationMs: Date.now() - startedAt,
			callsSinceStart: zohoApiCallsSinceStart,
		}),
	);
	return {
		bytes: await response.arrayBuffer(),
		contentType: response.headers.get('content-type') || 'application/octet-stream',
	};
}

async function refreshZohoProducts(forceItemList = false): Promise<Product[]> {
	const allItems = await readZohoItemList(forceItemList);
	const websiteAnchors = allItems.filter((item) => Boolean(getCustomField(item, 'Website Slug')));
	if (websiteAnchors.length === 0) throw new Error('Zoho Inventory returned no items with a Website Slug.');
	const websiteGroupIds = new Set(websiteAnchors.map((item) => asTrimmedString(item.group_id)).filter(Boolean));
	const websiteItems = allItems.filter((item) => Boolean(getCustomField(item, 'Website Slug')) || websiteGroupIds.has(asTrimmedString(item.group_id)));

	const detailedWebsiteItems: ZohoInventoryItem[] = [];
	const batchSize = 5;
	for (let index = 0; index < websiteItems.length; index += batchSize) {
		const batch = websiteItems.slice(index, index + batchSize);
		const detailedItems = await Promise.all(
			batch.map(async (summary) => {
				const itemId = asTrimmedString(summary.item_id);
				if (!itemId) throw new Error(`Zoho item ${getCustomField(summary, 'Website Slug')} is missing its Item ID.`);
				let detail = cachedItemDetails.get(itemId);
				if (!detail || detail.expiresAt <= Date.now()) {
					const response = await zohoRequest<ZohoItemResponse>(`items/${encodeURIComponent(itemId)}`);
					if (!response.item) throw new Error(`Zoho Inventory returned no details for item ${itemId}.`);
					detail = { item: response.item, expiresAt: Date.now() + getItemDetailCacheTtlMs() };
					cachedItemDetails.set(itemId, detail);
				}
				return {
					...detail.item,
					...summary,
					custom_fields: [...(summary.custom_fields ?? []), ...(detail.item.custom_fields ?? [])],
				};
			}),
		);

		detailedWebsiteItems.push(...detailedItems);
	}
	const products = mapZohoItemsToProducts(detailedWebsiteItems);
	return products.sort((left, right) => {
		const leftOrder = left.displayOrder ?? Number.MAX_SAFE_INTEGER;
		const rightOrder = right.displayOrder ?? Number.MAX_SAFE_INTEGER;
		return leftOrder - rightOrder;
	});
}

/**
 * Read only the website slug and current stock exposed by Zoho's paginated item
 * list. This deliberately avoids the per-item detail requests used by the full
 * storefront catalog, making it safe to run frequently for a spreadsheet view.
 */
export async function readZohoStockSnapshot(force = false): Promise<ZohoStockSnapshotItem[]> {
	const items = await readZohoItemList(force);
	const stockBySlug = new Map<string, ZohoStockSnapshotItem>();
	const itemsByGroup = new Map<string, ZohoInventoryItem[]>();
	for (const item of items) {
		const groupId = asTrimmedString(item.group_id);
		if (groupId) itemsByGroup.set(groupId, [...(itemsByGroup.get(groupId) ?? []), item]);
	}
	for (const item of items) {
		const slug = getCustomField(item, 'Website Slug');
		if (!slug) continue;
		const normalizedSlug = slug.toLowerCase();
		if (stockBySlug.has(normalizedSlug)) throw new Error(`Zoho returned duplicate Website Slug: ${slug}`);
		const groupItems = itemsByGroup.get(asTrimmedString(item.group_id)) ?? [item];
		for (const groupItem of groupItems) {
			if (!hasStockValue(groupItem)) throw new Error(`Zoho item ${asTrimmedString(groupItem.item_id) || slug} did not include stock in the item list.`);
		}
		stockBySlug.set(normalizedSlug, {
			slug: normalizedSlug,
			stock: groupItems.reduce((total, groupItem) => total + getStockOnHand(groupItem), 0),
			zohoItemId: asTrimmedString(item.item_id),
			...(asTrimmedString(item.sku) ? { sku: asTrimmedString(item.sku) } : {}),
			name: asTrimmedString(item.group_name) || asTrimmedString(item.name) || slug,
			status: normalizeWebsiteStatus(getCustomField(item, 'Website Status')),
		});
	}
	if (stockBySlug.size === 0) throw new Error('Zoho Inventory returned no stock items with a Website Slug.');
	return Array.from(stockBySlug.values());
}

/**
 * Read one row per Zoho item for the internal Inventory sheet. Unlike the
 * storefront snapshot, this does not collapse item-group variants into a
 * combined total. Variant siblings without their own Website Slug are included
 * when another item in their group is connected to the website.
 */
export async function readZohoInventoryItemSnapshot(force = false): Promise<ZohoStockSnapshotItem[]> {
	const items = await readZohoItemList(force);
	const websiteGroupIds = new Set(
		items
			.filter((item) => Boolean(getCustomField(item, 'Website Slug')))
			.map((item) => asTrimmedString(item.group_id))
			.filter(Boolean),
	);
	const relevantItems = items.filter((item) => Boolean(getCustomField(item, 'Website Slug')) || websiteGroupIds.has(asTrimmedString(item.group_id)));
	return relevantItems.map((item) => ({
		slug: getCustomField(item, 'Website Slug').trim().toLowerCase(),
		stock: getStockOnHand(item),
		zohoItemId: asTrimmedString(item.item_id),
		...(asTrimmedString(item.sku) ? { sku: asTrimmedString(item.sku) } : {}),
		name: asTrimmedString(item.name) || asTrimmedString(item.group_name) || asTrimmedString(item.item_id),
		status: normalizeWebsiteStatus(getCustomField(item, 'Website Status')),
	}));
}

export async function readZohoProducts(): Promise<Product[]> {
	await loadPersistentCatalog();
	if (cachedProductCatalog && cachedProductCatalog.expiresAt > Date.now()) return cloneProducts(cachedProductCatalog.products);
	if (cachedProductCatalog && zohoBlockedUntil > Date.now()) return cloneProducts(cachedProductCatalog.products);
	if (pendingProductCatalogRead) return cloneProducts(await pendingProductCatalogRead);

	pendingProductCatalogRead = (async () => {
		try {
			const products = await refreshZohoProducts();
			const refreshedAt = Date.now();
			cachedProductCatalog = { products, refreshedAt, expiresAt: refreshedAt + getCatalogCacheTtlMs() };
			await persistCatalog(cachedProductCatalog);
			return products;
		} catch (error) {
			if (cachedProductCatalog?.products.length) {
				console.warn(
					JSON.stringify({
						label: 'zoho:catalog_cache:using_stale',
						refreshedAt: new Date(cachedProductCatalog.refreshedAt).toISOString(),
						message: error instanceof Error ? error.message : String(error),
					}),
				);
				return cachedProductCatalog.products;
			}
			throw error;
		} finally {
			pendingProductCatalogRead = null;
		}
	})();

	return cloneProducts(await pendingProductCatalogRead);
}

/**
 * Fetch a completely fresh product catalog without discarding the last known-good
 * catalog first. Normal storefront requests can continue using the existing
 * catalog while this refresh is in flight.
 */
export async function forceRefreshZohoProducts(): Promise<Product[]> {
	if (pendingForcedProductCatalogRefresh) return cloneProducts(await pendingForcedProductCatalogRefresh);

	pendingForcedProductCatalogRefresh = (async () => {
		// Avoid racing a normal expiry-triggered refresh that could otherwise finish
		// later and overwrite this explicitly requested result.
		if (pendingProductCatalogRead) {
			await pendingProductCatalogRead;
		}
		// Product custom fields can otherwise remain stale for the detail-cache TTL.
		cachedItemDetails.clear();
		const products = await refreshZohoProducts(true);
		const refreshedAt = Date.now();
		const nextCatalog = { products, refreshedAt, expiresAt: refreshedAt + getCatalogCacheTtlMs() };
		await persistCatalog(nextCatalog);
		cachedProductCatalog = nextCatalog;
		persistentCatalogLoaded = true;
		return products;
	})();

	try {
		return cloneProducts(await pendingForcedProductCatalogRefresh);
	} finally {
		pendingForcedProductCatalogRefresh = null;
	}
}

export async function updateZohoWebsiteStatus(productIdRaw: string, status: ZohoWebsiteStatus): Promise<Product> {
	const productId = asTrimmedString(productIdRaw);
	if (!productId) throw new Error('A product ID is required.');
	if (!(['published', 'draft', 'inactive'] as const).includes(status)) throw new Error('Website Status must be published, draft, or inactive.');

	const products = await readZohoProducts();
	const product = products.find((candidate) => candidate.id === productId || candidate.slug === productId || candidate.zohoItemId === productId);
	if (!product?.zohoItemId) throw new Error(`Zoho product not found for website ID: ${productId}`);

	const itemId = product.zohoItemId;
	let detail = cachedItemDetails.get(itemId);
	if (!detail || detail.expiresAt <= Date.now()) {
		const detailResponse = await zohoRequest<ZohoItemResponse>(`items/${encodeURIComponent(itemId)}`);
		if (!detailResponse.item) throw new Error(`Zoho Inventory returned no details for item ${itemId}.`);
		detail = { item: detailResponse.item, expiresAt: Date.now() + getItemDetailCacheTtlMs() };
		cachedItemDetails.set(itemId, detail);
	}

	const target = canonicalize('Website Status');
	const statusField = detail.item.custom_fields?.find(
		(field) => canonicalize(field.label) === target || canonicalize(field.api_name) === target || canonicalize(field.api_name) === `cf${target}`,
	);
	const customFieldId = asTrimmedString(statusField?.customfield_id);
	if (!customFieldId) throw new Error(`Zoho item ${itemId} does not expose a Website Status custom-field ID.`);

	await zohoRequest(`item/${encodeURIComponent(itemId)}/customfields`, {
		method: 'PUT',
		body: JSON.stringify([
			{
				customfield_id: customFieldId,
				label: statusField?.label || 'Website Status',
				value: status,
			},
		]),
	});

	const updatedProduct = { ...product, status };
	if (cachedProductCatalog) {
		cachedProductCatalog = {
			...cachedProductCatalog,
			products: cachedProductCatalog.products.map((candidate) => (candidate.zohoItemId === itemId ? { ...candidate, status } : candidate)),
		};
		await persistCatalog(cachedProductCatalog);
	}

	const cachedDetail = cachedItemDetails.get(itemId);
	if (cachedDetail) {
		cachedItemDetails.set(itemId, {
			...cachedDetail,
			item: {
				...cachedDetail.item,
				custom_fields: cachedDetail.item.custom_fields?.map((field) =>
					asTrimmedString(field.customfield_id) === customFieldId ? { ...field, value: status, value_formatted: status } : field,
				),
			},
		});
	}

	return updatedProduct;
}

export function resetZohoInventoryCacheForTests() {
	cachedAccessToken = null;
	cachedProductCatalog = null;
	pendingProductCatalogRead = null;
	pendingForcedProductCatalogRefresh = null;
	persistentCatalogLoaded = false;
	cachedItemDetails.clear();
	cachedItemList = null;
	pendingItemListRead = null;
	zohoBlockedUntil = 0;
	zohoApiCallsSinceStart = 0;
	lastZohoApiCallAt = null;
	lastZohoApiError = null;
}

export function getZohoApiHealth() {
	return {
		callsSinceStart: zohoApiCallsSinceStart,
		lastCallAt: lastZohoApiCallAt == null ? null : new Date(lastZohoApiCallAt).toISOString(),
		lastError: lastZohoApiError,
		blockedUntil: zohoBlockedUntil > Date.now() ? new Date(zohoBlockedUntil).toISOString() : null,
		itemListRefreshedAt: cachedItemList ? new Date(cachedItemList.refreshedAt).toISOString() : null,
		catalogRefreshedAt: cachedProductCatalog ? new Date(cachedProductCatalog.refreshedAt).toISOString() : null,
	};
}

export function isZohoInventoryWriteEnabled() {
	return String(process.env.ZOHO_INVENTORY_WRITE_ENABLED ?? '').trim().toLowerCase() === 'true';
}

export async function decrementZohoStock(orderNumber: string, items: StockDeductionItem[]): Promise<void> {
	if (!isZohoInventoryWriteEnabled()) {
		if (process.env.NODE_ENV === 'production') throw new Error('Zoho Inventory stock writes are disabled.');
		console.info(JSON.stringify({ label: 'fulfillment:zoho:dry_run', orderNumber, items }));
		return;
	}

	const products = await readZohoProducts();
	const adjustmentAccountId = asTrimmedString(process.env.ZOHO_INVENTORY_ADJUSTMENT_ACCOUNT_ID);
	if (!adjustmentAccountId) throw new Error('ZOHO_INVENTORY_ADJUSTMENT_ACCOUNT_ID is required when Zoho stock writes are enabled.');
	const locationId = asTrimmedString(process.env.ZOHO_INVENTORY_LOCATION_ID);

	const lineItems = items.map((item) => {
		const requestedId = asTrimmedString(item.id);
		const product = products.find((candidate) => candidate.id === requestedId || candidate.slug === requestedId || candidate.variants?.some((variant) => variant.key === requestedId));
		const variant = product?.variants?.find((candidate) => candidate.key === requestedId);
		const quantity = Number(item.quantity);
		const zohoItemId = variant?.zohoItemId ?? product?.zohoItemId;
		const availableStock = variant?.stock ?? product?.stock ?? 0;
		if (!product || !zohoItemId) throw new Error(`Zoho product not found for website item: ${item.id}`);
		if (variant && (variant.status ?? 'published') !== 'published') throw new Error(`Zoho variant is not published: ${product.name} ${variant.label}.`);
		if (!Number.isInteger(quantity) || quantity <= 0) throw new Error(`Invalid quantity for ${item.id}: ${item.quantity}`);
		if (quantity > availableStock) throw new Error(`Insufficient Zoho stock for ${product.name}${variant ? ` ${variant.label}` : ''}. Available: ${availableStock}, requested: ${quantity}.`);
		return {
			item_id: zohoItemId,
			name: variant ? `${product.name} - ${variant.label}` : product.name,
			quantity_adjusted: -quantity,
			adjustment_account_id: adjustmentAccountId,
			...(locationId ? { location_id: locationId } : {}),
		};
	});

	const date = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ || 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
	await zohoRequest('inventoryadjustments', {
		method: 'POST',
		body: JSON.stringify({
			date,
			reason: 'Website order',
			description: `Automatic stock deduction for website order ${orderNumber}`,
			reference_number: `WEB-${orderNumber}`,
			adjustment_type: 'quantity',
			...(locationId ? { location_id: locationId } : {}),
			line_items: lineItems,
		}),
	});

	if (cachedProductCatalog) {
		const quantities = new Map(items.map((item) => [asTrimmedString(item.id), Number(item.quantity)]));
		cachedProductCatalog = {
			...cachedProductCatalog,
			products: cachedProductCatalog.products.map((product) => {
				const productQuantity = quantities.get(product.slug) ?? quantities.get(product.id) ?? 0;
				const variants = product.variants?.map((variant) => {
					const quantity = quantities.get(variant.key) ?? 0;
					return quantity ? { ...variant, stock: Math.max(0, variant.stock - quantity) } : variant;
				});
				const variantQuantity = variants ? product.variants!.reduce((total, variant) => total + (quantities.get(variant.key) ?? 0), 0) : 0;
				return productQuantity || variantQuantity
					? { ...product, stock: Math.max(0, product.stock - productQuantity - variantQuantity), ...(variants ? { variants } : {}) }
					: product;
			}),
		};
		await persistCatalog(cachedProductCatalog);
	}
}
