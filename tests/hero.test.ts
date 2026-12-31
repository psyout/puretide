import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Hero from '../components/Hero';

test('the homepage hero opens on the New Year slide with quality and cream slides available', () => {
	const previous = process.env.SALE_HERO_ENABLED;
	delete process.env.SALE_HERO_ENABLED;

	try {
		const markup = renderToStaticMarkup(createElement(Hero));
		assert.match(markup, /<h1[^>]*>New Year, New You<\/h1>/);
		assert.match(markup, /27% off site-wide/);
		assert.match(markup, /aria-label="Go to slide 2"/);
		assert.match(markup, /aria-label="Go to slide 3"/);
		assert.match(markup, /puretide-new-year-2027-hero\.jpg/);
		assert.ok(statSync('public/newsletter/puretide-new-year-2027-hero.jpg').size > 0);
		assert.ok(statSync('public/hero/ghk-cu-cream.webp').size > 0);
		assert.doesNotMatch(markup, /href="\/product\/ghk-cu-cream"/);
		assert.doesNotMatch(markup, /<h1[^>]*>GHK-CU Copper Peptide Cream<\/h1>/i);
	} finally {
		if (previous === undefined) delete process.env.SALE_HERO_ENABLED;
		else process.env.SALE_HERO_ENABLED = previous;
	}
});

test('enabling the sale hero still takes precedence over the cream promotion', () => {
	const previous = process.env.SALE_HERO_ENABLED;
	process.env.SALE_HERO_ENABLED = 'true';

	try {
		const markup = renderToStaticMarkup(createElement(Hero));
		assert.match(markup, /<h1[^>]*>New Year Sale<\/h1>/);
		assert.match(markup, /27% off sitewide/);
		assert.match(markup, /<video\b/);
		assert.doesNotMatch(markup, /\/product\/ghk-cu-cream/);
	} finally {
		if (previous === undefined) delete process.env.SALE_HERO_ENABLED;
		else process.env.SALE_HERO_ENABLED = previous;
	}
});
