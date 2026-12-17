'use client';

import { useMemo, useState } from 'react';
import type { PromoCode } from '@/types/product';

type ProductOption = { id: string; name: string; mg?: string };

export default function PromoProductGroups({
	promo,
	products,
	onChange,
}: {
	promo: PromoCode;
	products: ProductOption[];
	onChange: (changes: Pick<PromoCode, 'discount' | 'productIds' | 'productDiscounts'>) => void;
}) {
	const [extraRates, setExtraRates] = useState<number[]>([]);
	const [search, setSearch] = useState('');
	const selectedIds = promo.productIds ?? [];
	const overrides = promo.productDiscounts ?? {};
	const rates = Array.from(new Set([promo.discount, ...Object.values(overrides), ...extraRates]));
	const visibleProducts = useMemo(() => products.filter((product) => `${product.name} ${product.mg ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())), [products, search]);
	const assignedRate = (id: string) => overrides[id] ?? promo.discount;

	const updateRate = (oldRate: number, newRate: number) => {
		if (!Number.isFinite(newRate) || newRate < 1 || newRate > 100) return;
		const nextOverrides = { ...overrides };
		if (oldRate === promo.discount) {
			for (const [id, rate] of Object.entries(nextOverrides)) if (rate === newRate) delete nextOverrides[id];
			onChange({ discount: newRate, productIds: selectedIds, productDiscounts: nextOverrides });
		} else {
			for (const [id, rate] of Object.entries(nextOverrides)) {
				if (rate !== oldRate) continue;
				if (newRate === promo.discount) delete nextOverrides[id];
				else nextOverrides[id] = newRate;
			}
			onChange({ discount: promo.discount, productIds: selectedIds, productDiscounts: nextOverrides });
		}
		setExtraRates((current) => current.map((rate) => (rate === oldRate ? newRate : rate)));
	};

	const toggleProduct = (id: string, rate: number, checked: boolean) => {
		const nextIds = new Set(selectedIds);
		const nextOverrides = { ...overrides };
		if (checked) {
			nextIds.add(id);
			if (rate === promo.discount) delete nextOverrides[id];
			else nextOverrides[id] = rate;
		} else if (assignedRate(id) === rate) {
			nextIds.delete(id);
			delete nextOverrides[id];
		}
		onChange({ discount: promo.discount, productIds: [...nextIds], productDiscounts: nextOverrides });
	};

	const setAllForGroup = (rate: number, checked: boolean) => {
		const nextIds = new Set(selectedIds);
		const nextOverrides = { ...overrides };
		for (const product of visibleProducts) {
			if (checked) {
				nextIds.add(product.id);
				if (rate === promo.discount) delete nextOverrides[product.id];
				else nextOverrides[product.id] = rate;
			} else if (assignedRate(product.id) === rate) {
				nextIds.delete(product.id);
				delete nextOverrides[product.id];
			}
		}
		onChange({ discount: promo.discount, productIds: [...nextIds], productDiscounts: nextOverrides });
	};

	const addGroup = () => {
		const nextRate = [30, 40, 25, 20, 15, 10, 50].find((rate) => !rates.includes(rate)) ?? Math.min(100, Math.max(...rates) + 5);
		setExtraRates((current) => [...current, nextRate]);
	};

	return (
		<div className='sm:col-span-2 xl:col-span-4 rounded-xl border border-deep-tidal-teal/15 bg-eucalyptus-50/40 p-4'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<div>
					<h4 className='text-sm font-semibold text-deep-tidal-teal-800'>Product discount groups</h4>
					<p className='text-xs text-[#595959]'>One code can give each group a different discount. Select each campaign product in one group</p>
				</div>
				<button
					type='button'
					onClick={addGroup}
					className='site-cta cta-secondary cta-compact'>
					+ Add group
				</button>
			</div>
			<input
				type='search'
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				placeholder='Find a product'
				aria-label='Find a campaign product'
				className='mt-4 w-full max-w-sm rounded-lg border border-black/10 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-deep-tidal-teal/20'
			/>
			<div className='mt-4 grid gap-3 lg:grid-cols-3'>
				{rates.map((rate) => {
					const assigned = selectedIds.filter((id) => assignedRate(id) === rate);
					const visibleAssigned = visibleProducts.filter(
						(product) => selectedIds.includes(product.id) && assignedRate(product.id) === rate,
					);
					const allVisibleSelected = visibleProducts.length > 0 && visibleAssigned.length === visibleProducts.length;
					const someVisibleSelected = visibleAssigned.length > 0;
					return (
						<div
							key={rate}
							className='rounded-lg border border-black/10 bg-white p-3'>
							<div className='flex items-center gap-2'>
								<input
									type='number'
									min={1}
									max={100}
									value={rate}
									onChange={(event) => updateRate(rate, Number(event.target.value))}
									aria-label='Group discount percentage'
									className='w-20 rounded border border-black/15 px-2 py-1 text-lg font-bold text-deep-tidal-teal-800'
								/>
								<span className='text-sm font-semibold text-deep-tidal-teal-800'>% off</span>
								<span className='ml-auto text-xs text-[#595959]'>{assigned.length} selected</span>
							</div>
							<div className='mt-3 flex items-center gap-2 border-t border-black/5 pt-2'>
								<input
									type='checkbox'
									checked={allVisibleSelected}
									ref={(el) => {
										if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected;
									}}
									onChange={(event) => setAllForGroup(rate, event.target.checked)}
									aria-label={`Select all shown products for the ${rate}% group`}
									className='accent-deep-tidal-teal'
								/>
								<span className='text-xs font-medium text-deep-tidal-teal-800'>All shown products</span>
							</div>
							<div className='mt-2 max-h-56 space-y-1 overflow-y-auto'>
								{visibleProducts.map((product) => (
									<label
										key={product.id}
										className='flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-xs hover:bg-eucalyptus-50'>
										<input
											type='checkbox'
											checked={selectedIds.includes(product.id) && assignedRate(product.id) === rate}
											onChange={(event) => toggleProduct(product.id, rate, event.target.checked)}
											className='mt-0.5 accent-deep-tidal-teal'
										/>
										<span>
											{product.name}
											{product.mg ? ` – ${product.mg}` : ''}
										</span>
									</label>
								))}
							</div>
							{rate !== promo.discount && assigned.length === 0 && (
								<button
									type='button'
									onClick={() => setExtraRates((current) => current.filter((value) => value !== rate))}
									className='mt-2 text-xs text-[#595959] underline'>
									Remove empty group
								</button>
							)}
						</div>
					);
				})}
			</div>
			{selectedIds.length === 0 && (
				<p className='mt-3 text-xs font-medium text-amber-700'>Select products before making this campaign live. With no selection, the discount applies to every product.</p>
			)}
		</div>
	);
}
