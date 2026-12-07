// Read this on the server for each request. Client-side NEXT_PUBLIC_ values are
// fixed when the local build runs, while production changes this flag on the VPS.
export function isNewsletterOfferEnabled(): boolean {
	const key = 'NEXT_PUBLIC_PROMO_BANNER_NEWSLETTER_ENABLED';
	return String(process.env[key] ?? '').trim().toLowerCase() === 'true';
}
