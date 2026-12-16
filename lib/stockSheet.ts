import { google } from 'googleapis';
import type { Product, PromoCode, PromotionCampaign, PromotionTier } from '@/types/product';
import { products as baseProducts } from '@/lib/products';
import type { ZohoStockSnapshotItem } from '@/lib/zohoInventory';

export type FriendsFamilySheetEntry = {
	email: string;
	isActive: boolean;
	note?: string;
};

const SHEET_ID = process.env.GOOGLE_SHEET_ID;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME;
const CLIENT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const PRIVATE_KEY = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n');

const HEADERS = ['slug', 'name', 'subtitle', 'description', 'details', 'price', 'total stock', 'jay stock', 'marcus stock', 'category', 'mg', 'purity', 'image', 'icons', 'status', 'coa file'] as const;
type HeaderKey = (typeof HEADERS)[number];
const REQUIRED_HEADERS: Array<HeaderKey> = ['slug', 'name', 'description', 'details', 'price', 'category'];

const getErrorCode = (error: unknown) => (error && typeof error === 'object' && 'code' in error ? String((error as { code?: string }).code ?? '') : '');
const getErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

const getGaxiosStatus = (error: unknown): number | null => {
	if (!error || typeof error !== 'object') return null;
	const maybeResponse = (error as { response?: unknown }).response;
	if (!maybeResponse || typeof maybeResponse !== 'object') return null;
	const status = (maybeResponse as { status?: unknown }).status;
	return typeof status === 'number' ? status : null;
};

const isPermissionDeniedError = (error: unknown) => {
	const status = getGaxiosStatus(error);
	if (status === 403) return true;
	const code = getErrorCode(error).toUpperCase();
	if (code === '403') return true;
	const message = getErrorMessage(error).toLowerCase();
	return message.includes('permission') || message.includes('permission_denied') || message.includes('does not have permission');
};

const isExpectedSheetsFallbackError = (error: unknown) => {
	const message = getErrorMessage(error).toLowerCase();
	const code = getErrorCode(error).toUpperCase();
	return message.includes('google sheets credentials are not configured') || message.includes('getaddrinfo enotfound') || code === 'ENOTFOUND' || code === 'ETIMEDOUT' || code === 'ECONNRESET';
};

const reportSheetsError = (label: string, error: unknown) => {
	if (process.env.NODE_ENV === 'production' && isExpectedSheetsFallbackError(error)) {
		return;
	}
	if (isExpectedSheetsFallbackError(error)) {
		console.warn(`${label}: ${getErrorMessage(error)}`);
		return;
	}
	if (isPermissionDeniedError(error)) {
		const sheetId = process.env.GOOGLE_SHEET_ID ?? '(missing GOOGLE_SHEET_ID)';
		const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? '(missing GOOGLE_SERVICE_ACCOUNT_EMAIL)';
		console.error(`${label}: Google Sheets permission denied (403). Share the spreadsheet (${sheetId}) with the service account (${clientEmail}) or update credentials.`, error);
		return;
	}
	console.error(`${label}:`, error);
};

const canonicalizeHeader = (value: string) =>
	value
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const columnName = (zeroBasedIndex: number) => {
	let value = zeroBasedIndex + 1;
	let result = '';
	while (value > 0) {
		value -= 1;
		result = String.fromCharCode(65 + (value % 26)) + result;
		value = Math.floor(value / 26);
	}
	return result;
};

const normalizeSheetEmail = (value: unknown) =>
	String(value ?? '')
		.trim()
		.toLowerCase();

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const parseSheetBoolean = (value: unknown): boolean => {
	const normalized = String(value ?? '')
		.trim()
		.toLowerCase();
	return normalized === 'true' || normalized === 'yes' || normalized === '1';
};

const getMappedCell = (row: unknown[], indexMap: Record<string, number>, headerAliases: string[]): string => {
	for (const header of headerAliases) {
		const index = indexMap[canonicalizeHeader(header)];
		if (index != null) return String(row[index] ?? '').trim();
	}
	return '';
};

const buildPromotionId = (value: string) =>
	value
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '') || 'promotion';

const getSheetsClient = () => {
	if (!SHEET_ID || !CLIENT_EMAIL || !PRIVATE_KEY) {
		throw new Error('Google Sheets credentials are not configured');
	}
	const auth = new google.auth.JWT({
		email: CLIENT_EMAIL,
		key: PRIVATE_KEY,
		scopes: ['https://www.googleapis.com/auth/spreadsheets'],
	});
	return google.sheets({ version: 'v4', auth });
};

const getSheetTitle = async (sheets: ReturnType<typeof getSheetsClient>) => {
	if (SHEET_NAME) {
		return SHEET_NAME;
	}
	const response = await sheets.spreadsheets.get({
		spreadsheetId: SHEET_ID,
	});
	const firstSheet = response.data.sheets?.[0]?.properties?.title;
	if (!firstSheet) {
		throw new Error('No sheet found in spreadsheet');
	}
	return firstSheet;
};

const normalizeRow = (row: string[], headerRow: string[]): Record<HeaderKey, string> => {
	const result = {} as Record<HeaderKey, string>;
	const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
		acc[canonicalizeHeader(header)] = index;
		return acc;
	}, {});

	HEADERS.forEach((header) => {
		const index = indexMap[canonicalizeHeader(header)];
		result[header] = index != null ? (row[index] ?? '') : '';
	});
	return result;
};

