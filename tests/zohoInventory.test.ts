import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
	forceRefreshZohoProducts,
	getZohoApiHealth,
	mapZohoItemToProduct,
	mapZohoItemsToProducts,
	readZohoInventoryItemSnapshot,
	readZohoProducts,
	readZohoStockSnapshot,
	resetZohoInventoryCacheForTests,
	updateZohoWebsiteStatus,
	type ZohoInventoryItem,
} from '../lib/zohoInventory';

const customFields = (overrides: Record<string, string> = {}) =>
	Object.entries({
		'Website Slug': 'bacteriostatic-water',
		'Website Status': 'published',
		'Website Subtitle': 'Laboratory reconstitution water',
		'Website Description': 'Short description',
		'Website Details': 'Long details',
		'Website Category': 'Accessory',
		'Website Image': '/bottles/v16.webp',
		'Website Icons': 'Hydration, Immune',
		'Website Sort Order': '27',
		Strength: '10 mL',
		Purity: 'N/A',
		'COA File': 'https://example.com/coa/bacteriostatic-water.pdf',
		...overrides,
	}).map(([label, value], index) => ({ customfield_id: `field-${index + 1}`, label, value }));

test('maps a Zoho Inventory item to the website product contract', () => {
	const item: ZohoInventoryItem = {
		item_id: '126485000000023127',
		name: 'Bacteriostatic Water',
		sku: 'BW10',
		rate: '10.99',
		purchase_rate: '4.50',
		stock_on_hand: '44',
		custom_fields: customFields({ 'Web Ingredients': 'Water\nGlycerin' }),
	};

	const product = mapZohoItemToProduct(item);
	assert.ok(product);
	assert.deepEqual(product, {
		id: 'bacteriostatic-water',
		slug: 'bacteriostatic-water',
		zohoItemId: '126485000000023127',
		sku: 'BW10',
		name: 'Bacteriostatic Water',
		subtitle: 'Laboratory reconstitution water',
		description: 'Short description',
		details: 'Long details',
		ingredients: 'Water\nGlycerin',
		icons: ['Hydration', 'Immune'],
		price: 10.99,
		stock: 44,
		image: '/bottles/v16.webp',
		category: 'Accessory',
		mg: '10 mL',
		purity: 'N/A',
		coaFile: 'bacteriostatic-water.pdf',
		status: 'published',
		displayOrder: 27,
		cost: 4.5,
	});
});

test('groups Zoho variants under the single item carrying the website slug', () => {
	const products = mapZohoItemsToProducts([
		{
			item_id: 'reta-20-id',
			group_id: 'reta-group',
			group_name: 'Retatrutide',
			name: 'Retatrutide - 20mg',
			sku: 'Ret-20',
			rate: 150,
			purchase_rate: 12.23,
			stock_on_hand: 9,
			attribute_option_name1: '20mg',
			image_id: 'image-20',
			custom_fields: customFields({ 'Website Slug': 'retatrutide', Strength: '20mg', 'Website Image': '', 'Website Subtitle': 'BPC157 10 mg TB 500 10 mg', 'COA File': 'https://puretide.ca/coa/reta-20.pdf' }),
		},
		{
			item_id: 'reta-10-id',
			group_id: 'reta-group',
			group_name: 'Retatrutide',
			name: 'Retatrutide - 10mg',
			sku: 'Ret-10',
			rate: 90,
			purchase_rate: 8,
			stock_on_hand: 4,
			attribute_option_name1: '10mg',
			image_id: 'image-10',
			custom_fields: customFields({ 'Website Slug': '', Strength: '10mg', 'Website Image': '', 'Website Subtitle': 'BPC157 5 mg TB 500 5 mg', 'COA File': 'https://puretide.ca/coa/reta-10.pdf' }),
		},
	]);

	assert.equal(products.length, 1);
	assert.equal(products[0].slug, 'retatrutide');
	assert.equal(products[0].name, 'Retatrutide');
	assert.equal(products[0].stock, 13);
	assert.equal(products[0].coaFile, 'reta-20.pdf');
	assert.deepEqual(products[0].variants, [
		{
			key: 'retatrutide-10mg',
			label: '10mg',
			zohoItemId: 'reta-10-id',
			sku: 'Ret-10',
			price: 90,
			stock: 4,
			image: '/api/products/image/reta-10-id',
			subtitle: 'BPC157 5 mg TB 500 5 mg',
			coaFile: 'reta-10.pdf',
			cost: 8,
			status: 'published',
		},
		{
			key: 'retatrutide-20mg',
			label: '20mg',
			zohoItemId: 'reta-20-id',
			sku: 'Ret-20',
			price: 150,
			stock: 9,
			image: '/api/products/image/reta-20-id',
			subtitle: 'BPC157 10 mg TB 500 10 mg',
			coaFile: 'reta-20.pdf',
			cost: 12.23,
			status: 'published',
		},
	]);
});

