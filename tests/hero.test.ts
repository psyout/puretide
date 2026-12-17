import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Hero from '../components/Hero';

test('the homepage hero opens on the video with cream and quality slides available', () => {
	const previous = process.env.SALE_HERO_ENABLED;
	delete process.env.SALE_HERO_ENABLED;

	try {
		const markup = renderToStaticMarkup(createElement(Hero));
		assert.match(markup, /<video\b/);
		assert.match(markup, /The Pure Tide Promise:/);
		assert.match(markup, /aria-label="Go to slide 2"/);
		assert.match(markup, /aria-label="Go to slide 3"/);
		assert.match(markup, /hero-1\.webp/);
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
		assert.match(markup, /<h1[^>]*>Cyber Monday<\/h1>/);
		assert.match(markup, /<video\b/);
		assert.doesNotMatch(markup, /\/product\/ghk-cu-cream/);
	} finally {
		if (previous === undefined) delete process.env.SALE_HERO_ENABLED;
		else process.env.SALE_HERO_ENABLED = previous;
	}
});
