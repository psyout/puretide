import test from 'node:test';
import assert from 'node:assert/strict';
import { getOralTabletCardImage, ORAL_TABLET_CARD_IMAGE } from '../lib/oralTabletFamily';

test('uses the generic image for the grouped oral-tablet homepage card', () => {
	assert.equal(getOralTabletCardImage('/add-on/bpc-157-oral-tablets.webp', true), ORAL_TABLET_CARD_IMAGE);
	assert.equal(getOralTabletCardImage('/add-on/kpv-oral-tablets.webp', true), ORAL_TABLET_CARD_IMAGE);
});

test('preserves the actual image outside the grouped homepage card', () => {
	assert.equal(getOralTabletCardImage('/add-on/bpc-157-oral-tablets.webp', false), '/add-on/bpc-157-oral-tablets.webp');
});
