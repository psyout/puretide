'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

type ProductInfoSection = 'details' | 'ingredients' | 'research' | 'shipping';

interface ProductInfoAccordionsProps {
	details?: string;
	ingredients?: string;
	freeShippingThreshold: number;
	researchUseOnly?: boolean;
}

const RESEARCH_USE_NOTICE =
	'All compounds sold by Pure Tide are intended exclusively for laboratory and bench-research applications and are not for human or veterinary use. Nothing on this website should be interpreted as medical, dietary, diagnostic, or therapeutic advice. Research information is provided solely for scientific and educational reference.';

function IngredientList({ value }: { value: string }) {
	const rows = value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);

	const formulaRows = rows.map((line) => line.match(/^(.+?)\s+((?:Approx\.?\s*)?\d.*)$/));
	const hasCopperFormula = rows.some((line) => /GHK-Cu Copper Peptide/i.test(line));
	const baseIngredients = [
		'Aqua (Water)',
		'Carbomer',
		'Cetyl Alcohol',
		'Cocos Nucifera (Coconut) Oil',
		'Diazolidinyl Urea',
		'Dimethicone',
		'Glycerin',
		'Glyceryl Stearate',
		'Helianthus Annuus (Sunflower) Seed Oil',
		'Propylene Glycol',
		'Propylparaben',
		'Soluble Collagen',
		'Squalane',
		'Stearic Acid',
		'Stearyl Alcohol',
		'Tocopheryl Acetate (Vitamin E)',
		'Triethanolamine',
	];
	const ingredientColumnBreak = Math.ceil(baseIngredients.length / 2);
	const ingredientColumns = [baseIngredients.slice(0, ingredientColumnBreak), baseIngredients.slice(ingredientColumnBreak)];

	return (
		<div className='space-y-5 sm:space-y-7'>
			<section aria-labelledby='formula-details-heading'>
				{hasCopperFormula && (
					<p className='text-sm leading-6 text-deep-tidal-teal-600'>
						The reference gives 200 mg and 10% without specifying the basis for either figure. Confirm the amount per jar, percentage basis and full formula with the Pure Tide
						supplier
					</p>
				)}
				<h3
					id='formula-details-heading'
					className='mt-3 rounded-lg bg-[#6EB4CC] px-4 py-2.5 text-[1rem] font-bold text-white sm:text-[1rem]'>
					Formula details
				</h3>
				<div className='mt-3 min-w-0 overflow-hidden'>
					<table className='w-full table-fixed text-left text-sm sm:text-base'>
						<tbody>
							{formulaRows.map(
								(parts, index) =>
									parts && (
										<tr
											key={`${rows[index]}-${index}`}
											className={`border-b border-deep-tidal-teal/10 ${index === formulaRows.length - 1 ? 'border-deep-tidal-teal/20' : ''}`}>
											<th
												scope='row'
												className='break-words px-2 py-3 font-bold text-deep-tidal-teal-900 sm:px-3'>
												{parts[1]}
											</th>
											<td className='break-words px-2 py-3 text-deep-tidal-teal-800 sm:px-3'>{parts[2]}</td>
										</tr>
									),
							)}
						</tbody>
					</table>
				</div>
			</section>
			{hasCopperFormula && (
				<section aria-labelledby='base-ingredients-heading'>
					<h3
						id='base-ingredients-heading'
						className='rounded-lg bg-[#6EB4CC] px-4 py-2.5 text-[1rem] font-bold text-white sm:text-[1rem]'>
						Base ingredients from reference
					</h3>
					<div className='mt-3 grid grid-cols-1 rounded-lg border-deep-tidal-teal/10 px-4 text-sm leading-6 text-deep-tidal-teal-800 sm:grid-cols-2 sm:p-5'>
						{ingredientColumns.map((column, columnIndex) => (
							<ul
								key={columnIndex}
								className={`divide-y divide-deep-tidal-teal/10 ${columnIndex === 1 ? 'sm:border-l sm:border-deep-tidal-teal/10 sm:pl-5' : 'sm:pr-5'}`}>
								{column.map((ingredient) => (
									<li
										key={ingredient}
										className='break-words py-2'>
										{ingredient}
									</li>
								))}
							</ul>
						))}
					</div>
				</section>
			)}
		</div>
	);
}

export default function ProductInfoAccordions({ details, ingredients, freeShippingThreshold, researchUseOnly = true }: ProductInfoAccordionsProps) {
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
		...(researchUseOnly ? [{ id: 'research' as const, label: 'Research use only', content: <p>{RESEARCH_USE_NOTICE}</p> }] : []),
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
									className='border-t border-deep-tidal-teal/10 px-5 pb-4 pt-2 text-[0.9rem] md:text-[0.95rem] text-pretty leading-7 text-deep-tidal-teal-700 text'>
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