test('keeps each grouped variant website status independent', () => {
	const product = mapZohoItemsToProducts([
		{
			item_id: 'reta-20-id', group_id: 'reta-group', group_name: 'Retatrutide', name: 'Retatrutide', rate: 150, stock_on_hand: 9,
			attribute_option_name1: '20mg', custom_fields: customFields({ 'Website Slug': 'retatrutide', 'Website Status': 'published' }),
		},
		{
			item_id: 'reta-10-id', group_id: 'reta-group', group_name: 'Retatrutide', name: 'Retatrutide - 10mg', rate: 90, stock_on_hand: 20,
			attribute_option_name1: '10mg', custom_fields: customFields({ 'Website Slug': '', 'Website Status': 'inactive' }),
		},
	])[0];

	assert.equal(product.variants?.find((variant) => variant.label === '10mg')?.status, 'inactive');
	assert.equal(product.variants?.find((variant) => variant.label === '20mg')?.status, 'published');
});

test('ignores Zoho-only items without a website slug', () => {
	const item: ZohoInventoryItem = {
		item_id: 'internal-1',
		name: 'Internal supply',
		rate: 1,
		custom_fields: customFields({ 'Website Slug': '' }),
	};

	assert.equal(mapZohoItemToProduct(item), null);
});

test('defaults an empty website status to inactive', () => {
	const item: ZohoInventoryItem = {
		item_id: 'draft-1',
		name: 'Draft product',
		rate: 20,
		stock_on_hand: 3,
		custom_fields: customFields({ 'Website Slug': 'draft-product', 'Website Status': '' }),
	};

	assert.equal(mapZohoItemToProduct(item)?.status, 'inactive');
});

test('sums active location stock when item-level stock is absent', () => {
	const item: ZohoInventoryItem = {
		item_id: 'location-1',
		name: 'Location product',
		rate: 20,
		locations: [
			{ status: 'active', location_stock_on_hand: 10 },
			{ status: 'active', location_stock_on_hand: 7 },
			{ status: 'inactive', location_stock_on_hand: 99 },
		],
		custom_fields: customFields({ 'Website Slug': 'location-product' }),
	};

	assert.equal(mapZohoItemToProduct(item)?.stock, 17);
});

