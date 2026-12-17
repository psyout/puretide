import type { Product } from '@/types/product';

export const ORAL_TABLET_SLUGS = ['bpc-157-oral-tablets', 'kpv-oral-tablets', 'slu-322'] as const;
export const ORAL_TABLET_CARD_IMAGE = '/add-on/oral-tablets.webp';
export const ORAL_TABLET_GROUP_TITLE = 'BPC/KPV/SLU-322 Oral Tablets';

export function getOralTabletCardImage(selectedProductImage: string, hasFormulaSelector: boolean) {
	return hasFormulaSelector ? ORAL_TABLET_CARD_IMAGE : selectedProductImage;
}

export function isOralTabletProduct(product: Product) {
	return ORAL_TABLET_SLUGS.some((slug) => slug === product.slug) || product.name.trim().toLowerCase() === ORAL_TABLET_GROUP_TITLE.toLowerCase();
}

export function getOralTabletFormulaLabel(name: string) {
	return name.replace(/\s+Oral Tablets$/i, '');
}

export function getOralTabletVariantTitle(label: string) {
	return `${getOralTabletFormulaLabel(label)} Oral Tablets`;
}

export function getOralTabletProducts(products: Product[]) {
	const groupedProduct = products.find((product) => isOralTabletProduct(product) && (product.variants?.length ?? 0) > 1);
	if (groupedProduct) return [groupedProduct];

	return ORAL_TABLET_SLUGS.flatMap((slug) => {
		const product = products.find((item) => item.slug === slug && ['published', 'stock-out'].includes(item.status ?? 'published'));
		return product ? [product] : [];
	});
}
