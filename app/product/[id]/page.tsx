import { notFound, redirect } from 'next/navigation';
import { products as fallbackProducts } from '@/lib/products';
import { readProducts } from '@/lib/productCatalog';
import StoreBreadcrumb from '@/components/StoreBreadcrumb';
import type { Product } from '@/types/product';
import PromoBannerWrapper from '@/components/PromoBannerWrapper';
import ProductDetailClient from '@/components/ProductDetailClient';
import fs from 'fs';
import path from 'path';
import { resolveProductCoaFile } from '@/lib/productCoa';
import { getProductFilterCategory } from '@/lib/productCategories';
import { getCachedProducts } from '@/lib/sheetCache';
import type { Metadata } from 'next';
import { isNewsletterOfferEnabled } from '@/lib/promoBannerConfig';
import { getOralTabletProducts, isOralTabletProduct } from '@/lib/oralTabletFamily';

type ProductPageProps = {
	params: Promise<{ id: string }>;
	searchParams?: Promise<{ variant?: string | string[]; formula?: string | string[] }>;
};

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
	const { id } = await params;
	let items = fallbackProducts;
	try {
		items = await getCachedProducts();
	} catch {
		// A descriptive title is still available from the local catalog.
	}
	const product = items.find((item) => item.slug === id || item.id === id) ?? fallbackProducts.find((item) => item.slug === id || item.id === id);
	return {
		title: product ? `${product.name} | Pure Tide` : 'Product | Pure Tide',
		description: product?.description ?? 'Pure Tide research products',
	};
}

export default async function ProductPage({ params, searchParams }: ProductPageProps) {
	let items: Product[] = fallbackProducts;
	let stockUnavailable = false;
	try {
		items = await readProducts();
	} catch (error) {
		console.warn('ProductPage: Using fallback products due to catalog error:', error);
		items = fallbackProducts;
		stockUnavailable = true;
	}

	const slug = (await params).id;
	const resolvedSearchParams = await searchParams;
	const selectedVariant = resolvedSearchParams?.variant;
	const product = items.find((item) => item.slug === slug || item.id === slug);

	if (!product && (slug === 'kpv-oral-tablets' || slug === 'slu-322')) {
		const oralTabletGroup = items.find((item) => isOralTabletProduct(item));
		const formulaTerm = slug === 'kpv-oral-tablets' ? 'kpv' : 'slu-322';
		const matchingFormula = oralTabletGroup?.variants?.find((variant) => variant.label.toLowerCase().includes(formulaTerm));
		if (oralTabletGroup && matchingFormula) {
			redirect(`/product/${oralTabletGroup.slug}?variant=${encodeURIComponent(matchingFormula.key)}`);
		}
	}

	if (!product || !['published', 'stock-out'].includes(product.status ?? 'published')) {
		notFound();
	}

	// The spreadsheet explicitly selects the COA. Never infer it from the slug:
	// products with similar slugs may require different certificates.
	const coaDir = path.join(process.cwd(), 'public', 'coa');
	const coaFiles = fs.readdirSync(coaDir).filter((file) => file.endsWith('.pdf'));
	const matchingCoaFile = resolveProductCoaFile(product.coaFile, coaFiles);
	const matchingVariantCoaFiles = Object.fromEntries(
		(product.variants ?? []).map((variant) => [variant.key, resolveProductCoaFile(variant.coaFile, coaFiles)]),
	);
	const relatedProducts = items
		.filter((item) => item.id !== product.id && item.slug !== product.slug && item.category === product.category && ['published', 'stock-out'].includes(item.status ?? 'published') && !(isOralTabletProduct(product) && isOralTabletProduct(item)))
		.slice(0, 4);
	const formulaProducts = isOralTabletProduct(product) ? getOralTabletProducts(items) : [];

	const promoBannerEnabled = String(process.env.NEXT_PUBLIC_PROMO_BANNER_ENABLED ?? '').toLowerCase() === 'true';
	const breadcrumbCategory = product.category ? getProductFilterCategory(product.category) : null;
	const breadcrumbItems = [
		{ label: 'Shop', href: '/#products' },
		...(breadcrumbCategory ? [{ label: breadcrumbCategory, href: `/?category=${encodeURIComponent(breadcrumbCategory)}#products` }] : []),
		{ label: product.name },
	];

	return (
		<div className='min-h-screen'>
			<PromoBannerWrapper
				enabled={promoBannerEnabled}
				newsletterOfferEnabled={isNewsletterOfferEnabled()}
				message={process.env.NEXT_PUBLIC_PROMO_BANNER_MESSAGE}
				cta={process.env.NEXT_PUBLIC_PROMO_BANNER_CTA}
			/>
			<main id='main-content' tabIndex={-1} className='mx-auto max-w-6xl px-6 pb-10 pt-32 sm:px-6'>
				<StoreBreadcrumb items={breadcrumbItems} />

				<div>
					<ProductDetailClient
						key={product.id}
						product={product}
						formulaProducts={formulaProducts.map(({ slug, name }) => ({ slug, name }))}
						initialFormulaSelected={resolvedSearchParams?.formula === 'selected'}
						initialVariantKey={typeof selectedVariant === 'string' ? selectedVariant : undefined}
						description={product.description}
						details={product.details}
						matchingCoaFile={matchingCoaFile || ''}
						matchingVariantCoaFiles={matchingVariantCoaFiles}
						stockUnavailable={stockUnavailable}
						relatedProducts={relatedProducts}
					/>
				</div>
			</main>
		</div>
	);
}
