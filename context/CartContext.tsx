'use client';

import React, { createContext, useCallback, useContext, useState, useEffect, useRef } from 'react';
import { Product, CartItem, PromoCode } from '@/types/product';
import { getDiscountedPrice } from '@/lib/pricing';
import { getSalePrice } from '@/lib/promo';
import { useScheduledPromotion } from '@/lib/useScheduledPromotion';
import { CART_PROMO_STORAGE_KEY } from '@/lib/cartPromo';
import { trackCart } from '@/lib/matomoCommerce';
import { trackAminoCart } from '@/lib/aminoBrowser';

export type PaymentMethod = 'etransfer' | 'creditcard';

interface CartContextType {
	cartItems: CartItem[];
	isCartDrawerOpen: boolean;
	lastAddedItemId: string | null;
	paymentMethod: PaymentMethod;
	automaticPromotion: PromoCode | null;
	setPaymentMethod: (method: PaymentMethod) => void;
	addToCart: (product: Product, quantity?: number, options?: { openDrawer?: boolean }) => void;
	openCartDrawer: () => void;
	closeCartDrawer: () => void;
	removeFromCart: (productId: string) => void;
	updateQuantity: (productId: string, quantity: number, maxQuantity?: number) => void;
	clearCart: () => void;
	restoreCart: (items: CartItem[]) => void;
	getItemPrice: (item: CartItem) => number;
	getTotal: () => number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const PAYMENT_STORAGE_KEY = 'privacy-shop-payment-method';
const CART_STORAGE_KEY = 'privacy-shop-cart';
const CART_MAX_QUANTITY = 99;

function sanitizeCartItem(raw: unknown): CartItem | null {
	if (!raw || typeof raw !== 'object') return null;
	const item = raw as Partial<CartItem>;
	const id = typeof item.id === 'string' ? item.id.trim() : '';
	const slug = typeof item.slug === 'string' ? item.slug.trim() : id;
	const name = typeof item.name === 'string' ? item.name.trim() : '';
	const quantity = Number(item.quantity);
	const price = Number(item.price);
	const stock = Number(item.stock);

	if (!id || !name || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price < 0) {
		return null;
	}

	const safeStock = Number.isFinite(stock) && stock >= 0 ? stock : CART_MAX_QUANTITY;
	const maxQuantity = Math.min(Math.max(1, safeStock), CART_MAX_QUANTITY);

	return {
		id,
		slug,
		name,
		subtitle: typeof item.subtitle === 'string' ? item.subtitle : undefined,
		description: typeof item.description === 'string' ? item.description : '',
		details: typeof item.details === 'string' ? item.details : undefined,
		icons: Array.isArray(item.icons) ? item.icons.filter((entry): entry is string => typeof entry === 'string') : undefined,
		price,
		stock: safeStock,
		image: typeof item.image === 'string' ? item.image : '',
		category: typeof item.category === 'string' ? item.category : '',
		mg: typeof item.mg === 'string' ? item.mg : undefined,
		status: item.status,
		quantity: Math.min(Math.floor(quantity), maxQuantity),
	};
}

export function CartProvider({ children, automaticPromotion: automaticPromotionProp }: { children: React.ReactNode; automaticPromotion?: PromoCode | null }) {
	const automaticPromotion = useScheduledPromotion(automaticPromotionProp);
	const [cartItems, setCartItems] = useState<CartItem[]>([]);
	const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
	const [lastAddedItemId, setLastAddedItemId] = useState<string | null>(null);
	const [paymentMethod, setPaymentMethodState] = useState<PaymentMethod>('etransfer');
	const [isInitialized, setIsInitialized] = useState(false);
	const pendingAminoAdd = useRef<string | null>(null);
	const hadAminoCart = useRef(false);
	const openCartDrawer = useCallback(() => setIsCartDrawerOpen(true), []);
	const closeCartDrawer = useCallback(() => setIsCartDrawerOpen(false), []);

	const setPaymentMethod = (method: PaymentMethod) => {
		setPaymentMethodState(method);
		if (typeof window !== 'undefined') {
			localStorage.setItem(PAYMENT_STORAGE_KEY, method);
		}
	};

	const getItemPrice = (item: CartItem) => {
		if (automaticPromotion) return getSalePrice(item.price, automaticPromotion.discount);
		return getDiscountedPrice(item.price, item.quantity);
	};

	// Load cart and payment method from localStorage on mount (client-side only)
	useEffect(() => {
		if (typeof window !== 'undefined') {
			const savedCart = localStorage.getItem(CART_STORAGE_KEY);
			if (savedCart) {
				try {
					const parsedCart = JSON.parse(savedCart);
					if (Array.isArray(parsedCart)) {
						const sanitized = parsedCart.map((entry) => sanitizeCartItem(entry)).filter((entry): entry is CartItem => entry != null);
						setCartItems(sanitized);
					}
				} catch (e) {
					console.error('Failed to parse cart from localStorage:', e);
					localStorage.removeItem(CART_STORAGE_KEY);
				}
			}
			// Always default to e-transfer on first render of a session.
			// When credit card is disabled via env, keep e-transfer.
			setPaymentMethodState('etransfer');
			localStorage.setItem(PAYMENT_STORAGE_KEY, 'etransfer');
			setIsInitialized(true);
		}
	}, []);

	// Save cart to localStorage whenever it changes, but only after initialization
	useEffect(() => {
		if (isInitialized && typeof window !== 'undefined') {
			localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
			trackCart(cartItems, getItemPrice);
			if (cartItems.length > 0 || hadAminoCart.current) {
				trackAminoCart(cartItems, getItemPrice, pendingAminoAdd.current ?? undefined);
			}
			hadAminoCart.current = cartItems.length > 0;
			pendingAminoAdd.current = null;
		}
	// Price is derived from the current promotion, so update Matomo when it changes.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [cartItems, isInitialized, automaticPromotion]);

	const addToCart = (product: Product, quantity = 1, options?: { openDrawer?: boolean }) => {
		const rawId = String(product.id ?? '').trim();
		const rawSlug = typeof product.slug === 'string' ? product.slug.trim() : '';
		// Canonical identifier:
		// - Variants keep their variant key in `id` (e.g. "mots-c-40").
		// - Non-variant products use the normalized slug.
		const canonicalId = rawId.includes('-') ? rawId : rawSlug || rawId;
		const stock = Number(product.stock) || 0;
		const maxQ = stock > 0 ? Math.min(stock, CART_MAX_QUANTITY) : CART_MAX_QUANTITY;
		const toAdd = Math.min(Math.max(1, quantity), maxQ);
		pendingAminoAdd.current = canonicalId;
		setLastAddedItemId(canonicalId);
		if (options?.openDrawer !== false) setIsCartDrawerOpen(true);
		setCartItems((prevItems) => {
			const existingItem = prevItems.find((item) => item.id === canonicalId);
			if (existingItem) {
				const newQ = Math.min(existingItem.quantity + toAdd, maxQ);
				return prevItems.map((item) => (item.id === canonicalId ? { ...item, quantity: newQ } : item));
			}
			return [
				...prevItems,
				{
					...product,
					id: canonicalId,
					slug: rawSlug || canonicalId,
					quantity: toAdd,
				},
			];
		});
	};

	const removeFromCart = (productId: string) => {
		setCartItems((prevItems) => prevItems.filter((item) => item.id !== productId));
	};

	const updateQuantity = (productId: string, quantity: number, maxQuantity?: number) => {
		if (quantity <= 0) {
			removeFromCart(productId);
			return;
		}
		const capped = maxQuantity != null ? Math.min(quantity, Math.max(0, maxQuantity)) : Math.min(quantity, CART_MAX_QUANTITY);
		setCartItems((prevItems) => prevItems.map((item) => (item.id === productId ? { ...item, quantity: capped } : item)));
	};

	const clearCart = () => {
		setCartItems([]);
		if (typeof window !== 'undefined') {
			try {
				localStorage.removeItem(CART_STORAGE_KEY);
			} catch {
				// ignore
			}
			try {
				sessionStorage.removeItem(CART_STORAGE_KEY);
				sessionStorage.removeItem(CART_PROMO_STORAGE_KEY);
			} catch {
				// ignore
			}
		}
	};

	const restoreCart = (items: CartItem[]) => {
		const sanitized = items.map((entry) => sanitizeCartItem(entry)).filter((entry): entry is CartItem => entry != null);
		setCartItems(sanitized);
		if (typeof window !== 'undefined') {
			localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(sanitized));
		}
	};

	const getTotal = () => {
		return cartItems.reduce((total, item) => total + getItemPrice(item) * item.quantity, 0);
	};

	return (
		<CartContext.Provider
			value={{
				cartItems,
				isCartDrawerOpen,
				lastAddedItemId,
				paymentMethod,
				automaticPromotion,
				setPaymentMethod,
				addToCart,
				openCartDrawer,
				closeCartDrawer,
				removeFromCart,
				updateQuantity,
				clearCart,
				restoreCart,
				getItemPrice,
				getTotal,
			}}>
			{children}
		</CartContext.Provider>
	);
}

export function useCart() {
	const context = useContext(CartContext);
	if (context === undefined) {
		throw new Error('useCart must be used within a CartProvider');
	}
	return context;
}
