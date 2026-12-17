import type { CartItem } from '@/types/product';

type MatomoCommand = Array<string | number | boolean | string[]>;
let cartWasNonempty = false;

declare global {
	interface Window {
		_paq?: MatomoCommand[];
	}
}

export function isLiveStorefront(): boolean {
	return typeof window !== 'undefined' && ['puretide.ca', 'www.puretide.ca'].includes(window.location.hostname);
}

function queue(command: MatomoCommand): void {
	if (!isLiveStorefront()) return;
	window._paq = window._paq || [];
	window._paq.push(command);
}

export function trackCart(items: CartItem[], getItemPrice: (item: CartItem) => number): void {
	if (!isLiveStorefront()) return;
	// An empty cart on a new visit is not a shopping action.
	if (items.length === 0 && !cartWasNonempty) return;
	cartWasNonempty = items.length > 0;
	queue(['clearEcommerceCart']);
	for (const item of items) {
		queue(['addEcommerceItem', item.id, item.name, item.category || '', getItemPrice(item), item.quantity]);
	}
	const total = items.reduce((sum, item) => sum + getItemPrice(item) * item.quantity, 0);
	queue(['trackEcommerceCartUpdate', Number(total.toFixed(2))]);
}

export function trackCheckout(action: 'started' | 'submitted' | 'failed', detail?: string): void {
	queue(['trackEvent', 'Checkout', action, detail || '']);
}
