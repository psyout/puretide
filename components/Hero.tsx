import HeroClient from './HeroClient';

const ENABLE_HERO_VIDEO = true;

function isSaleHeroEnabled() {
	return (
		String(process.env.SALE_HERO_ENABLED ?? '')
			.trim()
			.toLowerCase() === 'true'
	);
}

const standardSlides = [
	{
		backgroundImage: '/newsletter/puretide-new-year-2027-hero.png',
		variant: 'sale' as const,
		eyebrow: 'Welcome 2027',
		title: 'New Year, New You',
		offer: '27% off site-wide',
		description: 'Start the new year with 27% off your Pure Tide favourites.',
		cta: { label: 'Shop products', href: '/#products' },
	},
	{
		backgroundImage: '/hero/hero-2-poster.jpg',
		video: ENABLE_HERO_VIDEO
			? {
					src: '/hero/hero-2.mp4?v=20261112',
					mobileSrc: '/hero/hero-2-mobile.mp4?v=20261112',
					poster: '/hero/hero-2-poster.jpg',
				}
			: undefined,
		description: (
			<>
				<strong>The Pure Tide Promise:</strong> Science-backed. Designed with transparency at every step. Proudly Canadian
			</>
		),
	},
	{
		variant: 'product' as const,
		productImage: '/hero/ghk-cu-cream.webp',
		eyebrow: 'New from Pure Tide',
		title: 'GHK-CU Copper Peptide Cream',
		description: 'A rich, silky face cream with copper peptides and squalane',
		cta: { label: 'Shop the cream', href: '/product/ghk-cu-cream' },
	},
];

const saleSlides = [
	{
		backgroundImage: '/hero/hero-2-poster.jpg',
		video: ENABLE_HERO_VIDEO
			? {
					src: '/hero/hero-2.mp4?v=20261112',
					mobileSrc: '/hero/hero-2-mobile.mp4?v=20261112',
					poster: '/hero/hero-2-poster.jpg',
				}
			: undefined,
		variant: 'sale' as const,
		eyebrow: 'The sale is on',
		title: 'New Year Sale',
		offer: '27% off sitewide',
		description: 'No code needed. Your 27% discount is applied automatically in your cart for a limited time',
		cta: { label: 'Shop the sale', href: '#products' },
	},
];

export default function Hero() {
	return <HeroClient slides={isSaleHeroEnabled() ? saleSlides : standardSlides} />;
}
