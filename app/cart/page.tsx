import CartClient from '@/components/CartClient';
import PromoBannerWrapper from '@/components/PromoBannerWrapper';
import { getCachedProducts } from '@/lib/sheetCache';
import { products as fallbackProducts } from '@/lib/products';
import type { Product } from '@/types/product';
import type { Metadata } from 'next';
import { isNewsletterOfferEnabled } from '@/lib/promoBannerConfig';

export const metadata: Metadata = { title: 'Your Cart | Pure Tide' };

export default async function CartPage() {
	const promoBannerEnabled = String(process.env.NEXT_PUBLIC_PROMO_BANNER_ENABLED ?? '').toLowerCase() === 'true';

	let products: Product[] = fallbackProducts;
	let stockUnavailable = false;
	try {
		products = await getCachedProducts();
	} catch (error) {
		console.warn('CartPage: Using fallback products due to Zoho catalog error:', error);
		products = fallbackProducts;
		stockUnavailable = true;
	}

	return (
		<>
			<PromoBannerWrapper
				enabled={promoBannerEnabled}
				newsletterOfferEnabled={isNewsletterOfferEnabled()}
				message={process.env.NEXT_PUBLIC_PROMO_BANNER_MESSAGE}
				cta={process.env.NEXT_PUBLIC_PROMO_BANNER_CTA}
			/>
			<CartClient
				products={products}
				stockUnavailable={stockUnavailable}
			/>
		</>
	);
}