const normalizeNumericCell = (value: string) => {
	const trimmed = String(value ?? '').trim();
	// Google Sheets may represent text-forced numbers with a leading apostrophe, e.g. "'10"
	// Also strip commas and whitespace so values like "1,234" or " 25 " parse.
	return trimmed.replace(/^'+/, '').replace(/,/g, '').replace(/\s+/g, '').trim();
};

const toSafeStockInteger = (value: number, label: string) => {
	if (!Number.isFinite(value)) {
		console.error('[stockSheet] Invalid stock number:', { label, value });
		throw new Error(`Invalid ${label}: ${String(value)}`);
	}
	const rounded = Math.round(value);
	if (Math.abs(value - rounded) > 1e-9) {
		console.warn('[stockSheet] Stock was not an integer, rounding:', { label, value, rounded });
	}
	return rounded;
};

const parseNumber = (value: string, fallback = 0) => {
	const normalized = normalizeNumericCell(value);
	if (!normalized) return fallback;
	const numeric = Number(normalized);
	return Number.isFinite(numeric) ? numeric : fallback;
};

const parseRequiredNumber = (value: string, label: string) => {
	const normalized = normalizeNumericCell(value);
	if (!normalized) {
		console.error('[stockSheet] Missing required numeric value:', { label, value });
		throw new Error(`Invalid ${label}: empty value.`);
	}
	const numeric = Number(normalized);
	if (!Number.isFinite(numeric)) {
		console.error('[stockSheet] Failed to parse numeric value:', { label, value, normalized });
		throw new Error(`Invalid ${label}: "${value}".`);
	}
	return numeric;
};

const normalizeStatus = (value?: string): NonNullable<Product['status']> => {
	switch ((value ?? '').toLowerCase()) {
		case 'active':
		case 'published':
			return 'published';
		case 'hidden':
		case 'draft':
		case 'draft list':
			return 'draft';
		case 'inactive':
			return 'inactive';
		case 'stock out':
		case 'stock-out':
			return 'stock-out';
		default:
			return 'published';
	}
};

export const readSheetProducts = async (): Promise<Product[]> => {
	try {
		const sheets = getSheetsClient();
		const title = await getSheetTitle(sheets);
		const range = `${title}!A1:Z`;

		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range,
		});

		const rows = response.data.values ?? [];
		if (rows.length === 0) {
			throw new Error('No product rows returned from Google Sheets.');
		}

		const [headerRow, ...dataRows] = rows as string[][];
		const canonicalHeaders = new Set((headerRow ?? []).map((header) => canonicalizeHeader(header)));
		const missingHeaders = REQUIRED_HEADERS.filter((header) => !canonicalHeaders.has(canonicalizeHeader(header)));
		const hasTotalStock = canonicalHeaders.has(canonicalizeHeader('total stock'));
		const hasSplitStock = canonicalHeaders.has(canonicalizeHeader('jay stock')) && canonicalHeaders.has(canonicalizeHeader('marcus stock'));
		if (!hasTotalStock && !hasSplitStock) {
			missingHeaders.push('total stock');
		}
		if (missingHeaders.length > 0) {
			const received = (headerRow ?? []).map((h) => String(h ?? '')).filter(Boolean);
			const suffix = process.env.NODE_ENV === 'production' ? '' : ` Received headers: ${received.slice(0, 30).join(' | ')}${received.length > 30 ? ' | ...' : ''}`;
			throw new Error(`Google Sheets header mismatch. Required columns are missing or renamed: ${missingHeaders.join(', ')}.${suffix}`);
		}

		const sheetProducts = dataRows
			.map((row) => normalizeRow(row, headerRow))
			.filter((row) => row.slug)
			.map((row) => {
				const normalizedSlug = String(row.slug ?? '').trim();
				const inferredId = normalizedSlug;
				// Total Stock is the single source of truth
				const parsedStock = parseRequiredNumber(row['total stock'], `Total Stock for slug "${normalizedSlug}"`);
				const finalStock = toSafeStockInteger(parsedStock, `Total Stock for slug "${normalizedSlug}"`);
				const finalPrice = parseNumber(row.price);

				return {
					id: inferredId,
					slug: normalizedSlug,
					name: String(row.name ?? '').trim(),
					subtitle: String(row.subtitle ?? '').trim() || undefined,
					description: String(row.description ?? ''),
					details: String(row.details ?? '').trim() || undefined,
					price: finalPrice,
					stock: finalStock,
					image: String(row.image ?? '').trim() || (baseProducts.find((product) => product.id === inferredId)?.image ?? ''),
					category: String(row.category ?? '').trim(),
					mg: String(row.mg ?? '').trim() || undefined,
					purity: String(row.purity ?? '').trim() || undefined,
					coaFile: String(row['coa file'] ?? '').trim() || undefined,
					icons: row.icons
						? row.icons
								.split(',')
								.map((icon) => icon.trim())
								.filter(Boolean)
						: (baseProducts.find((product) => product.id === inferredId)?.icons ?? []),
					status: normalizeStatus(row.status || baseProducts.find((product) => product.id === inferredId)?.status),
					variants: undefined,
				};
			});

		if (sheetProducts.length === 0) {
			throw new Error('No products found in Google Sheets. Please check the sheet configuration.');
		}

		return sheetProducts;
	} catch (error) {
		reportSheetsError('Error reading products from sheet', error);
		if (process.env.NODE_ENV !== 'production') {
			throw new Error(`Unable to access product inventory: ${getErrorMessage(error)}`);
		}
		throw new Error('Unable to access product inventory. Please try again later.');
	}
};