test('reads a lightweight paginated Zoho stock snapshot without item detail requests', async () => {
	const originalFetch = globalThis.fetch;
	const originalEnvironment = {
		accessToken: process.env.ZOHO_INVENTORY_ACCESS_TOKEN,
		organizationId: process.env.ZOHO_INVENTORY_ORGANIZATION_ID,
		apiBaseUrl: process.env.ZOHO_INVENTORY_API_BASE_URL,
	};
	const requestedPaths: string[] = [];

	try {
		process.env.ZOHO_INVENTORY_ACCESS_TOKEN = 'test-access-token';
		process.env.ZOHO_INVENTORY_ORGANIZATION_ID = 'test-organization';
		process.env.ZOHO_INVENTORY_API_BASE_URL = 'https://inventory.example.test/v1';
		resetZohoInventoryCacheForTests();

		globalThis.fetch = (async (input) => {
			const url = new URL(String(input));
			requestedPaths.push(`${url.pathname}?${url.searchParams.toString()}`);
			const page = url.searchParams.get('page');
			return Response.json({
				code: 0,
				items:
					page === '1'
						? [{ item_id: 'item-1', stock_on_hand: '12', custom_fields: customFields({ 'Website Slug': 'Product-One' }) }]
						: [{ item_id: 'item-2', stock_on_hand: 7, custom_fields: customFields({ 'Website Slug': 'product-two' }) }],
				page_context: { has_more_page: page === '1' },
			});
		}) as typeof fetch;

		const expected = [
			{ slug: 'product-one', stock: 12, zohoItemId: 'item-1', name: 'Product-One', status: 'published' },
			{ slug: 'product-two', stock: 7, zohoItemId: 'item-2', name: 'product-two', status: 'published' },
		];
		assert.deepEqual(await readZohoStockSnapshot(), expected);
		assert.deepEqual(await readZohoStockSnapshot(), expected);
		assert.equal(requestedPaths.length, 2);
		assert.ok(requestedPaths.every((path) => path.startsWith('/v1/items?')));
	} finally {
		globalThis.fetch = originalFetch;
		const restore = (key: string, value: string | undefined) => {
			if (value == null) delete process.env[key];
			else process.env[key] = value;
		};
		restore('ZOHO_INVENTORY_ACCESS_TOKEN', originalEnvironment.accessToken);
		restore('ZOHO_INVENTORY_ORGANIZATION_ID', originalEnvironment.organizationId);
		restore('ZOHO_INVENTORY_API_BASE_URL', originalEnvironment.apiBaseUrl);
		resetZohoInventoryCacheForTests();
	}
});

test('keeps grouped Zoho variants as separate Inventory-sheet rows', async () => {
	const originalFetch = globalThis.fetch;
	const originalEnvironment = {
		accessToken: process.env.ZOHO_INVENTORY_ACCESS_TOKEN,
		organizationId: process.env.ZOHO_INVENTORY_ORGANIZATION_ID,
		apiBaseUrl: process.env.ZOHO_INVENTORY_API_BASE_URL,
	};
	try {
		process.env.ZOHO_INVENTORY_ACCESS_TOKEN = 'test-access-token';
		process.env.ZOHO_INVENTORY_ORGANIZATION_ID = 'test-organization';
		process.env.ZOHO_INVENTORY_API_BASE_URL = 'https://inventory.example.test/v1';
		resetZohoInventoryCacheForTests();
		globalThis.fetch = (async () => Response.json({
			code: 0,
			items: [
				{ item_id: 'reta-20', group_id: 'reta-group', name: 'Retatrutide 20 mg', sku: 'RET20', stock_on_hand: 55, custom_fields: customFields({ 'Website Slug': 'retatrutide' }) },
				{ item_id: 'reta-10', group_id: 'reta-group', name: 'Retatrutide 10 mg', sku: 'RET10', stock_on_hand: 20, custom_fields: customFields({ 'Website Slug': '' }) },
				{ item_id: 'internal', name: 'Internal supply', stock_on_hand: 99, custom_fields: customFields({ 'Website Slug': '' }) },
			],
			page_context: { has_more_page: false },
		})) as typeof fetch;

		assert.deepEqual(await readZohoInventoryItemSnapshot(), [
			{ slug: 'retatrutide', stock: 55, zohoItemId: 'reta-20', sku: 'RET20', name: 'Retatrutide 20 mg', status: 'published' },
			{ slug: '', stock: 20, zohoItemId: 'reta-10', sku: 'RET10', name: 'Retatrutide 10 mg', status: 'published' },
		]);
	} finally {
		globalThis.fetch = originalFetch;
		const restore = (key: string, value: string | undefined) => {
			if (value == null) delete process.env[key];
			else process.env[key] = value;
		};
		restore('ZOHO_INVENTORY_ACCESS_TOKEN', originalEnvironment.accessToken);
		restore('ZOHO_INVENTORY_ORGANIZATION_ID', originalEnvironment.organizationId);
		restore('ZOHO_INVENTORY_API_BASE_URL', originalEnvironment.apiBaseUrl);
		resetZohoInventoryCacheForTests();
	}
});

