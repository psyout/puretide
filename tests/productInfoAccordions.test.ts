import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ProductInfoAccordions from '../components/ProductInfoAccordions';

test('shows Ingredients only when Zoho provides nonblank content', () => {
	const withIngredients = renderToStaticMarkup(createElement(ProductInfoAccordions, {
		details: 'Cream details',
		ingredients: 'GHK-Cu Copper Peptide 200 mg / reported 10%*\nVitamin E Approx. 1–1.45%',
		freeShippingThreshold: 300,
	}));
	const withoutIngredients = renderToStaticMarkup(createElement(ProductInfoAccordions, {
		details: 'Cream details',
		ingredients: '  \n  ',
		freeShippingThreshold: 300,
	}));

	assert.match(withIngredients, />Ingredients</);
	assert.match(withIngredients, /<dt[^>]*>GHK-Cu Copper Peptide<\/dt><dd[^>]*>200 mg \/ reported 10%\*<\/dd>/);
	assert.match(withIngredients, /<dt[^>]*>Vitamin E<\/dt><dd[^>]*>Approx\. 1–1\.45%<\/dd>/);
	assert.doesNotMatch(withoutIngredients, />Ingredients</);
});

test('keeps the research notice on research products and omits it for topical skincare', () => {
	const research = renderToStaticMarkup(createElement(ProductInfoAccordions, { freeShippingThreshold: 300 }));
	const skincare = renderToStaticMarkup(createElement(ProductInfoAccordions, {
		freeShippingThreshold: 300,
		researchUseOnly: false,
	}));

	assert.match(research, />Research use only</);
	assert.doesNotMatch(skincare, /Research use only|bench-research/);
});