export const readSheetPromoCodes = async (): Promise<PromoCode[]> => {
	const SHEET_ID = process.env.GOOGLE_SHEET_ID;
	if (!SHEET_ID) return [];

	try {
		const sheets = getSheetsClient();
		// First, let's check if the sheet exists to provide a better error
		const spreadsheet = await sheets.spreadsheets.get({
			spreadsheetId: SHEET_ID,
		});

		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'PromoCodes');

		if (!sheetExists) {
			console.error('Sheet "PromoCodes" not found in the spreadsheet. Please create a tab named "PromoCodes".');
			return [];
		}

		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range: 'PromoCodes!A1:Z',
		});

		const rows = response.data.values ?? [];
		if (rows.length <= 1) return []; // Only header or empty

		const [headerRow, ...dataRows] = rows as string[][];
		const affiliateEmailIndex = headerRow.findIndex((header) => ['affiliateloginemail', 'affiliateemail', 'loginemail'].includes(header.replace(/[^a-z]/gi, '').toLowerCase()));
		return dataRows.map((row) => {
			const hasFourColumns = row.length >= 4;
			const minimumSubtotal = parseNumber((row[4] ?? '').trim() || '0');
			return {
				code: (row[0] ?? '').trim().toUpperCase(),
				discount: parseNumber(row[1] ?? '0'),
				freeShipping: hasFourColumns ? (row[2] ?? '').trim().toLowerCase() === 'true' : false,
				active: (hasFourColumns ? row[3] : (row[2] ?? '')).trim().toLowerCase() === 'true',
				minimumSubtotal: Number.isFinite(minimumSubtotal) ? minimumSubtotal : 0,
				productIds: (row[5] ?? '')
					.split(',')
					.map((id) => id.trim())
					.filter(Boolean),
				productDiscounts: (() => {
					try {
						const parsed = JSON.parse(row[14] || '{}') as Record<string, unknown>;
						return Object.fromEntries(Object.entries(parsed).filter(([, rate]) => typeof rate === 'number' && rate > 0 && rate <= 100)) as Record<string, number>;
					} catch { return {}; }
				})(),
				affiliateName: (row[6] ?? '').trim() || undefined,
				commissionPercentage: Math.max(0, Math.min(100, parseNumber(row[7] ?? '0'))),
				startDate: (row[8] ?? '').trim() || undefined,
				endDate: (row[9] ?? '').trim() || undefined,
				kind: ['affiliate', 'promo', 'general'].includes((row[10] ?? '').trim().toLowerCase())
					? ((row[10] ?? '').trim().toLowerCase() as PromoCode['kind'])
					: undefined,
				businessCardPromo: parseSheetBoolean(row[11]),
				notes: (row[12] ?? '').trim() || undefined,
				affiliateLoginEmail: (row[affiliateEmailIndex >= 0 ? affiliateEmailIndex : 13] ?? '').trim().toLowerCase() || undefined,
			};
		});
	} catch (error) {
		reportSheetsError('Error reading promo codes from sheet', error);
		return [];
	}
};

export const readSheetPromotionCampaigns = async (): Promise<PromotionCampaign[]> => {
	if (!SHEET_ID) return [];

	try {
		const sheets = getSheetsClient();
		const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'Promotions');
		if (!sheetExists) {
			console.error('Sheet "Promotions" not found in the spreadsheet. Please create a tab named "Promotions" with campaign and tier columns.');
			return [];
		}

		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range: 'Promotions!A:K',
		});
		const rows = response.data.values ?? [];
		if (rows.length <= 1) return [];

		const [headerRowRaw, ...dataRows] = rows as unknown[][];
		const headerRow = headerRowRaw.map((cell) => String(cell ?? ''));
		const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
			acc[canonicalizeHeader(header)] = index;
			return acc;
		}, {});

		const campaigns = new Map<string, PromotionCampaign>();
		dataRows.forEach((row) => {
			const title = getMappedCell(row, indexMap, ['Campaign Title', 'Campaign', 'Title']);
			const promoCode = getMappedCell(row, indexMap, ['Promo Code', 'Code']);
			if (!title || !promoCode) {
				return;
			}

			const minimumOrderAmount = parseNumber(getMappedCell(row, indexMap, ['Minimum Order Amount', 'Minimum Purchase Amount', 'Minimum Subtotal', 'Minimum Order', 'Min Amount']) || '0');
			const discountPercentage = parseNumber(getMappedCell(row, indexMap, ['Discount Percentage', 'Discount Percent', 'Discount']) || '0');
			if (!Number.isFinite(minimumOrderAmount) || !Number.isFinite(discountPercentage)) {
				return;
			}

			const campaignIdRaw = getMappedCell(row, indexMap, ['Campaign ID', 'Campaign Id', 'ID']);
			const subtitle = getMappedCell(row, indexMap, ['Subtitle', 'Tagline']);
			const message = getMappedCell(row, indexMap, ['Promotional Message', 'Message', 'Description']);
			const backgroundImage = getMappedCell(row, indexMap, ['Background Image', 'Background Image URL', 'Background']);
			const startDate = getMappedCell(row, indexMap, ['Start Date', 'Starts At', 'Start']);
			const endDate = getMappedCell(row, indexMap, ['End Date', 'Ends At', 'End']);
			const displayOrder = parseNumber(getMappedCell(row, indexMap, ['Display Order', 'Order', 'Sort Order']) || '0');
			const active = parseSheetBoolean(getMappedCell(row, indexMap, ['Active', 'Enabled', 'Status']));
			if (!active) return;
			const campaignId = buildPromotionId(campaignIdRaw || `${title}-${startDate}-${endDate}`);
			const tier: PromotionTier = {
				minimumOrderAmount,
				discountPercentage,
				promoCode: promoCode.trim().toUpperCase(),
				displayOrder: Number.isFinite(displayOrder) ? displayOrder : 0,
			};

			const existing = campaigns.get(campaignId);
			if (existing) {
				existing.tiers.push(tier);
				return;
			}

			campaigns.set(campaignId, {
				id: campaignId,
				title,
				...(subtitle ? { subtitle } : {}),
				...(message ? { message } : {}),
				...(backgroundImage ? { backgroundImage } : {}),
				active,
				displayOrder: Number.isFinite(displayOrder) ? displayOrder : 0,
				...(startDate ? { startDate } : {}),
				...(endDate ? { endDate } : {}),
				tiers: [tier],
			});
		});

		const finalCampaigns = Array.from(campaigns.values())
			.map((campaign) => ({
				...campaign,
				tiers: campaign.tiers.sort((left, right) => left.displayOrder - right.displayOrder || left.minimumOrderAmount - right.minimumOrderAmount),
			}))
			.sort((left, right) => left.displayOrder - right.displayOrder || left.title.localeCompare(right.title));
		return finalCampaigns;
	} catch (error) {
		reportSheetsError('Error reading promotions from sheet', error);
		return [];
	}
};

export const writeSheetFriendsFamilyAllowlist = async (_entries: FriendsFamilySheetEntry[]) => {
	throw new Error('Friends & Family allowlist is managed directly in the Google Sheet. Edit the "Friends & Family" worksheet instead.');
};

