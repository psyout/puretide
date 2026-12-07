import ProductGrid from '@/components/ProductGrid';
import Hero from '@/components/Hero';
import AboutAlternative from '@/components/AboutAlternative';
import Contact from '@/components/Contact';
import PromotionModal from '@/components/PromotionModal';
import PromoBannerWrapper from '@/components/PromoBannerWrapper';
import { getCachedActivePromotionCampaign } from '@/lib/sheetCache';
import { isNewsletterOfferEnabled } from '@/lib/promoBannerConfig';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function Home() {
	const promoModalEnabled = String(process.env.PROMO_MODAL_ENABLED ?? '').toLowerCase() === 'true';
	const promoBannerEnabled = String(process.env.NEXT_PUBLIC_PROMO_BANNER_ENABLED ?? '').toLowerCase() === 'true';
	let activePromotion = null;
	if (promoModalEnabled) {
		try {
			activePromotion = await getCachedActivePromotionCampaign();
		} catch (error) {
			console.warn('Home: promotion unavailable:', error);
		}
	}

	return (
		<div className='min-h-screen bg-gradient-to-br from-mineral-white via-eucalyptus-50 to-deep-tidal-teal-100'>
			{activePromotion ? <PromotionModal campaign={activePromotion} /> : null}
			<PromoBannerWrapper
				enabled={promoBannerEnabled}
				newsletterOfferEnabled={isNewsletterOfferEnabled()}
				message={process.env.NEXT_PUBLIC_PROMO_BANNER_MESSAGE}
				cta={process.env.NEXT_PUBLIC_PROMO_BANNER_CTA}
			/>

			<main id='main-content' tabIndex={-1}>
				<Hero />
				<ProductGrid />
				<AboutAlternative />
				<Contact />
			</main>

		</div>
	);
}
