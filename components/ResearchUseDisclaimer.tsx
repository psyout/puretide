export default function ResearchUseDisclaimer() {
	return (
		<section className='bg-white px-6 pb-16 sm:px-10'>
			<div className='max-w-[900px] mx-auto bg-white border-2 border-[#dde8ed] rounded-xl px-6 py-6 md:px-10 md:py-9 shadow-[0_4px_32px_rgba(28,72,85,0.06)]'>
				<div className='flex items-start gap-[18px] mb-7'>
					<div className='text-2xl flex-shrink-0 mt-0.5' aria-hidden='true'>⚠️</div>
					<h2 className='text-[14px] font-extrabold tracking-[0.16em] uppercase text-[#1C4855]'>Important: Research Use Only. Please Read Carefully.</h2>
				</div>
				<div className='bg-[rgba(210,191,160,0.1)] border border-[rgba(210,191,160,0.4)] rounded-lg px-6 py-5 mb-6'>
					<h3 className='text-[11px] font-bold tracking-[0.16em] uppercase text-[#1C4855] mb-2.5'>Potential Side Effects to Be Aware Of</h3>
					<p className='text-[13px] text-[#3a6070] mb-3 leading-[1.7]'>
						As with any research compound, some individuals may experience reactions. Commonly noted in research literature:
					</p>
					<div className='flex flex-wrap gap-2'>
						{['Histamine reaction', 'Localised redness', 'Itching at injection site', 'Facial flushing', 'Temporary warmth'].map((tag) => (
							<span
								key={tag}
								className='text-[11px] font-semibold px-3 py-1.5 rounded bg-[rgba(210,191,160,0.2)] border border-[rgba(210,191,160,0.4)] text-[#3a6070] tracking-[0.04em]'>
								{tag}
							</span>
						))}
					</div>
				</div>
				<div>
					<p className='text-[15px] text-[#3a6070] leading-[1.85] mb-4'>
						All PureTide products are intended for research purposes only and are not approved by Health Canada or the FDA for human or animal consumption. The information on this
						page is provided for educational purposes only and does not constitute medical advice, diagnosis, or treatment recommendations.
					</p>
					<p className='text-[15px] text-[#3a6070] leading-[1.85] mb-4'>
						We are not doctors, pharmacists, or licensed healthcare providers. Nothing on this website should be interpreted as a suggestion to use these compounds on yourself or
						others. Always consult a qualified healthcare professional before beginning any new protocol.
					</p>
					<p className='text-[15px] text-[#3a6070] leading-[1.85] mb-0'>Do your own research. Be informed. Your health decisions are your own.</p>
				</div>
			</div>
		</section>
	);
}
