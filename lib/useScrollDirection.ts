'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

function subscribeToMobile(onStoreChange: () => void) {
	const m = window.matchMedia('(max-width: 768px)');
	m.addEventListener('change', onStoreChange);
	return () => m.removeEventListener('change', onStoreChange);
}

function getIsMobile() {
	return window.matchMedia('(max-width: 768px)').matches;
}

export function useScrollDirection() {
	const [isScrollingUp, setIsScrollingUp] = useState(true);
	const lastScrollYRef = useRef(0);
	const isMobile = useSyncExternalStore(subscribeToMobile, getIsMobile, () => false);

	useEffect(() => {
		if (isMobile) return;

		lastScrollYRef.current = window.scrollY;

		const handleScroll = () => {
			const currentScrollY = window.scrollY;
			const direction = currentScrollY > lastScrollYRef.current ? 'down' : 'up';
			setIsScrollingUp(direction === 'up');
			lastScrollYRef.current = currentScrollY;
		};

		window.addEventListener('scroll', handleScroll, { passive: true });
		return () => window.removeEventListener('scroll', handleScroll);
	}, [isMobile]);

	return isMobile || isScrollingUp;
}
