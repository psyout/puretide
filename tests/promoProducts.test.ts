import test from 'node:test';
import assert from 'node:assert/strict';

import { getAutomaticSitewidePromo, getPromoDiscountAmount, getPromoDiscountForItem, getPromoEligibleSubtotal, getPromoProductEligibilityError, getPromotionForOrder, getSalePrice, isPromoActive } from '../lib/promo';
import type { PromoCode } from '../types/product';

const items = [
	{ id: 'bpc-157', price: 70, quantity: 2 },
	{ id: 'ghk-cu', price: 50, quantity: 1 },
];

test('a promo with no product selection discounts all products', () => {
	const promo: PromoCode = { code: 'SAVE10', discount: 10, active: true };
	assert.equal(getPromoEligibleSubtotal(promo, items), 190);
	assert.equal(getPromoDiscountAmount(promo, items), 19);
	assert.equal(getPromoProductEligibilityError(promo, items), null);
});

test('a product-specific promo only discounts selected product IDs', () => {
	const promo: PromoCode = { code: 'BPC10', discount: 10, productIds: ['bpc-157'], active: true };
	assert.equal(getPromoEligibleSubtotal(promo, items), 140);
	assert.equal(getPromoDiscountAmount(promo, items), 14);
});

test('a product-specific promo gives no discount without an eligible cart item', () => {
	const promo: PromoCode = { code: 'OTHER10', discount: 10, productIds: ['other'], active: true };
	assert.equal(getPromoDiscountAmount(promo, items), 0);
	assert.equal(getPromoProductEligibilityError(promo, items), 'OTHER10 does not apply to the products in your cart');
});

test('one campaign code applies 40%, 30%, and 25% only to selected products', () => {
	const promo: PromoCode = {
		code: 'CUSTOMER-SALE', discount: 25, active: true,
		productIds: ['new-product', 'slow-one', 'slow-two'],
		productDiscounts: { 'new-product': 40, 'slow-one': 30 },
	};
	const cart = [
		{ id: 'new-product', price: 100, quantity: 1 },
		{ id: 'slow-one', price: 100, quantity: 2 },
		{ id: 'slow-two', price: 100, quantity: 1 },
		{ id: 'regular', price: 100, quantity: 1 },
	];
	assert.equal(getPromoDiscountForItem(promo, 'new-product'), 40);
	assert.equal(getPromoDiscountForItem(promo, 'slow-one'), 30);
	assert.equal(getPromoDiscountForItem(promo, 'slow-two'), 25);
	assert.equal(getPromoDiscountForItem(promo, 'regular'), 0);
	assert.equal(getPromoDiscountAmount(promo, cart), 125);
});

test('SITEWIDE27 reuses a valid active sheet row only while the sale flag is enabled', () => {
	const promos: PromoCode[] = [
		{ code: 'SAVE10', discount: 10, active: true },
		{ code: 'SITEWIDE27', discount: 27, active: true, freeShipping: true },
	];
	assert.equal(getAutomaticSitewidePromo(promos, new Date(), true)?.discount, 27);
	assert.equal(getAutomaticSitewidePromo(promos, new Date(), true)?.freeShipping, true);
	assert.equal(getAutomaticSitewidePromo(promos, new Date(), false), null);
});

test('enabled sitewide sale does not depend on a promo-sheet row', () => {
	assert.deepEqual(getAutomaticSitewidePromo([], new Date(), true), {
		code: 'SITEWIDE27',
		discount: 27,
		active: true,
		productIds: [],
	});
});

test('the previous SITEWIDE25 sheet row cannot change the new sale rate', () => {
	const promo: PromoCode = { code: 'SITEWIDE25', discount: 25, active: true, freeShipping: true };
	const selected = getAutomaticSitewidePromo([promo], new Date(), true);
	assert.equal(selected?.code, 'SITEWIDE27');
	assert.equal(selected?.discount, 27);
	assert.equal(selected?.freeShipping, undefined);
});

test('sale prices are rounded to currency precision', () => {
	assert.equal(getSalePrice(150, 25), 112.5);
	assert.equal(getSalePrice(99.99, 25), 74.99);
});

test('promo date range is inclusive in Vancouver time', () => {
	const promo: PromoCode = { code: 'SITEWIDE27', discount: 27, active: true, startDate: '2026-10-09', endDate: '2026-10-12' };
	assert.equal(isPromoActive(promo, new Date('2026-10-09T07:00:00.000Z')), true);
	assert.equal(isPromoActive(promo, new Date('2026-10-13T06:59:59.000Z')), true);
	assert.equal(isPromoActive(promo, new Date('2026-10-13T07:00:00.000Z')), false);
});

test('the feature flag keeps the fixed sale active even when an old sheet row is out of schedule', () => {
	const promo: PromoCode = { code: 'SITEWIDE27', discount: 27, active: true, startDate: '2026-10-10', endDate: '2026-10-12' };
	assert.equal(getAutomaticSitewidePromo([promo], new Date('2026-10-09T19:00:00.000Z'), true)?.code, 'SITEWIDE27');
	assert.equal(getAutomaticSitewidePromo([promo], new Date('2026-10-11T19:00:00.000Z'), true)?.code, 'SITEWIDE27');
	assert.equal(getAutomaticSitewidePromo([promo], new Date('2026-10-14T19:00:00.000Z'), true)?.code, 'SITEWIDE27');
});

test('Google Sheets North American date formatting remains an inclusive date', () => {
	const promo: PromoCode = { code: 'SITEWIDE27', discount: 27, active: true, startDate: '10/9/2026', endDate: '10/12/2026' };
	assert.equal(isPromoActive(promo, new Date('2026-10-13T06:59:59.000Z')), true);
	assert.equal(isPromoActive(promo, new Date('2026-10-13T07:00:00.000Z')), false);
});

test('active sitewide sale overrides quantity pricing and any submitted promo code', () => {
	const promos: PromoCode[] = [
		{ code: 'AFFILIATE10', discount: 10, active: true },
		{ code: 'SITEWIDE27', discount: 27, active: true, startDate: '2026-10-09', endDate: '2026-10-31' },
	];
	const selected = getPromotionForOrder(promos, 'AFFILIATE10', new Date('2026-10-15T19:00:00.000Z'), true);
	assert.equal(selected?.code, 'SITEWIDE27');
	assert.equal(selected?.discount, 27);
});

test('regular promo selection returns when the sitewide sale flag is disabled', () => {
	const promos: PromoCode[] = [
		{ code: 'AFFILIATE10', discount: 10, active: true },
		{ code: 'SITEWIDE27', discount: 27, active: true, endDate: '2026-10-31' },
	];
	assert.equal(getPromotionForOrder(promos, 'AFFILIATE10', new Date('2026-11-01T20:00:00.000Z'), false)?.code, 'AFFILIATE10');
});