export const addSheetFriendsFamilyEmail = async (emailRaw: string): Promise<'added' | 'reactivated' | 'existing'> => {
	if (!SHEET_ID) throw new Error('Google Sheet ID is not configured.');
	const email = normalizeSheetEmail(emailRaw);
	if (!isValidEmail(email)) throw new Error('Enter a valid email address.');

	const sheets = getSheetsClient();
	const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
	const sheetExists = spreadsheet.data.sheets?.some((sheet: { properties?: { title?: string } }) => sheet.properties?.title === 'Friends & Family');
	if (!sheetExists) {
		await sheets.spreadsheets.batchUpdate({
			spreadsheetId: SHEET_ID,
			requestBody: { requests: [{ addSheet: { properties: { title: 'Friends & Family' } } }] },
		});
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: "'Friends & Family'!A1:C1",
			valueInputOption: 'RAW',
			requestBody: { values: [['Email', 'Active', 'Note']] },
		});
	}

	const response = await sheets.spreadsheets.values.get({
		spreadsheetId: SHEET_ID,
		range: "'Friends & Family'!A:C",
	});
	const rows = (response.data.values ?? []) as unknown[][];
	if (rows.length === 0) {
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: "'Friends & Family'!A1:C1",
			valueInputOption: 'RAW',
			requestBody: { values: [['Email', 'Active', 'Note']] },
		});
	}
	const existingIndex = rows.findIndex((row, index) => index > 0 && normalizeSheetEmail(row[0]) === email);

	if (existingIndex > 0) {
		const existingRow = rows[existingIndex];
		if (parseSheetBoolean(existingRow[1])) return 'existing';
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: `'Friends & Family'!A${existingIndex + 1}:C${existingIndex + 1}`,
			valueInputOption: 'USER_ENTERED',
			requestBody: { values: [[email, 'TRUE', String(existingRow[2] ?? '')]] },
		});
		return 'reactivated';
	}

	await sheets.spreadsheets.values.append({
		spreadsheetId: SHEET_ID,
		range: "'Friends & Family'!A:C",
		valueInputOption: 'USER_ENTERED',
		insertDataOption: 'INSERT_ROWS',
		requestBody: { values: [[email, 'TRUE', '']] },
	});
	return 'added';
};

export const setSheetFriendsFamilyEmailStatus = async (emailRaw: string, isActive: boolean): Promise<void> => {
	if (!SHEET_ID) throw new Error('Google Sheet ID is not configured.');
	const email = normalizeSheetEmail(emailRaw);
	if (!isValidEmail(email)) throw new Error('Enter a valid email address.');

	const sheets = getSheetsClient();
	const response = await sheets.spreadsheets.values.get({
		spreadsheetId: SHEET_ID,
		range: "'Friends & Family'!A:C",
	});
	const rows = (response.data.values ?? []) as unknown[][];
	if (rows.length === 0) throw new Error('Friends & Family worksheet is empty.');

	const headerRow = rows[0].map((cell) => String(cell ?? ''));
	const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
		acc[canonicalizeHeader(header)] = index;
		return acc;
	}, {});
	const emailIndex = indexMap.email ?? 0;
	const activeIndex = indexMap.active ?? 1;
	const existingIndex = rows.findIndex((row, index) => index > 0 && normalizeSheetEmail(row[emailIndex]) === email);
	if (existingIndex < 1) throw new Error('Friends & Family email was not found.');

	const activeColumn = String.fromCharCode(65 + activeIndex);
	await sheets.spreadsheets.values.update({
		spreadsheetId: SHEET_ID,
		range: `'Friends & Family'!${activeColumn}${existingIndex + 1}`,
		valueInputOption: 'USER_ENTERED',
		requestBody: { values: [[isActive ? 'TRUE' : 'FALSE']] },
	});
};

export const renameSheetFriendsFamilyEmail = async (currentEmailRaw: string, nextEmailRaw: string): Promise<void> => {
	if (!SHEET_ID) throw new Error('Google Sheet ID is not configured.');
	const currentEmail = normalizeSheetEmail(currentEmailRaw);
	const nextEmail = normalizeSheetEmail(nextEmailRaw);
	if (!isValidEmail(currentEmail) || !isValidEmail(nextEmail)) throw new Error('Enter a valid email address.');

	const sheets = getSheetsClient();
	const response = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: "'Friends & Family'!A:C" });
	const rows = (response.data.values ?? []) as unknown[][];
	if (rows.length === 0) throw new Error('Friends & Family worksheet is empty.');
	const headerRow = rows[0].map((cell) => String(cell ?? ''));
	const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
		acc[canonicalizeHeader(header)] = index;
		return acc;
	}, {});
	const emailIndex = indexMap.email ?? 0;
	const existingIndex = rows.findIndex((row, index) => index > 0 && normalizeSheetEmail(row[emailIndex]) === currentEmail);
	if (existingIndex < 1) throw new Error('Friends & Family email was not found.');
	const duplicateIndex = rows.findIndex((row, index) => index > 0 && index !== existingIndex && normalizeSheetEmail(row[emailIndex]) === nextEmail);
	if (duplicateIndex > 0) throw new Error('That email is already in Friends & Family.');

	const emailColumn = String.fromCharCode(65 + emailIndex);
	await sheets.spreadsheets.values.update({
		spreadsheetId: SHEET_ID,
		range: `'Friends & Family'!${emailColumn}${existingIndex + 1}`,
		valueInputOption: 'USER_ENTERED',
		requestBody: { values: [[nextEmail]] },
	});
};

export const deleteSheetFriendsFamilyEmail = async (emailRaw: string): Promise<void> => {
	if (!SHEET_ID) throw new Error('Google Sheet ID is not configured.');
	const email = normalizeSheetEmail(emailRaw);
	if (!isValidEmail(email)) throw new Error('Enter a valid email address.');

	const sheets = getSheetsClient();
	const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
	const sheet = spreadsheet.data.sheets?.find((candidate: { properties?: { title?: string } }) => candidate.properties?.title === 'Friends & Family');
	const sheetId = sheet?.properties?.sheetId;
	if (sheetId == null) throw new Error('Friends & Family worksheet was not found.');
	const response = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: "'Friends & Family'!A:C" });
	const rows = (response.data.values ?? []) as unknown[][];
	if (rows.length === 0) throw new Error('Friends & Family worksheet is empty.');
	const headerRow = rows[0].map((cell) => String(cell ?? ''));
	const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
		acc[canonicalizeHeader(header)] = index;
		return acc;
	}, {});
	const emailIndex = indexMap.email ?? 0;
	const existingIndex = rows.findIndex((row, index) => index > 0 && normalizeSheetEmail(row[emailIndex]) === email);
	if (existingIndex < 1) throw new Error('Friends & Family email was not found.');

	await sheets.spreadsheets.batchUpdate({
		spreadsheetId: SHEET_ID,
		requestBody: {
			requests: [
				{
					deleteDimension: {
						range: { sheetId, dimension: 'ROWS', startIndex: existingIndex, endIndex: existingIndex + 1 },
					},
				},
			],
		},
	});
};

