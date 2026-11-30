'use client';

import { useEffect, useState } from 'react';
import { ReactNode } from 'react';
import { useRouter } from 'next/navigation';

interface AutoRefreshProps {
	interval?: number;
	maxRefreshes?: number;
	children: ReactNode;
}

export function AutoRefresh({ interval = 5000, maxRefreshes = 20, children }: AutoRefreshProps) {
	const router = useRouter();
	const [refreshCount, setRefreshCount] = useState(0);
	const [paused, setPaused] = useState(false);

	useEffect(() => {
		if (paused || refreshCount >= maxRefreshes) return;

		const timer = setTimeout(() => {
			setRefreshCount((count) => count + 1);
			router.refresh();
		}, interval);

		return () => clearTimeout(timer);
	}, [paused, refreshCount, interval, maxRefreshes, router]);

	const checksFinished = refreshCount >= maxRefreshes;
	const status = paused
		? 'Automatic payment status checks are paused.'
		: checksFinished
			? 'Automatic payment status checks have stopped.'
			: 'This page checks payment status automatically.';

	return (
		<>
			{children}
			<div className='mx-auto mt-4 flex max-w-2xl flex-wrap items-center gap-3 px-6 text-sm text-deep-tidal-teal-800'>
				<p role='status' aria-live='polite' aria-atomic='true'>{status}</p>
				{checksFinished ? (
					<button type='button' className='site-cta cta-secondary min-h-11' onClick={() => { setRefreshCount(0); router.refresh(); }}>
						Check status now
					</button>
				) : (
					<button type='button' className='site-cta cta-secondary min-h-11' onClick={() => setPaused((value) => !value)}>
						{paused ? 'Resume automatic checks' : 'Pause automatic checks'}
					</button>
				)}
			</div>
		</>
	);
}
