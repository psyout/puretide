'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

type ProductInfoSection = 'details' | 'ingredients' | 'research' | 'shipping';

interface ProductInfoAccordionsProps {
	details?: string;
	ingredients?: string;
	freeShippingThreshold: number;
}

const RESEARCH_USE_NOTICE =
	'All compounds sold by Pure Tide are intended exclusively for laboratory and bench-research applications and are not for human or veterinary use. Nothing on this website should be interpreted as medical, dietary, diagnostic, or therapeutic advice. Research information is provided solely for scientific and educational reference.';

function IngredientList({ value }: { value: string }) {
	const rows = value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);

	return (
		<dl className='overflow-hidden'>
			{rows.map((line, index) => {
				const parts = line.match(/^(.+?)\s+((?:Approx\.?\s*)?\d.*)$/);
				return (
					<div
						key={`${line}-${index}`}
						className='grid gap-1 py-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:gap-4'>
						<dt className='break-words font-bold text-deep-tidal-teal-900 border-b border-deep-tidal-teal/10'>{parts?.[1] ?? line}</dt>
						{parts && <dd className='break-words text-deep-tidal-teal-800 border-b border-deep-tidal-teal/10'>{parts[2]}</dd>}
					</div>
				);
			})}
		</dl>
	);
}

export default function ProductInfoAccordions({ details, ingredients, freeShippingThreshold }: ProductInfoAccordionsProps) {
	const [openSection, setOpenSection] = useState<ProductInfoSection | null>('details');
	const visibleIngredients = ingredients?.trim();

	const sections: Array<{ id: ProductInfoSection; label: string; content: React.ReactNode }> = [
		{
			id: 'details',
			label: 'Details',
			content: <p>{details || 'Additional product details are not currently available.'}</p>,
		},
		...(visibleIngredients
			? [
					{
						id: 'ingredients' as const,
						label: 'Ingredients',
						content: <IngredientList value={visibleIngredients} />,
					},
				]
			: []),
		{
			id: 'research',
			label: 'Research use only',
			content: <p>{RESEARCH_USE_NOTICE}</p>,
		},
		{
			id: 'shipping',
			label: 'Shipping',
			content: (
				<ul className='list-disc leading-loose pl-5'>
					<li>Ships from our Vancouver, BC warehouse</li>
					<li>
						<strong className='font-semibold text-deep-tidal-teal-900'>Processing:</strong> 1–2 business days
					</li>
					<li>Shipped via Canada Post</li>
					<li>Free shipping on orders over ${freeShippingThreshold}</li>
				</ul>
			),
		},
	];

	return (
		<div
			className='space-y-3'
			aria-label='Product information'>
			{sections.map((section) => {
				const isOpen = openSection === section.id;
				const panelId = `product-info-${section.id}`;

				return (
					<section
						key={section.id}
						className='bento-card overflow-hidden'>
						<button
							type='button'
							onClick={() => setOpenSection(isOpen ? null : section.id)}
							aria-expanded={isOpen}
							aria-controls={panelId}
							className='group flex min-h-14 w-full items-center justify-between gap-4 px-4 py-1 text-left text-[0.9rem] tracking-wide font-medium text-deep-tidal-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-deep-tidal-teal/40'>
							<span>{section.label}</span>
							<span
								className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ease-out group-hover:bg-eucalyptus/45 group-hover:text-deep-tidal-teal-800 group-focus-visible:bg-eucalyptus/45 group-focus-visible:text-deep-tidal-teal-800 ${
									isOpen ? ' text-deep-tidal-teal-800' : 'text-deep-tidal-teal-500'
								}`}>
								{isOpen ? (
									<Minus
										className='h-4 w-4'
										aria-hidden='true'
									/>
								) : (
									<Plus
										className='h-4 w-4'
										aria-hidden='true'
									/>
								)}
							</span>
						</button>
						<div
							className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
								isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
							}`}
							aria-hidden={!isOpen}>
							<div className='overflow-hidden'>
								<div
									id={panelId}
									className='border-t border-deep-tidal-teal/10 px-5 pb-4 pt-4 text-[0.9rem] md:text-[0.95rem] text-pretty leading-7 text-deep-tidal-teal-700 text'>
									{section.content}
								</div>
							</div>
						</div>
					</section>
				);
			})}
		</div>
	);
}
