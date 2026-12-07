import 'dotenv/config';
import { google } from 'googleapis';

// These are shared codes printed on cards handed out at gyms or left on doors.
// One customer email can use either code once, enforced by the checkout DB.
// The 10% partner commission is on discounted merchandise, only after payment.
// Change the distributor name in Dashboard → Discounts when a person is assigned.
// Keep codes inactive until the checkout reservation logic is deployed.
// If different people distribute cards, give each person separate codes to make
// individual payouts attributable; two shared codes cannot identify the giver.
const offers = [
	{ code: 'FINDYOURTIDE25', discount: 25 },
	{ code: 'FINDYOURTIDE30', discount: 30 },
];
const distributor = 'Community Card Campaign';
const note = 'Gym and door-drop printed cards. Shared offer: one use per customer email across both codes. Partner commission: 10% of discounted merchandise on paid orders. Assign the distributor name before individual payout.';

const sheetId = process.env.GOOGLE_SHEET_ID;
const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!sheetId || !email || !key) throw new Error('Google Sheets credentials are missing.');

const auth = new google.auth.JWT({ email, key, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
const sheets = google.sheets({ version: 'v4', auth });
const existing = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: 'PromoCodes!A1:M' });
const rows = existing.data.values ?? [];
const existingCodes = new Set(rows.slice(1).map((row) => String(row[0] ?? '').trim().toUpperCase()));
const collisions = offers.filter((offer) => existingCodes.has(offer.code));
if (collisions.length) throw new Error(`Promo code already exists: ${collisions.map((offer) => offer.code).join(', ')}`);
if (!rows.length || rows[0]?.[0] !== 'Code') throw new Error('PromoCodes header is missing or unexpected.');

await sheets.spreadsheets.values.batchUpdate({
	spreadsheetId: sheetId,
	requestBody: {
		valueInputOption: 'RAW',
		data: [
			{ range: 'PromoCodes!L1:M1', values: [['BusinessCardPromo', 'Notes']] },
			{ range: `PromoCodes!A${rows.length + 1}:M${rows.length + offers.length}`, values: offers.map(({ code, discount }) => [code, discount, 'false', 'false', 0, '', distributor, 10, '', '', 'affiliate', 'true', note]) },
		],
	},
});
console.log(`Created ${offers.map((offer) => offer.code).join(' and ')} in PromoCodes.`);
