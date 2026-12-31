'use client';

import { useEffect } from 'react';
import { storeCartPromo } from '@/lib/cartPromo';
import type { PromoCode } from '@/types/product';

export default function PromoLinkCapture({ automaticPromotion }: { automaticPromotion?: PromoCode | null }) {
	useEffect(() => {
		const code = new URLSearchParams(window.location.search).get('promo')?.trim().toUpperCase();
		if (!code || !['PUREFIRE', 'PURE2027'].includes(code) || automaticPromotion) return;

		let cancelled = false;
		void fetch('/api/promo/verify', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ code, subtotal: 0, cartItems: [] }),
		})
			.then(async (response) => {
				if (!response.ok) return null;
				return (await response.json()) as {
					ok?: boolean;
					discount?: number;
					freeShipping?: boolean;
					productIds?: string[];
					productDiscounts?: Record<string, number>;
				};
			})
			.then((promo) => {
				if (cancelled || !promo?.ok) return;
				storeCartPromo({
					code,
					discount: Number(promo.discount ?? 0),
					freeShipping: Boolean(promo.freeShipping),
					productIds: promo.productIds ?? [],
					productDiscounts: promo.productDiscounts ?? {},
				});
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [automaticPromotion]);

	return null;
}
