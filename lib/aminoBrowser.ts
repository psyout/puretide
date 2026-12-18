import type { CartItem } from '@/types/product';

type CartEventItem = {
	product_id: string;
	name: string;
	quantity: number;
	unit_price: number;
	line_total: number;
	url: string;
	image_url: string;
};

function track(name: string, payload: Record<string, unknown>) {
	if (typeof window === 'undefined') return;
	const ae = (window as Window & { ae?: (command: string, event: string, data: Record<string, unknown>) => void }).ae;
	ae?.('track', name, payload);
}

function cartToken() {
	const key = 'puretide-amino-cart-token';
	let token = localStorage.getItem(key);
	if (!token) {
		token = crypto.randomUUID();
		localStorage.setItem(key, token);
	}
	return token;
}

export function trackAminoCart(items: CartItem[], getItemPrice: (item: CartItem) => number, addedId?: string) {
	if (typeof window === 'undefined') return;
	const eventItems: CartEventItem[] = items.map((item) => {
		const unitPrice = Math.round(getItemPrice(item) * 100);
		return {
			product_id: item.id,
			name: item.name,
			quantity: item.quantity,
			unit_price: unitPrice,
			line_total: unitPrice * item.quantity,
			url: `https://puretide.ca/product/${item.slug || item.id}`,
			image_url: item.image.startsWith('http') ? item.image : `https://puretide.ca${item.image.startsWith('/') ? '' : '/'}${item.image}`,
		};
	});
	const subtotal = eventItems.reduce((sum, item) => sum + item.line_total, 0);
	const payload = {
		cart_token: cartToken(),
		items: eventItems,
		item_count: eventItems.reduce((sum, item) => sum + item.quantity, 0),
		money: { currency: 'CAD', subtotal, total: subtotal },
		cart_url: 'https://puretide.ca/cart',
		checkout_url: 'https://puretide.ca/checkout',
		recovery_url: 'https://puretide.ca/cart',
	};
	track('cart_updated', payload);
	const added = addedId && eventItems.find((item) => item.product_id === addedId);
	if (added) track('added_to_cart', { ...payload, added });
}