test('updates only the Zoho Website Status custom field', async () => {
	const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'puretide-zoho-status-'));
	const originalFetch = globalThis.fetch;
	const originalEnvironment = {
		accessToken: process.env.ZOHO_INVENTORY_ACCESS_TOKEN,
		organizationId: process.env.ZOHO_INVENTORY_ORGANIZATION_ID,
		apiBaseUrl: process.env.ZOHO_INVENTORY_API_BASE_URL,
		cachePath: process.env.ZOHO_INVENTORY_CACHE_PATH,
	};
	let updateRequest: { method?: string; body?: string } | null = null;

	try {
		process.env.ZOHO_INVENTORY_ACCESS_TOKEN = 'test-access-token';
		process.env.ZOHO_INVENTORY_ORGANIZATION_ID = 'test-organization';
		process.env.ZOHO_INVENTORY_API_BASE_URL = 'https://inventory.example.test/v1';
		process.env.ZOHO_INVENTORY_CACHE_PATH = path.join(temporaryDirectory, 'zoho-products-cache.json');
		resetZohoInventoryCacheForTests();

		globalThis.fetch = (async (input, init) => {
			const url = new URL(String(input));
			if (url.pathname.endsWith('/items')) {
				return Response.json({
					code: 0,
					items: [{ item_id: 'item-1', name: 'Bacteriostatic Water', rate: 10.99, stock_on_hand: 44, custom_fields: customFields() }],
					page_context: { has_more_page: false },
				});
			}
			if (url.pathname.endsWith('/items/item-1')) {
				return Response.json({
					code: 0,
					item: { item_id: 'item-1', name: 'Bacteriostatic Water', rate: 10.99, stock_on_hand: 44, custom_fields: customFields() },
				});
			}
			if (url.pathname.endsWith('/item/item-1/customfields')) {
				updateRequest = { method: init?.method, body: String(init?.body ?? '') };
				return Response.json({ code: 0, message: 'Custom Fields Updated Successfully' });
			}
			return Response.json({ code: 404, message: 'Not found' }, { status: 404 });
		}) as typeof fetch;

		const updated = await updateZohoWebsiteStatus('bacteriostatic-water', 'draft');
		assert.equal(updated.status, 'draft');
		assert.deepEqual(updateRequest, {
			method: 'PUT',
			body: JSON.stringify([{ customfield_id: 'field-2', label: 'Website Status', value: 'draft' }]),
		});
		assert.equal((await readZohoProducts())[0]?.status, 'draft');
	} finally {
		globalThis.fetch = originalFetch;
		const restore = (key: string, value: string | undefined) => {
			if (value == null) delete process.env[key];
			else process.env[key] = value;
		};
		restore('ZOHO_INVENTORY_ACCESS_TOKEN', originalEnvironment.accessToken);
		restore('ZOHO_INVENTORY_ORGANIZATION_ID', originalEnvironment.organizationId);
		restore('ZOHO_INVENTORY_API_BASE_URL', originalEnvironment.apiBaseUrl);
		restore('ZOHO_INVENTORY_CACHE_PATH', originalEnvironment.cachePath);
		resetZohoInventoryCacheForTests();
		await rm(temporaryDirectory, { recursive: true, force: true });
	}
});