export const readSheetFriendsFamilyAllowlist = async (): Promise<FriendsFamilySheetEntry[]> => {
	if (!SHEET_ID) return [];

	try {
		const sheets = getSheetsClient();
		const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'Friends & Family');
		if (!sheetExists) {
			console.error('Sheet "Friends & Family" not found in the spreadsheet. Please create a tab named "Friends & Family" with headers: Email, Active, Note.');
			return [];
		}

		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range: "'Friends & Family'!A:C",
		});
		const rows = response.data.values ?? [];
		if (rows.length <= 1) return [];

		const [headerRowRaw, ...dataRows] = rows as unknown[][];
		const headerRow = headerRowRaw.map((cell) => String(cell ?? ''));
		const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
			acc[canonicalizeHeader(header)] = index;
			return acc;
		}, {});
		const emailIndex = indexMap.email ?? 0;
		const activeIndex = indexMap.active ?? 1;
		const noteIndex = indexMap.note ?? 2;

		const entriesByEmail = new Map<string, FriendsFamilySheetEntry>();
		dataRows.forEach((row) => {
			const email = normalizeSheetEmail(row[emailIndex]);
			if (!email || !isValidEmail(email)) return;

			const note = String(row[noteIndex] ?? '').trim();
			entriesByEmail.set(email, {
				email,
				isActive: parseSheetBoolean(row[activeIndex]),
				...(note ? { note } : {}),
			});
		});
		return Array.from(entriesByEmail.values()).sort((left, right) => left.email.localeCompare(right.email));
	} catch (error) {
		reportSheetsError('Error reading Friends & Family allowlist from sheet', error);
		return [];
	}
};

export const writeSheetPromoCodes = async (codes: PromoCode[]) => {
	if (!SHEET_ID) return;

	try {
		const sheets = getSheetsClient();
		const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'PromoCodes');
		if (!sheetExists) {
			console.error(
				'Sheet "PromoCodes" not found. Create a "PromoCodes" tab with headers: Code, Discount, FreeShipping, Active, MinimumSubtotal, Products, AffiliateName, CommissionPercentage, StartDate, EndDate, Type',
			);
			return;
		}
		const existing = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: 'PromoCodes!A1:O' });
		const previousRowCount = existing.data.values?.length ?? 0;
		const values = [
			['Code', 'Discount', 'FreeShipping', 'Active', 'MinimumSubtotal', 'Products', 'AffiliateName', 'CommissionPercentage', 'StartDate', 'EndDate', 'Type', 'BusinessCardPromo', 'Notes', 'Affiliate Login Email', 'Product Discounts'],
			...codes.map((c) => [
				c.code,
				String(c.discount),
				c.freeShipping ? 'true' : 'false',
				c.active ? 'true' : 'false',
				String(c.minimumSubtotal ?? 0),
				(c.productIds ?? []).join(', '),
				c.affiliateName?.trim() ?? '',
				String(Math.max(0, Math.min(100, Number(c.commissionPercentage) || 0))),
				c.startDate?.trim() ?? '',
				c.endDate?.trim() ?? '',
				c.kind ?? '',
				c.businessCardPromo ? 'true' : 'false',
				c.notes?.trim() ?? '',
				c.affiliateLoginEmail?.trim().toLowerCase() ?? '',
				JSON.stringify(c.productDiscounts ?? {}),
			]),
		];
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: 'PromoCodes!A1:O',
			valueInputOption: 'RAW',
			requestBody: { values },
		});
		if (previousRowCount > values.length) {
			await sheets.spreadsheets.values.clear({
				spreadsheetId: SHEET_ID,
				range: `PromoCodes!A${values.length + 1}:O${previousRowCount}`,
			});
		}
	} catch (error) {
		reportSheetsError('Error writing promo codes to sheet', error);
		throw error;
	}
};

export const writeBusinessCardPromoConversions = async (rows: Array<Array<string | number>>) => {
	if (!SHEET_ID) throw new Error('GOOGLE_SHEET_ID is required for business-card conversion tracking');
	const title = 'Business Card Promo Conversions';
	const sheets = getSheetsClient();
	const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties(title,sheetId)' });
	if (!spreadsheet.data.sheets?.some((sheet: { properties?: { title?: string | null } }) => sheet.properties?.title === title)) {
		await sheets.spreadsheets.batchUpdate({ spreadsheetId: SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title } } }] } });
	}
	const header = ['Order Number', 'Order Date UTC', 'Paid At UTC', 'Payment Status', 'Customer Email', 'Promo Code', 'Discount Percent', 'Discount CAD', 'Order Total CAD', 'Card Distributor', 'Commission Percent', 'Commission CAD'];
	const current = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${title}'!A:A` });
	const rowCount = Math.max((current.data.values?.length ?? 0), rows.length + 1);
	const values: Array<Array<string | number>> = [header, ...rows];
	while (values.length < rowCount) values.push(Array(header.length).fill(''));
	await sheets.spreadsheets.values.update({ spreadsheetId: SHEET_ID, range: `'${title}'!A1:L${rowCount}`, valueInputOption: 'RAW', requestBody: { values } });
};

