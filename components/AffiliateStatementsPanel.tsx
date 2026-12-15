'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Download, FileText } from 'lucide-react';
import type { AffiliateReport } from '@/lib/affiliateCommissions';
import { buildAffiliateStatement, type AffiliateStatementPeriod } from '@/lib/affiliateStatement';

const currentMonth = () => {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
	return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`;
};
const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

export default function AffiliateStatementsPanel() {
	const [month, setMonth] = useState(currentMonth);
	const [period, setPeriod] = useState<AffiliateStatementPeriod>('first');
	const [code, setCode] = useState('');
	const [report, setReport] = useState<AffiliateReport | null>(null);
	const [loading, setLoading] = useState(true);
	const [downloading, setDownloading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const response = await fetch(`/api/dashboard/affiliates?month=${encodeURIComponent(month)}`, { credentials: 'include', cache: 'no-store' });
				const data = (await response.json()) as { ok?: boolean; report?: AffiliateReport; error?: string };
				if (!response.ok || !data.ok || !data.report) throw new Error(data.error ?? 'Could not load affiliates.');
				if (cancelled) return;
				setReport(data.report);
				setCode((current) => data.report?.affiliates.some((affiliate) => affiliate.code === current) ? current : (data.report?.affiliates[0]?.code ?? ''));
			} catch (loadError) {
				if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Could not load affiliates.');
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => { cancelled = true; };
	}, [month]);

	const statement = report && code ? buildAffiliateStatement(report, code, period) : null;
	const changeMonth = (value: string) => {
		setMonth(value);
		setReport(null);
		setLoading(true);
		setError(null);
	};
	const download = async () => {
		if (!statement) return;
		setDownloading(true);
		setError(null);
		try {
			const query = new URLSearchParams({ month, period, code });
			const response = await fetch(`/api/dashboard/affiliates/pdf?${query}`, { credentials: 'include', cache: 'no-store' });
			if (!response.ok) {
				const data = await response.json() as { error?: string };
				throw new Error(data.error ?? 'Could not generate the PDF.');
			}
			const blob = await response.blob();
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = `puretide-affiliate-${code}-${statement.startDate}-to-${statement.endDate}.pdf`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			window.setTimeout(() => URL.revokeObjectURL(url), 1000);
		} catch (downloadError) {
			setError(downloadError instanceof Error ? downloadError.message : 'Could not generate the PDF.');
		} finally {
			setDownloading(false);
		}
	};

	return (
		<section className='rounded-2xl border border-black/5 bg-white p-5 shadow-sm sm:p-6'>
			<div className='mb-6 flex items-start gap-3'>
				<div className='rounded-xl bg-eucalyptus-50 p-2.5 text-deep-tidal-teal'><FileText className='h-5 w-5' aria-hidden='true' /></div>
				<div><h1 className='text-xl font-semibold'>PDF Statements</h1><p className='mt-1 text-sm text-[#595959]'>Download a statement for one affiliate code and a half-month period.</p></div>
			</div>
			<div className='grid gap-4 sm:grid-cols-3'>
				<label className='block text-sm font-medium text-[#3f3f3f]'>Month
					<span className='mt-2 flex items-center gap-2 rounded-xl border border-black/10 px-3 py-2.5'><CalendarDays className='h-4 w-4 text-[#595959]' /><input type='month' value={month} onChange={(event) => changeMonth(event.target.value)} className='min-w-0 w-full bg-transparent outline-none' /></span>
				</label>
				<label className='block text-sm font-medium text-[#3f3f3f]'>Period
					<select value={period} onChange={(event) => setPeriod(event.target.value as AffiliateStatementPeriod)} className='mt-2 w-full rounded-xl border border-black/10 bg-white px-3 py-2.5 outline-none focus:border-deep-tidal-teal'>
						<option value='first'>1st to 15th</option><option value='second'>16th to month end</option>
					</select>
				</label>
				<label className='block text-sm font-medium text-[#3f3f3f]'>Affiliate email / code
					<select value={code} onChange={(event) => setCode(event.target.value)} disabled={loading || !report?.affiliates.length} className='mt-2 w-full rounded-xl border border-black/10 bg-white px-3 py-2.5 outline-none focus:border-deep-tidal-teal disabled:opacity-50'>
						{report?.affiliates.map((affiliate) => <option key={affiliate.code} value={affiliate.code}>{affiliate.affiliateLoginEmail ?? 'No login email'} · {affiliate.code}</option>)}
					</select>
				</label>
			</div>
			{error && <p role='alert' className='mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800'>{error}</p>}
			{loading ? <p className='mt-6 text-sm text-[#595959]'>Loading affiliates…</p> : statement ? (
				<div className='mt-6 rounded-2xl border border-black/5 bg-[#f8f8fa] p-5'>
					<p className='text-sm font-semibold'>{statement.affiliateName} · {statement.code}</p>
					<p className='mt-1 text-sm text-[#595959]'>{statement.startDate} to {statement.endDate}</p>
					<div className='mt-5 grid gap-3 sm:grid-cols-3'>
						<div><p className='text-xs text-[#595959]'>Conversions</p><p className='mt-1 text-lg font-semibold'>{statement.conversions}</p></div>
						<div><p className='text-xs text-[#595959]'>Confirmed commission</p><p className='mt-1 text-lg font-semibold text-deep-tidal-teal'>{money.format(statement.confirmedCommission)}</p></div>
						<div><p className='text-xs text-[#595959]'>Pending commission</p><p className='mt-1 text-lg font-semibold'>{money.format(statement.pendingCommission)}</p></div>
					</div>
				</div>
			) : <p className='mt-6 text-sm text-[#595959]'>No affiliate codes are available for this month.</p>}
			<button type='button' onClick={download} disabled={!statement || loading || downloading} className='mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-deep-tidal-teal px-5 py-3 text-sm font-semibold text-white hover:bg-deep-tidal-teal-600 disabled:cursor-not-allowed disabled:opacity-50'>
				<Download className='h-4 w-4' aria-hidden='true' />{downloading ? 'Generating PDF…' : 'Download PDF statement'}
			</button>
			<p className='mt-3 text-xs text-[#595959]'>Statements show paid commission separately from pending orders and do not include customer names.</p>
		</section>
	);
}
