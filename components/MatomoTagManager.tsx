'use client';

import { useEffect } from 'react';
import { isLiveStorefront } from '@/lib/matomoCommerce';

declare global {
	interface Window {
		_mtm?: Array<Record<string, string | number>>;
	}
}

const CONTAINER_URL = 'https://cdn.matomo.cloud/puretide.matomo.cloud/container_RM7YHSxH.js';

export default function MatomoTagManager() {
	useEffect(() => {
		if (!isLiveStorefront()) return;
		if (document.querySelector('script[data-matomo-container]')) return;

		window._mtm = window._mtm || [];
		window._mtm.push({ 'mtm.startTime': Date.now(), event: 'mtm.Start' });

		const script = document.createElement('script');
		script.async = true;
		script.src = CONTAINER_URL;
		script.dataset.matomoContainer = 'true';
		document.head.appendChild(script);
	}, []);

	return null;
}
