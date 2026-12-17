'use client';

import { useEffect, useMemo, useState } from 'react';
import { useCart } from '@/context/CartContext';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { hasProductImage } from '@/lib/productImage';
import ProductImagePlaceholder from '@/components/ProductImagePlaceholder';
import { Lock, AlertCircle, PackageCheck, ShieldCheck, Trash2 } from 'lucide-react';
import CrossSellSection from './CrossSellSection';
import FreeShippingProgress from './FreeShippingProgress';
import CartItemDetails from './CartItemDetails';
import type { Product } from '@/types/product';
import { buildCartStockMap, hasInvalidCartQuantity, resolveCartItemStock } from '@/lib/cartStock';
import { readStoredCartPromo, storeCartPromo } from '@/lib/cartPromo';
import { AUTOMATIC_SITEWIDE_PROMO_CODE, getPromoDiscountForItem, getPromoDiscountAmount, getSalePrice } from '@/lib/promo';
import StoreBreadcrumb from './StoreBreadcrumb';
import { getProductDisplayName } from '@/lib/productVariant';

type CartClientProps = {
	products: Product[];
	stockUnavailable: boolean;
};

export default function CartClient({ products, stockUnavailable }: CartClientProps) {
	const { cartItems, removeFromCart, updateQuantity, getTotal, getItemPrice, automaticPromotion: scheduledPromotion } = useCart();
	const router = useRouter();
	const total = getTotal();
	const rawTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
	const totalSavings = cartItems.reduce((sum, item) => sum + Math.max(0, item.price - getItemPrice(item)) * item.quantity, 0);
	const [showPromoInput, setShowPromoInput] = useState(true);
	const [promoCode, setPromoCode] = useState(scheduledPromotion?.code ?? '');
	const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(scheduledPromotion?.code ?? null);
	const [appliedDiscount, setAppliedDiscount] = useState(scheduledPromotion?.discount ?? 0);
	const [appliedFreeShipping, setAppliedFreeShipping] = useState(scheduledPromotion?.freeShipping ?? false);
	const [appliedProductIds, setAppliedProductIds] = useState<string[]>(scheduledPromotion?.productIds ?? []);
	const [appliedProductDiscounts, setAppliedProductDiscounts] = useState<Record<string, number>>(scheduledPromotion?.productDiscounts ?? {});
	const [promoError, setPromoError] = useState<string | null>(null);
	const [isVerifyingPromo, setIsVerifyingPromo] = useState(false);
	const promoApplied = appliedPromoCode != null && (appliedDiscount > 0 || appliedFreeShipping);
	const summarySubtotal = promoApplied ? rawTotal : total;
	const activePromo = { code: appliedPromoCode ?? '', discount: appliedDiscount, active: true, productIds: appliedProductIds, productDiscounts: appliedProductDiscounts };
	const promoDiscountAmount = promoApplied ? getPromoDiscountAmount(activePromo, cartItems) : 0;
	const summaryTotal = Number((summarySubtotal - promoDiscountAmount).toFixed(2));
	const getDisplayedItemPrice = (item: (typeof cartItems)[0]) => {
		const rate = getPromoDiscountForItem(activePromo, item.id);
		return promoApplied ? (rate > 0 ? getSalePrice(item.price, rate) : item.price) : getItemPrice(item);
	};

	useEffect(() => {
		if (scheduledPromotion) {
			setPromoCode(scheduledPromotion.code);
			setAppliedPromoCode(scheduledPromotion.code);
			setAppliedDiscount(scheduledPromotion.discount);
			setAppliedFreeShipping(Boolean(scheduledPromotion.freeShipping));
			setAppliedProductIds(scheduledPromotion.productIds ?? []);
			setAppliedProductDiscounts(scheduledPromotion.productDiscounts ?? {});
			storeCartPromo({
				code: scheduledPromotion.code,
				discount: scheduledPromotion.discount,
				freeShipping: Boolean(scheduledPromotion.freeShipping),
				productIds: scheduledPromotion.productIds ?? [],
				productDiscounts: scheduledPromotion.productDiscounts ?? {},
			});
			return;
		}
		const storedPromo = readStoredCartPromo();
		if (!storedPromo) {
			return;
		}
		if (storedPromo.code === AUTOMATIC_SITEWIDE_PROMO_CODE && !scheduledPromotion) {
			storeCartPromo(null);
			return;
		}
		setPromoCode(storedPromo.code);
		setAppliedPromoCode(storedPromo.code);
		setAppliedDiscount(storedPromo.discount);
		setAppliedFreeShipping(storedPromo.freeShipping);
		setAppliedProductIds(storedPromo.productIds ?? []);
		setAppliedProductDiscounts(storedPromo.productDiscounts ?? {});
		setShowPromoInput(true);
	}, [scheduledPromotion]);

	useEffect(() => {
		if (scheduledPromotion || appliedPromoCode !== AUTOMATIC_SITEWIDE_PROMO_CODE) return;
		setPromoCode('');
		setAppliedPromoCode(null);
		setAppliedDiscount(0);
		setAppliedFreeShipping(false);
		setAppliedProductIds([]);
		setAppliedProductDiscounts({});
		storeCartPromo(null);
	}, [appliedPromoCode, scheduledPromotion]);

	const handleApplyPromo = async () => {
		if (scheduledPromotion) return;
		if (!promoCode.trim()) return;
		setIsVerifyingPromo(true);
		setPromoError(null);
		try {
			const normalizedCode = promoCode.trim().toUpperCase();
			const response = await fetch('/api/promo/verify', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ code: normalizedCode, subtotal: rawTotal, cartItems: cartItems.map(({ id, price, quantity }) => ({ id, price, quantity })) }),
			});
			const data = (await response.json()) as { ok?: boolean; discount?: number; freeShipping?: boolean; productIds?: string[]; productDiscounts?: Record<string, number>; error?: string };
			if (!data.ok) {
				setPromoError(data.error || 'Invalid code');
				setAppliedPromoCode(null);
				setAppliedDiscount(0);
				setAppliedFreeShipping(false);
				setAppliedProductIds([]);
				setAppliedProductDiscounts({});
				storeCartPromo(null);
				return;
			}
			const discount = Number(data.discount ?? 0);
			const freeShipping = Boolean(data.freeShipping);
			const productIds = Array.isArray(data.productIds) ? data.productIds.map(String) : [];
			const productDiscounts = data.productDiscounts ?? {};
			setPromoCode(normalizedCode);
			setAppliedPromoCode(normalizedCode);
			setAppliedDiscount(discount);
			setAppliedFreeShipping(freeShipping);
			setAppliedProductIds(productIds);
			setAppliedProductDiscounts(productDiscounts);
			storeCartPromo({ code: normalizedCode, discount, freeShipping, productIds, productDiscounts });
		} catch {
			setPromoError('Failed to verify code');
			setAppliedPromoCode(null);
			setAppliedDiscount(0);
			setAppliedFreeShipping(false);
			setAppliedProductIds([]);
			setAppliedProductDiscounts({});
			storeCartPromo(null);
		} finally {
			setIsVerifyingPromo(false);
		}
	};

	const handleClearPromo = () => {
		if (scheduledPromotion) return;
		setPromoCode('');
		setAppliedPromoCode(null);
		setAppliedDiscount(0);
		setAppliedFreeShipping(false);
		setAppliedProductIds([]);
		setAppliedProductDiscounts({});
		setPromoError(null);
		storeCartPromo(null);
	};

	// Create a map of product stock for quick lookup
	const productStockMap = useMemo(() => buildCartStockMap(products), [products]);

	// Check if any cart item has invalid quantity (exceeds available stock)
	const hasCartInvalidQuantity = hasInvalidCartQuantity(productStockMap, cartItems, stockUnavailable);

	if (cartItems.length === 0) {
		return (
			<main id='main-content' tabIndex={-1} className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
				<div className='max-w-6xl mx-auto px-6 pt-32 pb-24'>
					<StoreBreadcrumb items={[{ label: 'Shop', href: '/#products' }, { label: 'Cart' }]} />
					<div className='text-center py-20'>
						<div className='mb-4 flex justify-center'>
							<svg
								className='w-16 h-16 text-deep-tidal-teal'
								fill='none'
								stroke='currentColor'
								viewBox='0 0 24 24'>
								<path
									strokeLinecap='round'
									strokeLinejoin='round'
									strokeWidth={1.5}
									d='M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z'
								/>
							</svg>
						</div>
						<h1 className='text-3xl font-bold mb-4 text-deep-tidal-teal-800'>Your cart is empty</h1>
						<p className='text-deep-tidal-teal-700 mb-8'>Start shopping to add items to your cart</p>
						<Link
							href='/'
							className='site-cta cta-primary'>
							Browse Products
						</Link>
					</div>
				</div>
			</main>
		);
	}

	return (
		<main id='main-content' tabIndex={-1} className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
			<div className='max-w-6xl mx-auto px-6 pt-32 pb-24'>
				<StoreBreadcrumb items={[{ label: 'Shop', href: '/#products' }, { label: 'Cart' }]} />
				<h1 className='text-[1.75rem] font-bold mb-6 text-deep-tidal-teal-800'>Your Cart</h1>

				<div className='cart-layout grid grid-cols-1 gap-8 lg:grid-cols-3'>
					<div className='min-w-0 lg:col-span-2'>
						{/* Free Shipping Progress Bar */}
						<FreeShippingProgress subtotal={total} />

						<div className='bento-card p-5'>
							{cartItems.map((item, index) => {
								const liveStock = resolveCartItemStock(productStockMap, item);
								const storedStock = Number(item.stock) || 0;
								const availableStock = stockUnavailable ? storedStock : (liveStock ?? storedStock);
								const isOutOfStock = availableStock <= 0;
								const isLowStock = availableStock > 0 && availableStock <= 3;
								const isAtStockLimit = item.quantity >= availableStock;
								const hasInvalidQuantity = item.quantity > availableStock;
								const displayedItemPrice = getDisplayedItemPrice(item);
								const isDiscounted = displayedItemPrice < item.price;
								const savings = item.price - displayedItemPrice;
								const itemDisplayName = getProductDisplayName(item.name, item.mg, item.id !== item.slug);

								return (
									<div
										key={item.id}
										className={`flex flex-col gap-3 md:gap-4 ${index < cartItems.length - 1 ? 'pb-4 md:pb-6 mb-4 md:mb-6 border-b border-deep-tidal-teal/10' : ''}`}>
										{/* Mobile: Product Overview (Image + Info side by side) */}
										<div className='cart-item-mobile md:hidden flex gap-3 mb-2 items-start'>
											{/* Product Image */}
											<Link
												href={`/product/${item.slug || item.id}`}
												className='flex-shrink-0 w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center rounded-lg bg-deep-tidal-teal/5 hover:opacity-90 transition-opacity'
												aria-label={`View ${item.name} details`}>
												{hasProductImage(item.image) ? (
													<Image
														src={item.image}
														alt={item.name}
														width={96}
														height={96}
														unoptimized={item.image.startsWith('http')}
														className='max-h-16 max-w-16 sm:max-h-20 sm:max-w-20 w-auto h-auto object-contain'
														priority
													/>
												) : (
													<ProductImagePlaceholder className='max-h-16 max-w-16 sm:max-h-20 sm:max-w-20' />
												)}
											</Link>

											{/* Product Info */}
											<div className='flex-1 min-w-0 flex flex-col'>
												{/* Product Name */}
												<h2 className='text-md sm:text-base font-semibold text-deep-tidal-teal-800 mb-0.5 line-clamp-2 leading-tight'>{itemDisplayName}</h2>
												{/* Stock Status */}
												{isOutOfStock ? (
													<div className='flex items-center gap-1.5 text-xs text-red-600 font-medium mb-1.5'>
														<span className='w-1.5 h-1.5 rounded-full bg-red-500' />
														<span>Out of Stock</span>
													</div>
												) : isLowStock ? (
													<div className='flex items-center gap-1.5 text-xs text-yellow-800 font-medium mb-1.5'>
														<span className='w-1.5 h-1.5 rounded-full bg-yellow-500' />
														<span>Low Stock</span>
													</div>
												) : (
													<div className='flex items-center gap-1.5 text-xs text-green-800 font-medium mb-1.5'>
														<span className='w-1.5 h-1.5 rounded-full bg-green-500' />
														<span>In Stock</span>
													</div>
												)}

												{/* Pricing */}
												<div className='flex items-baseline gap-2 mb-1'>
													<p className={`text-base sm:text-lg font-bold ${promoApplied && appliedDiscount > 0 ? 'text-[#b42318]' : 'text-deep-tidal-teal'}`}>
														${displayedItemPrice.toFixed(2)}
													</p>
													{isDiscounted && <p className='text-xs text-deep-tidal-teal-600 line-through'>${item.price.toFixed(2)}</p>}
												</div>
												{isDiscounted && (
													<span className='inline-block w-fit text-xs font-medium bg-eucalyptus/50 text-deep-tidal-teal-600 px-2 py-0.5 rounded'>
														You save ${savings.toFixed(2)}
													</span>
												)}
											</div>
										</div>

										{/* Mobile: Quantity and Remove Row */}
										<div className='cart-item-mobile md:hidden flex items-center justify-start gap-3 mb-2'>
											<div className='inline-flex items-center border border-deep-tidal-teal/20 rounded-lg overflow-hidden bg-white'>
												<button
													onClick={item.quantity === 1 ? () => removeFromCart(item.id) : () => updateQuantity(item.id, item.quantity - 1, availableStock)}
													className='p-1.5 text-deep-tidal-teal-800 hover:bg-deep-tidal-teal/10 transition-colors'
													aria-label={item.quantity === 1 ? `Decrease ${itemDisplayName} quantity to zero and remove from cart` : `Decrease ${itemDisplayName} quantity`}>
													<span className='w-4 h-4 flex items-center justify-center text-base font-medium'>−</span>
												</button>
												<span className='w-12 px-2 py-1 text-center text-deep-tidal-teal-800 border-x border-deep-tidal-teal/10 font-medium text-sm'>
													{item.quantity}
												</span>
												<button
													onClick={() => updateQuantity(item.id, item.quantity + 1, availableStock)}
													className={`p-1.5 text-deep-tidal-teal-800 hover:bg-deep-tidal-teal/10 transition-colors ${isAtStockLimit || isOutOfStock ? 'opacity-50 cursor-not-allowed' : ''}`}
												aria-label={`Increase ${itemDisplayName} quantity`}
													disabled={isAtStockLimit || isOutOfStock}>
													<span className='w-4 h-4 flex items-center justify-center text-base font-medium'>+</span>
												</button>
											</div>
											<button
												type='button'
												onClick={() => removeFromCart(item.id)}
												aria-label={`Remove ${item.name} from cart`}
												className='rounded-md p-2 text-deep-tidal-teal-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50'>
												<Trash2 className='h-4 w-4' />
											</button>
										</div>

										{/* Mobile: Invalid quantity warning */}
										{hasInvalidQuantity && (
											<div className='cart-item-mobile md:hidden mt-2 flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2'>
												<AlertCircle className='w-3.5 h-3.5 flex-shrink-0' />
												<span>
													Only {availableStock} {availableStock === 1 ? 'unit is' : 'units are'} currently available. Please update your quantity.
												</span>
											</div>
										)}

										{/* Desktop: Main Row - Image | Info | Pricing */}
										<div className='cart-item-desktop hidden md:grid md:grid-cols-[9rem_minmax(0,1fr)_9rem] gap-6 items-start'>
											{/* Desktop: Left Section - Product Image */}
											<Link
												href={`/product/${item.slug || item.id}`}
												className='flex flex-shrink-0 w-36 h-36 items-center justify-center rounded-lg bg-deep-tidal-teal/5 hover:opacity-90 transition-opacity'
												aria-label={`View ${item.name} details`}>
												{hasProductImage(item.image) ? (
													<Image
														src={item.image}
														alt={item.name}
														width={128}
														height={128}
														unoptimized={item.image.startsWith('http')}
														className='max-h-32 max-w-32 w-auto h-auto object-contain'
														priority
													/>
												) : (
													<ProductImagePlaceholder className='max-h-32 max-w-32' />
												)}
											</Link>

											{/* Desktop: Center Section - Product Information */}
											<div className='flex-1 min-w-0 flex flex-col'>
												<h2 className='text-lg font-semibold text-deep-tidal-teal-800 mb-2'>{itemDisplayName}</h2>
												{/* Stock Status */}
												{isOutOfStock ? (
													<div className='flex items-center gap-2 text-[0.8125rem] text-red-600 font-medium mb-3'>
														<span className='w-2 h-2 rounded-full bg-red-500' />
														<span>Out of Stock</span>
													</div>
												) : isLowStock ? (
													<div className='flex items-center gap-2 text-[0.8125rem] text-yellow-800 font-medium mb-3'>
														<span className='w-2 h-2 rounded-full bg-yellow-500' />
														<span>Low Stock</span>
													</div>
												) : (
													<div className='flex items-center gap-2 text-[0.8125rem] text-green-800 font-medium mb-3'>
														<span className='w-2 h-2 rounded-full bg-green-500' />
														<span>In Stock</span>
													</div>
												)}

												{/* Quantity Controls on single row */}
												<div className='flex items-center gap-2 mb-3'>
													<div className='inline-flex items-center border border-deep-tidal-teal/20 rounded-lg overflow-hidden bg-white'>
														<button
															onClick={
																item.quantity === 1 ? () => removeFromCart(item.id) : () => updateQuantity(item.id, item.quantity - 1, availableStock)
															}
															className='p-1.5 text-deep-tidal-teal-800 hover:bg-deep-tidal-teal/10 transition-colors'
															aria-label={item.quantity === 1 ? `Decrease ${itemDisplayName} quantity to zero and remove from cart` : `Decrease ${itemDisplayName} quantity`}>
															<span className='w-4 h-4 flex items-center justify-center text-base font-medium'>−</span>
														</button>
														<span className='w-12 px-2 py-1 text-center text-deep-tidal-teal-800 border-x border-deep-tidal-teal/10 font-medium text-sm'>
															{item.quantity}
														</span>
														<button
															onClick={() => updateQuantity(item.id, item.quantity + 1, availableStock)}
															className={`p-1.5 text-deep-tidal-teal-800 hover:bg-deep-tidal-teal/10 transition-colors ${isAtStockLimit || isOutOfStock ? 'opacity-50 cursor-not-allowed' : ''}`}
													aria-label={`Increase ${itemDisplayName} quantity`}
															disabled={isAtStockLimit || isOutOfStock}>
															<span className='w-4 h-4 flex items-center justify-center text-base font-medium'>+</span>
														</button>
													</div>
													<button
														type='button'
														onClick={() => removeFromCart(item.id)}
														aria-label={`Remove ${item.name} from cart`}
														className='rounded-md p-2 text-deep-tidal-teal-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50'>
														<Trash2 className='h-4 w-4' />
													</button>
												</div>

												{/* Product Details: Desktop/Tablet only, collapsed by default */}
												<div className='border-t border-deep-tidal-teal/10 pt-3 hidden'>
													<CartItemDetails
														description={item.description}
														details={item.details}
													/>
												</div>

												{/* Invalid quantity warning */}
												{hasInvalidQuantity && (
													<div className='mt-2 flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-2'>
														<AlertCircle className='w-4 h-4 flex-shrink-0' />
														<span>
															Only {availableStock} {availableStock === 1 ? 'unit is' : 'units are'} currently available. Please update your quantity.
														</span>
													</div>
												)}
											</div>

											{/* Price is its own grid column so discount details never push product information down. */}
											<div className='flex min-w-0 flex-col items-end justify-start text-right'>
												<p className={`text-lg font-bold mb-1 ${promoApplied && appliedDiscount > 0 ? 'text-[#b42318]' : 'text-deep-tidal-teal'}`}>
													${displayedItemPrice.toFixed(2)}
												</p>
												{isDiscounted && (
													<>
														<p className='text-sm text-deep-tidal-teal-600 line-through mb-1'>${item.price.toFixed(2)}</p>
														<span className='whitespace-nowrap text-xs font-medium bg-eucalyptus/50 text-deep-tidal-teal-600 px-2 py-1 rounded'>
															You save ${savings.toFixed(2)}
														</span>
													</>
												)}
											</div>
										</div>
									</div>
								);
							})}
						</div>
					</div>

					<div className='min-w-0 lg:col-span-1'>
						<div className='cart-summary-card bento-card sticky top-24 p-5'>
							<h2 className='text-lg font-semibold mb-4 text-deep-tidal-teal-800'>Order Summary</h2>
							<div
								className='space-y-2 mb-3'>
								{cartItems.map((item) => (
									<div
										key={item.id}
										className='flex min-w-0 justify-between gap-2 text-[0.9rem]'>
										<span className='min-w-0 text-deep-tidal-teal-700 text-[0.85rem]'>
											{getProductDisplayName(item.name, item.mg, item.id !== item.slug)} × {item.quantity}
										</span>
										<span className={`shrink-0 font-semibold ${promoApplied && appliedDiscount > 0 ? 'text-[#b42318]' : 'text-deep-tidal-teal-800'}`}>
											${(getDisplayedItemPrice(item) * item.quantity).toFixed(2)}
										</span>
									</div>
								))}
							</div>
							<p className='sr-only' role='status' aria-live='polite'>Order subtotal: ${summarySubtotal.toFixed(2)}.</p>
							<div className='border-t border-deep-tidal-teal/10 pt-3 pb-3 mb-1 space-y-2'>
								{totalSavings > 0 && !promoApplied && (
									<div className='flex justify-between text-[0.8125rem] font-semibold text-emerald-700'>
										<span>You save</span>
										<span>−${totalSavings.toFixed(2)}</span>
									</div>
								)}
								<div className='flex justify-between text-base font-bold'>
									<span className='text-deep-tidal-teal-800 font-semibold'>{appliedDiscount > 0 ? 'Original subtotal' : 'Subtotal'}</span>
									<span className='text-deep-tidal-teal'>${summarySubtotal.toFixed(2)}</span>
								</div>
								{appliedDiscount > 0 && (
									<div className='flex justify-between text-[0.8125rem] font-semibold text-emerald-700'>
										<span>{scheduledPromotion ? 'Sitewide discount' : 'Promo discount'} {Object.keys(appliedProductDiscounts).length ? '(product rates)' : `(${appliedDiscount}%)`}</span>
										<span>−${promoDiscountAmount.toFixed(2)}</span>
									</div>
								)}
								{promoApplied && (
									<div className='flex justify-between border-t border-deep-tidal-teal/10 pt-2 text-base font-bold'>
										<span className='text-deep-tidal-teal-800'>Merchandise total</span>
										<span className='text-[#b42318]'>${summaryTotal.toFixed(2)}</span>
									</div>
								)}
								<p className='text-xs text-deep-tidal-teal-600'>Shipping and payment fees, if applicable, are confirmed at checkout only.</p>
							</div>
							<div className='mb-4 border-y border-deep-tidal-teal/10 py-4'>
								{scheduledPromotion ? (
									<p className='text-sm text-deep-tidal-teal-800'>Sitewide {scheduledPromotion.discount}% sale applied automatically</p>
								) : (
									<button
										type='button'
										onClick={() => setShowPromoInput((shown) => !shown)}
										aria-expanded={showPromoInput}
										aria-controls='cart-promo-input'
										className='flex w-full items-center justify-between text-sm text-deep-tidal-teal-800 hover:text-deep-tidal-teal'>
										<span>Have a promo code?</span>
										<svg
										className={`h-4 w-4 transition-transform ${showPromoInput ? 'rotate-180' : ''}`}
										fill='none'
										stroke='currentColor'
										viewBox='0 0 24 24'
										aria-hidden='true'>
										<path
											strokeLinecap='round'
											strokeLinejoin='round'
											strokeWidth={2}
											d='M19 9l-7 7-7-7'
										/>
									</svg>
								</button>
								)}
								<div id='cart-promo-input' hidden={!showPromoInput || Boolean(scheduledPromotion)} className='mt-3 space-y-2'>
										<div className='flex gap-2'>
											<input
												aria-label='Promo code'
												type='text'
												value={promoCode}
												onChange={(event) => setPromoCode(event.target.value)}
												onKeyDown={(event) => {
													if (event.key === 'Enter') void handleApplyPromo();
												}}
												placeholder='Promo code'
												autoCapitalize='characters'
												disabled={isVerifyingPromo || Boolean(appliedPromoCode)}
												className='min-w-0 flex-1 rounded-lg border border-deep-tidal-teal/20 bg-white px-3 py-2 text-sm uppercase text-deep-tidal-teal-800 outline-none focus:border-deep-tidal-teal focus:ring-2 focus:ring-deep-tidal-teal/20 disabled:opacity-60'
											/>
											{appliedPromoCode ? (
												<button
													type='button'
													onClick={handleClearPromo}
													disabled={isVerifyingPromo}
													className='site-cta cta-secondary cta-compact px-3'>
													Remove
												</button>
											) : (
												<button
													type='button'
													onClick={() => void handleApplyPromo()}
													disabled={isVerifyingPromo || !promoCode.trim()}
													className='site-cta cta-primary cta-compact'>
													{isVerifyingPromo ? 'Applying…' : 'Apply'}
												</button>
											)}
										</div>
										{promoError && (
											<p
												className='text-xs font-medium text-red-600'
												role='alert'>
												{promoError}
											</p>
										)}
										{promoApplied && (
											<p
												className='text-xs font-semibold text-emerald-700'
												role='status'>
												Promo applied{appliedFreeShipping ? ' with free shipping' : ''}.
											</p>
										)}
								</div>
							</div>
							<button
								onClick={() => {
									if (hasCartInvalidQuantity) {
										alert('Please update your quantities to match available stock before proceeding to checkout.');
										return;
									}
									router.push('/checkout');
								}}
								className='site-cta cta-primary min-h-14 w-full'
								disabled={hasCartInvalidQuantity}>
								<span className='flex items-center gap-2 text-[0.75rem] tracking-wider'>
									<Lock size={18} /> Continue to Checkout
								</span>
							</button>
							<div className='mt-4 grid grid-cols-2 gap-2 text-xs text-deep-tidal-teal-700'>
								<span className='flex items-center gap-1.5'>
									<ShieldCheck className='h-4 w-4 shrink-0' />
									Secure payment
								</span>
								<span className='flex items-center justify-end gap-1.5 text-right'>
									<PackageCheck className='h-4 w-4 shrink-0' />
									Discreet packaging
								</span>
							</div>
							<div className='mt-5 border-t border-deep-tidal-teal/10 pt-5'>
								<CrossSellSection />
							</div>
						</div>
					</div>
				</div>
			</div>
		</main>
	);
}