test('coalesces concurrent catalog reads and serves subsequent reads from cache', async () => {
	const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'puretide-zoho-cache-'));
	const originalFetch = globalThis.fetch;
	const originalEnvironment = {
		accessToken: process.env.ZOHO_INVENTORY_ACCESS_TOKEN,
		organizationId: process.env.ZOHO_INVENTORY_ORGANIZATION_ID,
		apiBaseUrl: process.env.ZOHO_INVENTORY_API_BASE_URL,
		cachePath: process.env.ZOHO_INVENTORY_CACHE_PATH,
		ordersDbPath: process.env.ORDERS_DB_PATH,
		catalogCacheTtl: process.env.ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS,
	};
	let requestCount = 0;
	let rateLimited = false;

	try {
		process.env.ZOHO_INVENTORY_ACCESS_TOKEN = 'test-access-token';
		process.env.ZOHO_INVENTORY_ORGANIZATION_ID = 'test-organization';
		process.env.ZOHO_INVENTORY_API_BASE_URL = 'https://inventory.example.test/v1';
		delete process.env.ZOHO_INVENTORY_CACHE_PATH;
		process.env.ORDERS_DB_PATH = path.join(temporaryDirectory, 'data', 'orders.sqlite');
		process.env.ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS = '60000';
		resetZohoInventoryCacheForTests();

		globalThis.fetch = (async (input) => {
			requestCount += 1;
			if (rateLimited) return Response.json({ code: 45, message: 'Daily API limit exceeded' }, { status: 429 });
			const url = new URL(String(input));
			if (url.pathname.endsWith('/items')) {
				return Response.json({
					code: 0,
					items: [
						{
							item_id: 'item-1',
							name: 'Bacteriostatic Water',
							rate: 10.99,
							stock_on_hand: 44,
							custom_fields: customFields(),
						},
					],
					page_context: { has_more_page: false },
				});
			}
			if (url.pathname.endsWith('/items/item-1')) {
				return Response.json({
					code: 0,
					item: {
						item_id: 'item-1',
						name: 'Bacteriostatic Water',
						rate: 10.99,
						stock_on_hand: 44,
						custom_fields: customFields(),
					},
				});
			}
			return Response.json({ code: 404, message: 'Not found' }, { status: 404 });
		}) as typeof fetch;

		const [first, second] = await Promise.all([readZohoProducts(), readZohoProducts()]);
		const third = await readZohoProducts();

		assert.equal(requestCount, 2);
		assert.equal(first[0]?.stock, 44);
		assert.deepEqual(second, first);
		assert.deepEqual(third, first);
		assert.equal(
			JSON.parse(await readFile(path.join(temporaryDirectory, 'data', 'zoho-products-cache.json'), 'utf8')).products.length,
			1,
		);

		process.env.ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS = '1';
		await new Promise((resolve) => setTimeout(resolve, 5));
		rateLimited = true;
		resetZohoInventoryCacheForTests();
		const stale = await readZohoProducts();
		assert.equal(requestCount, 3);
		assert.deepEqual(JSON.parse(JSON.stringify(stale)), JSON.parse(JSON.stringify(first)));
		const staleDuringCooldown = await readZohoProducts();
		assert.equal(requestCount, 3);
		assert.deepEqual(JSON.parse(JSON.stringify(staleDuringCooldown)), JSON.parse(JSON.stringify(first)));
		assert.ok(getZohoApiHealth().blockedUntil);
	} finally {
		globalThis.fetch = originalFetch;
		const restore = (key: string, value: string | undefined) => {
			if (value == null) delete process.env[key];
			else process.env[key] = value;
		};
		restore('ZOHO_INVENTORY_ACCESS_TOKEN', originalEnvironment.accessToken);
		restore('ZOHO_INVENTORY_ORGANIZATION_ID', originalEnvironment.organizationId);
		restore('ZOHO_INVENTORY_API_BASE_URL', originalEnvironment.apiBaseUrl);
		restore('ZOHO_INVENTORY_CACHE_PATH', originalEnvironment.cachePath);
		restore('ORDERS_DB_PATH', originalEnvironment.ordersDbPath);
		restore('ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS', originalEnvironment.catalogCacheTtl);
		resetZohoInventoryCacheForTests();
		await rm(temporaryDirectory, { recursive: true, force: true });
	}
});

