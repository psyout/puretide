'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, CircleAlert, Eye, Loader2, ShoppingCart } from 'lucide-react';
import type { Product, PromoCode } from '@/types/product';
import { getSalePrice } from '@/lib/promo';
import { useCart } from '@/context/CartContext';
import { hasProductImage } from '@/lib/productImage';
import ProductImagePlaceholder from '@/components/ProductImagePlaceholder';
import { isProductVariantSellable } from '@/lib/productVariant';
import { getOralTabletCardImage, getOralTabletFormulaLabel, getOralTabletVariantTitle, isOralTabletProduct } from '@/lib/oralTabletFamily';

type ProductCardProps = {
	product: Product;
	formulaProducts?: Product[];
	onImageLoaded?: (productId: string) => void;
	automaticPromotion?: PromoCode | null;
	eagerImage?: boolean;
};

export default function ProductCard({ product: baseProduct, formulaProducts, onImageLoaded, automaticPromotion, eagerImage = false }: ProductCardProps) {
	const { addToCart } = useCart();
	const [selectedFormulaSlug, setSelectedFormulaSlug] = useState(baseProduct.slug);
	const product = formulaProducts?.find((item) => item.slug === selectedFormulaSlug) ?? baseProduct;
	const hasFormulaSelector = Boolean(formulaProducts && formulaProducts.length > 1);
	const hasReportedImageLoaded = useRef(false);
	const [justAdded, setJustAdded] = useState(false);
	const [isNavigating, setIsNavigating] = useState(false);
	const variants = product.variants ?? [];
	const hasVariants = variants.length > 1;
	const isOralTabletVariantProduct = isOralTabletProduct(product) && hasVariants;
	const showFormulaSelector = hasFormulaSelector || isOralTabletVariantProduct;
	const defaultVariant = hasVariants ? (variants.find(isProductVariantSellable) ?? variants[0]) : null;
	const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(defaultVariant?.key ?? null);
	const selectedVariant = variants.find((variant) => variant.key === selectedVariantKey) ?? defaultVariant;
	const displaySubtitle = selectedVariant?.subtitle ?? product.subtitle;
	const subtitleIsStrengthRange = hasVariants && /^\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g)\s*[–—-]\s*\d+(?:\.\d+)?\s*(?:mg|mcg|g)\s*$/i.test(displaySubtitle ?? '');
	const isSoldOut = selectedVariant ? !isProductVariantSellable(selectedVariant) : Number(product.stock) <= 0 || product.status === 'stock-out';
	const isLowStock = !isSoldOut && Number(selectedVariant?.stock ?? product.stock) < 10;
	const selectedPrice = selectedVariant?.price ?? product.price;
	const selectedProductImage = selectedVariant?.image || product.image;
	const cardImage = getOralTabletCardImage(selectedProductImage, isOralTabletProduct(product) || hasFormulaSelector);
	const productHref = `/product/${product.slug}${selectedVariant ? `?variant=${encodeURIComponent(selectedVariant.key)}` : ''}`;
	const saleDiscount = automaticPromotion?.discount ?? 0;

	const resetKey = `${product.id}:${defaultVariant?.key ?? ''}`;
	const [prevResetKey, setPrevResetKey] = useState(resetKey);
	if (prevResetKey !== resetKey) {
		setPrevResetKey(resetKey);
		setJustAdded(false);
		setSelectedVariantKey(defaultVariant?.key ?? null);
	}

	useEffect(() => {
		hasReportedImageLoaded.current = false;
	}, [resetKey]);

	useEffect(() => {
		if (!onImageLoaded || hasReportedImageLoaded.current || hasProductImage(cardImage)) return;
		onImageLoaded(product.id);
		hasReportedImageLoaded.current = true;
	}, [cardImage, onImageLoaded, product.id]);

	const reportImageLoaded = () => {
		if (!onImageLoaded || hasReportedImageLoaded.current) return;
		onImageLoaded(product.id);
		hasReportedImageLoaded.current = true;
	};

	const handleAdd = () => {
		if (isSoldOut || justAdded) return;
		if (selectedVariant) {
			addToCart({
				...product,
				name: isOralTabletVariantProduct ? getOralTabletVariantTitle(selectedVariant.label) : product.name,
				id: selectedVariant.key,
				price: selectedVariant.price,
				stock: selectedVariant.stock,
				mg: selectedVariant.label,
				image: selectedProductImage,
				subtitle: selectedVariant.subtitle ?? product.subtitle,
				zohoItemId: selectedVariant.zohoItemId,
				sku: selectedVariant.sku,
				cost: selectedVariant.cost,
			});
		} else {
			addToCart(product);
		}
		setJustAdded(true);
		window.setTimeout(() => setJustAdded(false), 1800);
	};

	const handleDetailsClick = (event: MouseEvent<HTMLAnchorElement>) => {
		if (isNavigating) {
			event.preventDefault();
			return;
		}

		setIsNavigating(true);
	};

	return (
		<article className='bento-card bento-card-interactive group relative isolate flex h-auto flex-col overflow-hidden lg:h-full'>
			<Link
				href={productHref}
				aria-label={`View ${product.name}`}
				className='absolute inset-0 z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-tidal-teal focus-visible:ring-offset-2'
			/>

			<div className='relative flex h-44 items-center justify-center overflow-hidden bg-[#f3f4f4] min-[400px]:h-auto min-[400px]:aspect-square min-[680px]:aspect-[4/3]'>
				{saleDiscount > 0 && (
					<span className='absolute right-2 top-2 z-20 rounded-full bg-deep-tidal-teal px-2 py-1 text-[10px] font-bold text-white sm:right-4 sm:top-4 sm:px-3 sm:py-1.5 sm:text-xs'>
						{saleDiscount}% OFF
					</span>
				)}
				{(isLowStock || isSoldOut) && (
					<span
						className={`absolute bottom-2 left-2 z-20 inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-semibold shadow-sm backdrop-blur-sm sm:bottom-4 sm:left-4 sm:gap-2 sm:px-3 sm:py-2 sm:text-xs ${
							isSoldOut ? 'bg-deep-tidal-teal-800/95 text-white' : 'bg-white/90 text-amber-700'
						}`}>
						<CircleAlert
							className='h-3.5 w-3.5 sm:h-4 sm:w-4'
							strokeWidth={2}
						/>
						{isSoldOut ? 'Sold out' : 'Low stock'}
					</span>
				)}
				{hasProductImage(cardImage) ? (
					<div className='relative h-[74%] w-[74%] min-[400px]:h-[64%] min-[400px]:w-[64%] min-[680px]:h-[78%]'>
						<Image
							src={cardImage}
							alt={product.name}
							fill
							sizes='(max-width: 640px) 42vw, (max-width: 1024px) 32vw, 16vw'
							unoptimized={cardImage.startsWith('http')}
							loading={eagerImage ? 'eager' : 'lazy'}
							className='object-contain'
							onLoad={reportImageLoaded}
							onError={reportImageLoaded}
						/>
					</div>
				) : (
					<ProductImagePlaceholder className='h-[74%] w-[74%] min-[400px]:h-[64%] min-[400px]:w-[64%] min-[680px]:h-[78%]' />
				)}
			</div>

			<div className='flex min-w-0 flex-col px-3 pb-3 pt-3 lg:min-h-[13rem] lg:flex-1 lg:px-4 lg:pb-4 lg:pt-4'>
				<div className='min-w-0'>
					<h3 className='line-clamp-2 text-[1.05rem] font-semibold leading-[1.25] text-deep-tidal-teal-700 transition-colors group-hover:text-deep-tidal-teal min-[400px]:text-[0.95rem] min-[680px]:text-base'>
						{product.name}
					</h3>
					{!showFormulaSelector && displaySubtitle && !subtitleIsStrengthRange && (
						<p className='mt-1 line-clamp-2 text-[0.75rem] font-medium leading-normal text-deep-tidal-teal-600 min-[400px]:text-[0.75rem] min-[680px]:text-[0.8rem]'>
							{displaySubtitle}
						</p>
					)}
					{showFormulaSelector && (
						<div className='relative z-20 mt-3'>
							<label
								htmlFor={`card-formula-${baseProduct.id}`}
								className='sr-only'>
								Select oral tablet formula
							</label>
							<select
								id={`card-formula-${baseProduct.id}`}
								value={isOralTabletVariantProduct ? (selectedVariant?.key ?? '') : product.slug}
								onChange={(event) => {
									if (isOralTabletVariantProduct) setSelectedVariantKey(event.target.value);
									else setSelectedFormulaSlug(event.target.value);
									setJustAdded(false);
								}}
								className='min-h-9 w-full rounded-lg border border-deep-tidal-teal/25 bg-white px-2 py-1.5 text-xs font-semibold text-deep-tidal-teal-800 outline-none focus:border-deep-tidal-teal focus:ring-2 focus:ring-deep-tidal-teal/20 sm:text-sm'>
								{isOralTabletVariantProduct
									? variants.map((variant) => (
											<option
												key={variant.key}
												value={variant.key}>
												{getOralTabletFormulaLabel(variant.label)}
											</option>
										))
									: formulaProducts?.map((formula) => (
											<option
												key={formula.id}
												value={formula.slug}>
												{getOralTabletFormulaLabel(formula.name)}
											</option>
										))}
							</select>
						</div>
					)}
					{hasVariants && !isOralTabletVariantProduct && (
						<fieldset className='relative z-20 mt-3 flex flex-wrap gap-2 pb-1'>
							<legend className='sr-only'>Select strength for {product.name}</legend>
							{variants.map((variant) => {
								const isSelected = selectedVariant?.key === variant.key;
								const isUnavailable = !isProductVariantSellable(variant);
								return (
									<label
										key={variant.key}
										className={`inline-flex min-h-8 min-w-[3.5rem] items-center justify-center rounded-full border px-2 text-xs font-semibold transition-colors focus-within:ring-2 focus-within:ring-deep-tidal-teal/40 ${isSelected ? 'border-deep-tidal-teal-700 bg-deep-tidal-teal-700 text-white' : 'border-deep-tidal-teal/25 bg-white text-deep-tidal-teal-800 hover:bg-eucalyptus-50'} ${isUnavailable ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
										<input
											type='radio'
											name={`card-strength-${product.id}`}
											value={variant.key}
											checked={isSelected}
											onChange={() => {
												setSelectedVariantKey(variant.key);
												setJustAdded(false);
											}}
											disabled={isUnavailable}
											className='sr-only'
										/>
										{variant.label}
										{isUnavailable && <span className='sr-only'> (sold out)</span>}
									</label>
								);
							})}
						</fieldset>
					)}
				</div>

				<div
					className={`${hasVariants ? 'min-h-4' : 'min-h-3'} flex-1`}
					aria-hidden='true'
				/>
				<div className='border-t border-deep-tidal-teal-800/15 pt-3'>
					<div className='flex flex-col items-start gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-4'>
						<div className='space-y-0.5'>
							{saleDiscount > 0 && <p className='text-xs text-deep-tidal-teal-500 line-through sm:text-sm'>${selectedPrice.toFixed(2)} CAD</p>}
							<p className={`text-[0.95rem] font-semibold leading-tight sm:text-[1.05rem] ${saleDiscount > 0 ? 'text-[#b42318]' : 'text-deep-tidal-teal-700'}`}>
								${getSalePrice(selectedPrice, saleDiscount).toFixed(2)} CAD
							</p>
						</div>
					</div>

					<div className='relative z-20 mt-3 grid grid-cols-[minmax(0,1fr)_2.5rem] gap-2 sm:mt-4 sm:grid-cols-[minmax(0,1fr)_3rem]'>
						<Link
							href={productHref}
							aria-label={`More details about ${product.name}`}
							onClick={handleDetailsClick}
							aria-disabled={isNavigating}
							className={`site-cta cta-secondary min-h-10 whitespace-nowrap px-2 py-2 text-sm normal-case tracking-normal sm:min-h-12 sm:px-4 ${isNavigating ? 'cursor-wait opacity-70' : ''}`}>
							{isNavigating ? (
								<Loader2
									className='h-4 w-4 animate-spin'
									aria-hidden='true'
								/>
							) : (
								<Eye className='hidden h-4 w-4 sm:block' />
							)}
							<span>More details</span>
						</Link>
						<button
							type='button'
							onClick={handleAdd}
							disabled={isSoldOut}
							aria-live='polite'
							aria-label={justAdded ? `${product.name} added to cart` : isSoldOut ? `${product.name} is unavailable` : `Add ${product.name} to cart`}
							className={`site-cta min-h-10 w-10 p-0 sm:min-h-12 sm:w-12 ${justAdded ? 'border-eucalyptus-500 bg-eucalyptus-500 text-white shadow-[0_0_0_3px_rgba(106,184,147,0.22)]' : 'cta-primary'}`}>
							{justAdded ? <Check className='h-4 w-4' /> : isSoldOut ? <Loader2 className='h-4 w-4' /> : <ShoppingCart className='h-4 w-4' />}
							<span className='sr-only'>{justAdded ? 'Added' : isSoldOut ? 'Unavailable' : 'Add to cart'}</span>
						</button>
					</div>
				</div>
			</div>
		</article>
	);
}
