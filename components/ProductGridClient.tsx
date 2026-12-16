'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Product } from '@/types/product';
import { useCart } from '@/context/CartContext';
import { getProductFilterCategory, isProductFilterCategory, PRODUCT_CATEGORY_EVENT, PRODUCT_FILTER_CATEGORIES, type ProductFilterCategory } from '@/lib/productCategories';
import ProductCard from './ProductCard';
import { getOralTabletProducts, isOralTabletProduct } from '@/lib/oralTabletFamily';

type ProductGridClientProps = {
	initialItems: Product[];
	stockUnavailable?: boolean;
};

export default function ProductGridClient({ initialItems, stockUnavailable = false }: ProductGridClientProps) {
	const { automaticPromotion } = useCart();
	const [selectedCategory, setSelectedCategory] = useState<ProductFilterCategory>('All');
	const [searchQuery, setSearchQuery] = useState('');
	const [items, setItems] = useState<Product[]>(initialItems);
	const [isLoading, setIsLoading] = useState(initialItems.length === 0);
	const [loadedImageIds, setLoadedImageIds] = useState<Set<string>>(new Set());
	const [imageGateExpired, setImageGateExpired] = useState(false);

	useEffect(() => {
		if (stockUnavailable) console.warn('[stock] Rendering the product grid without real-time inventory.');
	}, [stockUnavailable]);

	useEffect(() => {
		setItems(initialItems);
		setIsLoading(false);
	}, [initialItems]);

	useEffect(() => {
		const selectCategoryFromUrl = () => {
			const category = new URLSearchParams(window.location.search).get('category');
			if (isProductFilterCategory(category)) setSelectedCategory(category);
		};
		const handleCategorySelection = (event: Event) => {
			const category = (event as CustomEvent<{ category?: string }>).detail?.category ?? null;
			if (isProductFilterCategory(category)) setSelectedCategory(category);
		};

		selectCategoryFromUrl();
		window.addEventListener(PRODUCT_CATEGORY_EVENT, handleCategorySelection);
		return () => window.removeEventListener(PRODUCT_CATEGORY_EVENT, handleCategorySelection);
	}, []);

	const oralTabletProducts = useMemo(() => getOralTabletProducts(items), [items]);
	const visibleProducts = useMemo(() => {
		const query = searchQuery.trim().toLowerCase();
		const matchingProducts = items.filter((product) => {
			const matchesCategory = selectedCategory === 'All' || getProductFilterCategory(product.category) === selectedCategory;
			if (!matchesCategory) return false;
			if (!query) return true;
			return [product.name, product.subtitle, product.description, product.mg, product.category, ...(product.icons ?? [])]
				.filter(Boolean)
				.some((value) => String(value).toLowerCase().includes(query));
		});
		const firstMatchingTablet = matchingProducts.find(isOralTabletProduct);
		return matchingProducts.filter((product) => !isOralTabletProduct(product) || product.id === firstMatchingTablet?.id);
	}, [items, searchQuery, selectedCategory]);
	const expectedImageIds = useMemo(() => visibleProducts.map((product) => product.id), [visibleProducts]);
	const expectedImageIdsKey = expectedImageIds.join('|');

	useEffect(() => {
		setLoadedImageIds(new Set());
		setImageGateExpired(false);
	}, [expectedImageIdsKey]);

	useEffect(() => {
		if (expectedImageIds.length === 0) return;
		const timeout = window.setTimeout(() => setImageGateExpired(true), 2500);
		return () => window.clearTimeout(timeout);
	}, [expectedImageIds.length, expectedImageIdsKey]);

	const handleImageLoaded = useCallback((productId: string) => {
		setLoadedImageIds((current) => {
			if (current.has(productId)) return current;
			const next = new Set(current);
			next.add(productId);
			return next;
		});
	}, []);

	const allImagesLoaded = expectedImageIds.length === 0 || expectedImageIds.every((id) => loadedImageIds.has(id));
	const showSkeleton = isLoading || (visibleProducts.length > 0 && !imageGateExpired && !allImagesLoaded);
	const skeletonCount = visibleProducts.length || initialItems.length || 6;

	return (
		<section
			id='products'
			aria-labelledby='alternative-products-title'
			className='relative left-1/2 right-1/2 w-screen -mx-[50vw] overflow-hidden py-16 scroll-mt-10 sm:py-24 lg:py-28'
			style={{
				backgroundColor: 'var(--color-primary, #f5f7f8)',
				backgroundImage: 'linear-gradient(#dde8ed 1px, transparent 1px), linear-gradient(90deg, #dde8ed 1px, transparent 1px)',
				backgroundSize: '32px 32px',
			}}>
			<div
				aria-hidden='true'
				className='absolute left-0 top-0 h-px w-full bg-gradient-to-r from-transparent via-deep-tidal-teal-800/20 to-transparent'
			/>
			<div
				aria-hidden='true'
				className='absolute -left-48 top-40 h-96 w-96 rounded-full bg-eucalyptus/15 blur-3xl'
			/>
			<div
				aria-hidden='true'
				className='absolute -right-48 bottom-20 h-96 w-96 rounded-full bg-deep-tidal-teal-100/40 blur-3xl'
			/>

			<div className='relative mx-auto max-w-6xl px-6'>
				<header>
					<h2
						id='alternative-products-title'
						className='text-sm font-bold uppercase tracking-[0.24em] text-deep-tidal-teal-600'>
						The collection
					</h2>
				</header>

				<div className='pb-10 pt-7 sm:pb-12 sm:pt-8 lg:pb-9 lg:pt-9'>
					<div className='flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between'>
						<div className='relative order-2 w-full lg:order-2 lg:max-w-[20rem]'>
							<label
								htmlFor='product-search'
								className='sr-only'>
								Search products
							</label>
							<Search
								className='pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-deep-tidal-teal-500'
								aria-hidden='true'
							/>
							<input
								id='product-search'
								type='search'
								value={searchQuery}
								onChange={(event) => setSearchQuery(event.target.value)}
								placeholder='Search products'
								autoComplete='off'
								className='h-12 w-full rounded-full border border-deep-tidal-teal-800/15 bg-white/85 py-2 pl-11 pr-11 text-base font-medium text-deep-tidal-teal-900 shadow-sm outline-none transition placeholder:text-deep-tidal-teal-500 focus:border-deep-tidal-teal/45 focus:ring-4 focus:ring-deep-tidal-teal/10 lg:h-11 lg:text-sm'
							/>
							{searchQuery && (
								<button
									type='button'
									onClick={() => setSearchQuery('')}
									aria-label='Clear product search'
									className='absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-deep-tidal-teal-500 transition hover:bg-deep-tidal-teal/10 hover:text-deep-tidal-teal-800'>
									<X className='h-4 w-4' />
								</button>
							)}
						</div>

						<div className='order-1 min-w-0 lg:order-1 lg:flex-1'>
							<div
								className='scrollbar-hide -mx-6 flex gap-2 overflow-x-auto px-6 pb-1 lg:mx-0 lg:justify-start lg:px-0'
								role='group'
								aria-label='Filter products by category'>
								{PRODUCT_FILTER_CATEGORIES.map((category) => {
									const selected = category === selectedCategory;
									return (
										<button
											key={category}
											type='button'
											onClick={() => setSelectedCategory(category)}
											aria-pressed={selected}
											className={`shrink-0 rounded-full border px-4 py-2.5 text-sm font-semibold transition lg:px-3.5 lg:py-2 ${selected ? 'border-deep-tidal-teal bg-deep-tidal-teal text-white shadow-sm' : 'border-deep-tidal-teal-800/10 bg-white/65 text-deep-tidal-teal-700 hover:border-deep-tidal-teal/35 hover:bg-white'}`}>
											{category}
										</button>
									);
								})}
							</div>
						</div>
					</div>
				</div>

				<div
					id='product-collection'
						aria-busy={showSkeleton}
					className='relative scroll-mt-28'>
					{showSkeleton && (
						<div className='grid grid-cols-1 items-start gap-3 min-[400px]:grid-cols-2 min-[400px]:gap-5 min-[680px]:grid-cols-3 lg:items-stretch lg:gap-6 xl:grid-cols-4'>
							{Array.from({ length: skeletonCount }).map((_, index) => (
								<div
									key={index}
									className='bento-card animate-pulse overflow-hidden'>
									<div className='h-44 bg-[#f3f4f4] min-[400px]:h-auto min-[400px]:aspect-square min-[680px]:aspect-[4/3]' />
									<div className='flex flex-col gap-3 px-3 pb-3 pt-4 sm:gap-4 sm:px-5 sm:pb-5 sm:pt-5 lg:min-h-[15rem] lg:px-6 lg:pb-6 lg:pt-7'>
										<div className='h-5 w-3/4 rounded bg-deep-tidal-teal/10 sm:h-7 sm:w-2/3' />
										<div className='h-3 w-1/2 rounded bg-deep-tidal-teal/10 sm:h-4' />
										<div className='mt-auto h-10 rounded-lg bg-deep-tidal-teal/10 sm:h-12' />
									</div>
								</div>
							))}
						</div>
					)}

					{visibleProducts.length > 0 ? (
						<div
							className={`grid grid-cols-1 items-start gap-3 transition-opacity duration-300 min-[400px]:grid-cols-2 min-[400px]:gap-5 min-[680px]:grid-cols-3 lg:items-stretch lg:gap-6 xl:grid-cols-4 ${showSkeleton ? 'pointer-events-none absolute inset-0 opacity-0' : 'opacity-100'}`}
								aria-hidden={showSkeleton}
								inert={showSkeleton}>
							{visibleProducts.map((product) => (
								<div
									key={product.id}
									className='self-start lg:h-full lg:self-stretch'>
									<ProductCard
										product={product}
										formulaProducts={isOralTabletProduct(product) ? oralTabletProducts : undefined}
										onImageLoaded={handleImageLoaded}
										automaticPromotion={automaticPromotion}
									/>
								</div>
							))}
						</div>
					) : isLoading ? null : (
						<div className='rounded-[1.75rem] border border-dashed border-deep-tidal-teal-800/20 bg-white/60 px-6 py-16 text-center'>
							<p className='text-lg font-bold text-deep-tidal-teal-800'>No products match your filters.</p>
							<button
								type='button'
								onClick={() => {
									setSelectedCategory('All');
									setSearchQuery('');
								}}
								className='mt-3 text-sm font-bold text-deep-tidal-teal underline underline-offset-4'>
								Clear filters
							</button>
						</div>
					)}
				</div>
			</div>
		</section>
	);
}