test('forced refresh bypasses catalog and item-detail caches while preserving the last good catalog on failure', async () => {
	const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'puretide-zoho-forced-refresh-'));
	const originalFetch = globalThis.fetch;
	const originalEnvironment = {
		accessToken: process.env.ZOHO_INVENTORY_ACCESS_TOKEN,
		organizationId: process.env.ZOHO_INVENTORY_ORGANIZATION_ID,
		apiBaseUrl: process.env.ZOHO_INVENTORY_API_BASE_URL,
		cachePath: process.env.ZOHO_INVENTORY_CACHE_PATH,
	};
	let version = 1;
	let shouldFail = false;
	let requestCount = 0;

	try {
		process.env.ZOHO_INVENTORY_ACCESS_TOKEN = 'test-access-token';
		process.env.ZOHO_INVENTORY_ORGANIZATION_ID = 'test-organization';
		process.env.ZOHO_INVENTORY_API_BASE_URL = 'https://inventory.example.test/v1';
		process.env.ZOHO_INVENTORY_CACHE_PATH = path.join(temporaryDirectory, 'zoho-products-cache.json');
		resetZohoInventoryCacheForTests();

		globalThis.fetch = (async (input) => {
			requestCount += 1;
			if (shouldFail) return Response.json({ code: 45, message: 'Daily API limit exceeded' }, { status: 429 });
			const url = new URL(String(input));
			const fields = customFields({ 'Website Description': `Description ${version}` });
			if (url.pathname.endsWith('/items')) {
				return Response.json({
					code: 0,
					items: [{ item_id: 'item-1', name: 'Bacteriostatic Water', rate: 10.99, stock_on_hand: 40 + version, custom_fields: fields }],
					page_context: { has_more_page: false },
				});
			}
			if (url.pathname.endsWith('/items/item-1')) {
				return Response.json({
					code: 0,
					item: { item_id: 'item-1', name: 'Bacteriostatic Water', rate: 10.99, stock_on_hand: 40 + version, custom_fields: fields },
				});
			}
			return Response.json({ code: 404, message: 'Not found' }, { status: 404 });
		}) as typeof fetch;

		const initial = await readZohoProducts();
		assert.equal(initial[0]?.stock, 41);
		assert.equal(initial[0]?.description, 'Description 1');
		assert.equal(requestCount, 2);

		version = 2;
		const cached = await readZohoProducts();
		assert.equal(cached[0]?.stock, 41);
		assert.equal(requestCount, 2);

		const refreshed = await forceRefreshZohoProducts();
		assert.equal(refreshed[0]?.stock, 42);
		assert.equal(refreshed[0]?.description, 'Description 2');
		assert.equal(requestCount, 4);

		shouldFail = true;
		await assert.rejects(forceRefreshZohoProducts(), /Daily API limit exceeded/);
		const afterFailure = await readZohoProducts();
		assert.equal(afterFailure[0]?.stock, 42);
		assert.equal(afterFailure[0]?.description, 'Description 2');
	} finally {
		globalThis.fetch = originalFetch;
		const restore = (key: string, value: string | undefined) => {
			if (value == null) delete process.env[key];
			else process.env[key] = value;
		};
		restore('ZOHO_INVENTORY_ACCESS_TOKEN', originalEnvironment.accessToken);
		restore('ZOHO_INVENTORY_ORGANIZATION_ID', originalEnvironment.organizationId);
		restore('ZOHO_INVENTORY_API_BASE_URL', originalEnvironment.apiBaseUrl);
		restore('ZOHO_INVENTORY_CACHE_PATH', originalEnvironment.cachePath);
		resetZohoInventoryCacheForTests();
		await rm(temporaryDirectory, { recursive: true, force: true });
	}
});
