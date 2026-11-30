'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import Header from '@/components/Header';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
	useEffect(() => {
		console.error('Page error:', error);
	}, [error]);

	return (
		<div className='min-h-screen bg-gradient-to-br from-mineral-white via-deep-tidal-teal-50 to-eucalyptus-50'>
			<Header />
			<main id='main-content' tabIndex={-1} className='max-w-6xl mx-auto px-6 py-24 pt-28'>
				<div className='max-w-2xl mx-auto p-8 text-center'>
					<h1 className='text-4xl font-bold mb-3 text-deep-tidal-teal-700'>Something went wrong</h1>
					<p className='text-deep-tidal-teal-800 mb-8'>We couldn&apos;t load this page. You can try again or return to the shop.</p>
					<div className='flex flex-col sm:flex-row gap-4 justify-center'>
						<button
							type='button'
							onClick={reset}
							className='site-cta cta-primary'>
							Try again
						</button>
						<Link
							href='/'
							className='site-cta cta-secondary'>
							Back to shop
						</Link>
					</div>
				</div>
			</main>
		</div>
	);
}
