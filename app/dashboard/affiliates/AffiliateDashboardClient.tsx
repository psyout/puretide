'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, HandCoins, LogOut } from 'lucide-react';
import AffiliatesPanel from '@/components/AffiliatesPanel';
import AffiliateStatementsPanel from '@/components/AffiliateStatementsPanel';

type Section = 'payouts' | 'statements';

export default function AffiliateDashboardClient({ email }: { email: string }) {
	const router = useRouter();
	const [section, setSection] = useState<Section>('payouts');
	const signOut = async () => {
		await fetch('/api/dashboard/signout', { method: 'POST', credentials: 'include' });
		router.push('/auth/logout');
	};
	const navigation = [
		{ id: 'payouts' as const, label: 'Affiliate Payouts', icon: HandCoins },
		{ id: 'statements' as const, label: 'PDF Statements', icon: FileText },
	];
	return (
		<main id='main-content' className='min-h-screen bg-[#efefef] pb-24 text-[#1f1f1f] lg:pb-0'>
			<div className='mx-auto grid w-full max-w-[1536px] gap-6 px-4 py-5 sm:px-6 sm:py-8 lg:grid-cols-[260px_minmax(0,1fr)]'>
				<aside className='hidden h-fit rounded-2xl border border-black/5 bg-white p-5 shadow-sm lg:block'>
					<div className='mb-8 flex items-center gap-3'>
						<div className='flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111] font-bold text-white'>P</div>
						<div><p className='font-semibold'>Puretide</p><p className='text-xs text-[#595959]'>Dashboard</p></div>
					</div>
					<nav aria-label='Affiliate dashboard sections' className='space-y-2'>
						{navigation.map(({ id, label, icon: Icon }) => (
							<button key={id} type='button' onClick={() => setSection(id)} aria-current={section === id ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium ${section === id ? 'bg-deep-tidal-teal text-white' : 'border border-black/5 text-[#4a4a4a] hover:bg-eucalyptus-50'}`}>
								<Icon className='h-4 w-4' aria-hidden='true' />{label}
							</button>
						))}
					</nav>
					<div className='mt-8 border-t border-black/10 pt-5'>
						<p className='mb-3 break-all text-xs text-[#595959]'>{email}</p>
						<button type='button' onClick={signOut} className='flex w-full items-center gap-3 rounded-xl border border-rose-100 px-4 py-3 text-left text-sm font-medium text-rose-600 hover:bg-rose-50'>
							<LogOut className='h-4 w-4' aria-hidden='true' />Sign out
						</button>
					</div>
				</aside>
				<div className='min-w-0'>
					<header className='mb-5 flex items-center justify-between gap-3 rounded-2xl border border-black/5 bg-white px-4 py-3 shadow-sm lg:hidden'>
						<div><p className='text-xs font-medium uppercase tracking-wide text-[#595959]'>Puretide dashboard</p><p className='font-semibold'>{section === 'payouts' ? 'Affiliate Payouts' : 'PDF Statements'}</p></div>
						<button type='button' onClick={signOut} aria-label='Sign out' className='rounded-xl border border-black/10 p-2.5 text-[#595959]'><LogOut className='h-5 w-5' /></button>
					</header>
					<div className='mb-4 break-all px-1 text-xs text-[#595959] lg:hidden'>Signed in as {email}</div>
					{section === 'payouts' ? <AffiliatesPanel /> : <AffiliateStatementsPanel />}
				</div>
			</div>
			<nav aria-label='Affiliate dashboard sections' className='fixed inset-x-0 bottom-0 z-30 flex border-t border-black/10 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur lg:hidden'>
				{navigation.map(({ id, label, icon: Icon }) => (
					<button key={id} type='button' onClick={() => setSection(id)} aria-current={section === id ? 'page' : undefined} className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium ${section === id ? 'text-deep-tidal-teal' : 'text-[#595959]'}`}>
						<Icon className='h-5 w-5' aria-hidden='true' />{label}
					</button>
				))}
			</nav>
		</main>
	);
}
