import type { Metadata } from 'next';
import Header from '@/components/Header';
import FAQ from '@/components/FAQ';
import ResearchUseDisclaimer from '@/components/ResearchUseDisclaimer';

export const metadata: Metadata = {
	title: 'FAQ | Pure Tide',
	description: 'Frequently asked questions about Pure Tide products, ordering, testing, and shipping.',
};

export default function FAQPage() {
	return (
		<div className='min-h-screen bg-white'>
			<Header />
			<main id='main-content' tabIndex={-1} className='pt-[62px] md:pt-[70px]'>
				<h1 className='sr-only'>Frequently Asked Questions</h1>
				<FAQ />
				<ResearchUseDisclaimer />
			</main>
		</div>
	);
}
