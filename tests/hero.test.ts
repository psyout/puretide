import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Hero from '../components/Hero';

test('the homepage hero opens on the video while the New Year slide is hidden', () => {
	const previous = process.env.NEW_YEAR_HERO_ENABLED;
	delete process.env.NEW_YEAR_HERO_ENABLED;

	try {
		const markup = renderToStaticMarkup(createElement(Hero));
		assert.match(markup, /<video\b/);
		assert.match(markup, /The Pure Tide Promise:/);
		assert.match(markup, /aria-label="Go to slide 2"/);
		assert.match(markup, /aria-label="Go to slide 3"/);
		assert.match(markup, /hero-1\.webp/);
		assert.ok(statSync('public/hero/ghk-cu-cream.webp').size > 0);
		assert.doesNotMatch(markup, /New Year, New You/);
		assert.doesNotMatch(markup, /href="\/product\/ghk-cu-cream"/);
		assert.doesNotMatch(markup, /<h1[^>]*>GHK-CU Copper Peptide Cream<\/h1>/i);
	} finally {
		if (previous === undefined) delete process.env.NEW_YEAR_HERO_ENABLED;
		else process.env.NEW_YEAR_HERO_ENABLED = previous;
	}
});

test('the New Year slide is ready without a product background image', () => {
	const previous = process.env.NEW_YEAR_HERO_ENABLED;
	const previousSale = process.env.SALE_HERO_ENABLED;
	process.env.NEW_YEAR_HERO_ENABLED = 'true';
	delete process.env.SALE_HERO_ENABLED;

	try {
		const markup = renderToStaticMarkup(createElement(Hero));
		assert.match(markup, /<h1[^>]*>New Year, New You<\/h1>/);
		assert.match(markup, /27% off site-wide/);
		assert.doesNotMatch(markup, /puretide-new-year-2027-hero\.(?:jpg|png)/);
		assert.doesNotMatch(markup, /\/product\/ghk-cu-cream/);
	} finally {
		if (previous === undefined) delete process.env.NEW_YEAR_HERO_ENABLED;
		else process.env.NEW_YEAR_HERO_ENABLED = previous;
		if (previousSale === undefined) delete process.env.SALE_HERO_ENABLED;
		else process.env.SALE_HERO_ENABLED = previousSale;
	}
});