export const readSheetClients = async (): Promise<ClientRecord[]> => {
	if (!SHEET_ID) return [];

	try {
		const sheets = getSheetsClient();
		const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'Clients');
		if (!sheetExists) return [];

		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range: 'Clients!A:N',
		});
		const rows = response.data.values ?? [];
		if (rows.length <= 1) return [];

		const [, ...dataRows] = rows as string[][];
		return dataRows.map((row) => ({
			email: (row[0] ?? '').trim(),
			firstName: (row[1] ?? '').trim(),
			lastName: (row[2] ?? '').trim(),
			address: (row[3] ?? '').trim(),
			city: (row[4] ?? '').trim(),
			province: (row[5] ?? '').trim(),
			zipCode: (row[6] ?? '').trim(),
			country: (row[7] ?? '').trim(),
			ordersCount: parseNumber(row[8] ?? '0'),
			totalSpent: parseNumber(row[9] ?? '0'),
			lastOrderDate: (row[10] ?? '').trim(),
			products: (row[11] ?? '').split(', ').filter(Boolean),
			howDidYouHear: (row[12] ?? '').trim(),
			discount: (row[13] ?? '').trim(),
		}));
	} catch (error) {
		reportSheetsError('Error reading clients from sheet', error);
		return [];
	}
};

export const writeSheetProducts = async (items: Product[]) => {
	try {
		const sheets = getSheetsClient();
		const title = await getSheetTitle(sheets);
		const range = `${title}!A1:Z`;

		const existingResponse = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range,
		});
		const existingRows = existingResponse.data.values ?? [];
		const [existingHeaderRow, ...existingDataRows] = existingRows as string[][];
		const existingIndexMap = (existingHeaderRow ?? []).reduce<Record<string, number>>((acc, header, index) => {
			acc[canonicalizeHeader(String(header ?? ''))] = index;
			return acc;
		}, {});
		const existingJayIdx = existingIndexMap[canonicalizeHeader('jay stock')];
		const existingMarcusIdx = existingIndexMap[canonicalizeHeader('marcus stock')];
		const existingSlugIdx = existingIndexMap[canonicalizeHeader('slug')];

		const existingSplitStockBySlug = new Map<string, { jay: string; marcus: string }>();
		if (existingSlugIdx != null) {
			for (const row of existingDataRows) {
				const slug = String(row?.[existingSlugIdx] ?? '').trim();
				if (!slug) continue;
				existingSplitStockBySlug.set(slug, {
					jay: existingJayIdx != null ? String(row?.[existingJayIdx] ?? '') : '',
					marcus: existingMarcusIdx != null ? String(row?.[existingMarcusIdx] ?? '') : '',
				});
			}
		}

		const values = [
			[...HEADERS],
			...items.map((product) => {
				const existing = existingSplitStockBySlug.get(product.slug);
				return [
					product.slug,
					product.name,
					product.subtitle ?? '',
					product.description,
					product.details ?? '',
					product.price.toFixed(2),
					toSafeStockInteger(product.stock, `Total Stock for slug "${product.slug}"`),
					existing?.jay ?? '',
					existing?.marcus ?? '',
					product.category,
					product.mg ?? '',
					product.purity ?? '',
					product.image,
					(product.icons ?? []).join(', '),
					product.status ?? 'published',
					product.coaFile ?? '',
				];
			}),
		];

		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range,
			valueInputOption: 'USER_ENTERED',
			requestBody: { values },
		});
	} catch (error) {
		reportSheetsError('Error writing products to sheet', error);
		throw error;
	}
};

export type ZohoStockSheetItem = { slug: string; stock: number };

export type InventoryBatchQuantities = { current: number; incoming: number };

export function reconcileInventoryBatchQuantities(currentRaw: unknown, incomingRaw: unknown, zohoTotalRaw: unknown): InventoryBatchQuantities {
	let current = Math.max(0, Math.round(Number(currentRaw) || 0));
	let incoming = Math.max(0, Math.round(Number(incomingRaw) || 0));
	const zohoTotal = Math.max(0, Math.round(Number(zohoTotalRaw) || 0));
	const batchTotal = current + incoming;

	if (zohoTotal < batchTotal) {
		let deduction = batchTotal - zohoTotal;
		const fromCurrent = Math.min(current, deduction);
		current -= fromCurrent;
		deduction -= fromCurrent;
		incoming = Math.max(0, incoming - deduction);
	} else if (zohoTotal > batchTotal) {
		incoming += zohoTotal - batchTotal;
	}

	return { current, incoming };
}

export type ZohoInventorySheetSyncResult = {
	updated: number;
	added: string[];
	inventoryRowsWithoutZohoMatch: string[];
	syncedAt: string;
};

/**
 * Synchronize the Inventory dashboard directly from Zoho. Total Live Stock and
 * Website Status are overwritten by Zoho; lot, COA, cap-colour, purity, and DOA
 * metadata stay owned by the spreadsheet. Quantity reductions use Current Stock
 * first, while increases are placed in New Stock for the team to describe.
 */
export const syncZohoStockToInventorySheet = async (items: ZohoStockSnapshotItem[]): Promise<ZohoInventorySheetSyncResult> => {
	if (!SHEET_ID) throw new Error('Google Sheet ID is not configured.');
	const sheets = getSheetsClient();
	const title = process.env.GOOGLE_INVENTORY_SHEET_NAME?.trim() || 'Inventory';
	const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
	const sheet = spreadsheet.data.sheets?.find((candidate: { properties?: { title?: string; sheetId?: number | null } }) => candidate.properties?.title === title);
	const sheetId = sheet?.properties?.sheetId;
	if (sheetId == null) throw new Error(`Google Sheets tab "${title}" was not found.`);

	const response = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: `'${title}'!A1:R1000`, valueRenderOption: 'UNFORMATTED_VALUE' });
	const rows = (response.data.values ?? []) as unknown[][];
	if (rows.length < 3) throw new Error(`Google Sheets tab "${title}" does not contain the expected Inventory layout.`);

	const incomingQuantityColumn = 8; // column I
	const statusColumn = 14; // column O
	const slugColumn = 15; // hidden column P
	const itemIdColumn = 16; // hidden column Q
	const varianceColumn = 17; // hidden column R
	const firstDataIndex = 3; // spreadsheet row 4
	const noteIndex = rows.findIndex((row, index) => index >= firstDataIndex && String(row[0] ?? '').startsWith('Total Live Stock'));
	const dataEndIndex = noteIndex >= 0 ? noteIndex : rows.length;
	const existingRows = rows.slice(firstDataIndex, dataEndIndex);
	type ExistingInventoryRow = { row: unknown[]; index: number };
	const existingBySlug = new Map<string, ExistingInventoryRow>();
	const existingByItemId = new Map<string, ExistingInventoryRow>();
	const allExistingRows: ExistingInventoryRow[] = [];
	for (let offset = 0; offset < existingRows.length; offset += 1) {
		const row = existingRows[offset] ?? [];
		const existing = { row, index: firstDataIndex + offset };
		allExistingRows.push(existing);
		const slug = String(row[slugColumn] ?? '').trim().toLowerCase();
		const itemId = String(row[itemIdColumn] ?? '').trim();
		if (slug) existingBySlug.set(slug, existing);
		if (itemId) existingByItemId.set(itemId, existing);
	}

	const itemMatches = items.map((item) => {
		const itemId = item.zohoItemId.trim();
		const slug = item.slug.trim().toLowerCase();
		return { item, existing: existingByItemId.get(itemId) ?? (slug ? existingBySlug.get(slug) : undefined) };
	});
	const missingItems = itemMatches.filter(({ existing }) => !existing).map(({ item }) => item);
	const matchedExistingIndexes = new Set(itemMatches.flatMap(({ existing }) => (existing ? [existing.index] : [])));
	const syncedAt = new Date().toISOString();

	if (missingItems.length > 0) {
		const insertAt = dataEndIndex;
		const copySourceIndex = Math.max(firstDataIndex, insertAt - 1);
		await sheets.spreadsheets.batchUpdate({
			spreadsheetId: SHEET_ID,
			requestBody: {
				requests: [
					{ insertDimension: { range: { sheetId, dimension: 'ROWS', startIndex: insertAt, endIndex: insertAt + missingItems.length }, inheritFromBefore: true } },
					{
						copyPaste: {
							source: { sheetId, startRowIndex: copySourceIndex, endRowIndex: copySourceIndex + 1, startColumnIndex: 0, endColumnIndex: 18 },
							destination: { sheetId, startRowIndex: insertAt, endRowIndex: insertAt + missingItems.length, startColumnIndex: 0, endColumnIndex: 18 },
							pasteType: 'PASTE_NORMAL',
							pasteOrientation: 'NORMAL',
						},
					},
				],
			},
		});
	}

	const outputRows: unknown[][] = existingRows.map((row) => Array.from({ length: 18 }, (_, index) => row[index] ?? ''));
	let updated = 0;
	for (const { item, existing } of itemMatches) {
		if (!existing) continue;
		const output = outputRows[existing.index - firstDataIndex];
		const reconciled = reconcileInventoryBatchQuantities(output[2], output[incomingQuantityColumn], item.stock);
		output[0] = item.name;
		output[1] = item.stock;
		output[2] = reconciled.current;
		output[incomingQuantityColumn] = reconciled.incoming;
		output[statusColumn] = item.status;
		output[slugColumn] = item.slug;
		output[itemIdColumn] = item.zohoItemId;
		output[varianceColumn] = reconciled.current + reconciled.incoming - item.stock;
		updated += 1;
	}

	for (const item of missingItems) {
		outputRows.push([
			item.name,
			item.stock,
			item.stock,
			'',
			'',
			'',
			'',
			'',
			0,
			'',
			'',
			'',
			'',
			'',
			item.status,
			item.slug,
			item.zohoItemId,
			0,
		]);
	}

	if (outputRows.length > 0) {
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: `'${title}'!A4:R${outputRows.length + 3}`,
			valueInputOption: 'RAW',
			requestBody: { values: outputRows },
		});
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: `'${title}'!B4:B${outputRows.length + 3}`,
			valueInputOption: 'USER_ENTERED',
			requestBody: {
				values: outputRows.map((_, index) => {
					const rowNumber = firstDataIndex + index + 1;
					return [`=C${rowNumber}+I${rowNumber}`];
				}),
			},
		});
	}

	return {
		updated,
		added: missingItems.map((item) => item.slug || item.zohoItemId),
		inventoryRowsWithoutZohoMatch: allExistingRows
			.filter((existing) => !matchedExistingIndexes.has(existing.index))
			.map((existing) => String(existing.row[itemIdColumn] ?? existing.row[slugColumn] ?? existing.row[0] ?? '').trim())
			.filter(Boolean),
		syncedAt,
	};
};

export type ZohoStockSheetSyncResult = {
	updated: number;
	sheetRowsWithoutZohoMatch: string[];
	zohoItemsWithoutSheetRow: string[];
	column: string;
};

export const syncZohoStockToSheet = async (items: ZohoStockSheetItem[]): Promise<ZohoStockSheetSyncResult> => {
	const sheets = getSheetsClient();
	const title = await getSheetTitle(sheets);
	const range = `${title}!A1:ZZ`;
	const response = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range });
	const rows = (response.data.values ?? []) as string[][];
	if (rows.length === 0) throw new Error('The product sheet is empty.');

	const [headerRow, ...dataRows] = rows;
	const indexMap = headerRow.reduce<Record<string, number>>((acc, header, index) => {
		acc[canonicalizeHeader(String(header ?? ''))] = index;
		return acc;
	}, {});
	const slugIndex = indexMap[canonicalizeHeader('slug')];
	if (slugIndex == null) throw new Error('The product sheet must contain a slug column before Zoho stock can be synced.');

	let stockIndex = indexMap[canonicalizeHeader('total stock')];
	if (stockIndex == null) {
		stockIndex = headerRow.length;
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: `${title}!${columnName(stockIndex)}1`,
			valueInputOption: 'RAW',
			requestBody: { values: [['total stock']] },
		});
	}

	const stockBySlug = new Map(items.map((item) => [String(item.slug).trim().toLowerCase(), toSafeStockInteger(item.stock, `Zoho stock for slug "${item.slug}"`)]));
	const matchedZohoSlugs = new Set<string>();
	const sheetRowsWithoutZohoMatch: string[] = [];
	let updated = 0;
	const values = dataRows.map((row) => {
		const slug = String(row[slugIndex] ?? '').trim();
		if (!slug) return [''];
		const normalizedSlug = slug.toLowerCase();
		const stock = stockBySlug.get(normalizedSlug);
		if (stock == null) {
			sheetRowsWithoutZohoMatch.push(slug);
			return [''];
		}
		matchedZohoSlugs.add(normalizedSlug);
		updated += 1;
		return [stock];
	});

	if (values.length > 0) {
		const column = columnName(stockIndex);
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: `${title}!${column}2:${column}${values.length + 1}`,
			valueInputOption: 'RAW',
			requestBody: { values },
		});
	}

	return {
		updated,
		sheetRowsWithoutZohoMatch,
		zohoItemsWithoutSheetRow: Array.from(stockBySlug.keys()).filter((slug) => !matchedZohoSlugs.has(slug)),
		column: columnName(stockIndex),
	};
};

// Client tracking
const CLIENT_HEADERS = ['Email', 'First Name', 'Last Name', 'Address', 'City', 'Province', 'Zip', 'Country', 'Orders', 'Total Spent', 'Last Order', 'Products', 'How Did You Hear', 'Discount'] as const;

type ClientRecord = {
	email: string;
	firstName: string;
	lastName: string;
	address: string;
	city: string;
	province: string;
	zipCode: string;
	country: string;
	ordersCount: number;
	totalSpent: number;
	lastOrderDate: string;
	products: string[];
	howDidYouHear?: string;
	discount?: string;
};

type SheetClientUpsert = Omit<ClientRecord, 'ordersCount' | 'totalSpent' | 'products' | 'discount'> & {
	orderTotal: number;
	productsPurchased: string[];
	howDidYouHear?: string;
	discountAmount?: number;
	promoCode?: string;
	recordOrder?: boolean;
};

export const formatClientDiscount = ({ discountAmount, promoCode }: Pick<SheetClientUpsert, 'discountAmount' | 'promoCode'>): string => {
	const code = promoCode?.trim() ?? '';
	const amount = Number(discountAmount ?? 0);
	if (!code && amount <= 0) return '';
	if (!code) return `-$${amount.toFixed(2)}`;
	if (amount <= 0) return code;
	return `${code} (-$${amount.toFixed(2)})`;
};

export const upsertSheetClient = async (client: SheetClientUpsert) => {
	if (!SHEET_ID) return;

	try {
		const sheets = getSheetsClient();

		// Check if Clients sheet exists
		const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
		const sheetExists = spreadsheet.data.sheets?.some((s: { properties?: { title?: string } }) => s.properties?.title === 'Clients');

		if (!sheetExists) {
			// Create the sheet with headers
			await sheets.spreadsheets.batchUpdate({
				spreadsheetId: SHEET_ID,
				requestBody: {
					requests: [{ addSheet: { properties: { title: 'Clients' } } }],
				},
			});
			await sheets.spreadsheets.values.update({
				spreadsheetId: SHEET_ID,
				range: 'Clients!A1:N1',
				valueInputOption: 'RAW',
				requestBody: { values: [[...CLIENT_HEADERS]] },
			});
		}

		// Add the new column to an existing Clients tab without moving any data.
		await sheets.spreadsheets.values.update({
			spreadsheetId: SHEET_ID,
			range: 'Clients!N1',
			valueInputOption: 'RAW',
			requestBody: { values: [[CLIENT_HEADERS[13]]] },
		});

		// Read existing clients
		const response = await sheets.spreadsheets.values.get({
			spreadsheetId: SHEET_ID,
			range: 'Clients!A:N',
		});

		const rows = response.data.values ?? [];
		const existingIndex = rows.findIndex((row: string[], i: number) => i > 0 && row[0]?.toLowerCase() === client.email.toLowerCase());
		const currentDiscount = formatClientDiscount(client);
		const shouldRecordOrder = client.recordOrder !== false;

		if (existingIndex > 0) {
			// Update existing client
			const existingRow = rows[existingIndex];
			const prevOrders = parseNumber(existingRow[8] ?? '0');
			const prevTotal = parseNumber(existingRow[9] ?? '0');
			const prevProducts = (existingRow[11] ?? '').split(', ').filter(Boolean);
			const prevHowDidYouHear = (existingRow[12] ?? '').trim();
			const prevDiscounts = (existingRow[13] ?? '').trim();
			const allProducts = shouldRecordOrder ? Array.from(new Set([...prevProducts, ...client.productsPurchased])) : prevProducts;
			const discounts = shouldRecordOrder && currentDiscount ? [prevDiscounts, currentDiscount].filter(Boolean).join('; ') : prevDiscounts;

			const updatedRow = [
				client.email,
				client.firstName,
				client.lastName,
				client.address,
				client.city,
				client.province,
				client.zipCode,
				client.country,
				String(prevOrders + (shouldRecordOrder ? 1 : 0)),
				(prevTotal + (shouldRecordOrder ? client.orderTotal : 0)).toFixed(2),
				shouldRecordOrder ? client.lastOrderDate : (existingRow[10] ?? ''),
				allProducts.join(', '),
				client.howDidYouHear || prevHowDidYouHear,
				discounts,
			];

			await sheets.spreadsheets.values.update({
				spreadsheetId: SHEET_ID,
				range: `Clients!A${existingIndex + 1}:N${existingIndex + 1}`,
				valueInputOption: 'RAW',
				requestBody: { values: [updatedRow] },
			});
		} else {
			// Add new client
			const newRow = [
				client.email,
				client.firstName,
				client.lastName,
				client.address,
				client.city,
				client.province,
				client.zipCode,
				client.country,
				'1',
				client.orderTotal.toFixed(2),
				client.lastOrderDate,
				client.productsPurchased.join(', '),
				client.howDidYouHear ?? '',
				currentDiscount,
			];

			await sheets.spreadsheets.values.append({
				spreadsheetId: SHEET_ID,
				range: 'Clients!A:N',
				valueInputOption: 'RAW',
				insertDataOption: 'INSERT_ROWS',
				requestBody: { values: [newRow] },
			});
		}

		console.log('Client record saved to Google Sheets');
	} catch (error) {
		reportSheetsError('Error saving client to sheet', error);
	}
};
