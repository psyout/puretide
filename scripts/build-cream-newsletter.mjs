import fs from 'node:fs';
import path from 'node:path';

// Rates verified against the active PUREFIRE promotion on 2026-12-16.
const products = [
	['5-Amino-1MQ', '5-amino', '5-amino.webp', 40, 80, '50 mg'],
	['Tirzepatide', 'tirzepatide', 'tirzepatide.webp', 40, 110, '30 mg'],
	['Epitalon', 'epitalon', 'v17.webp', 40, 95, '50 mg'],
	['Cartalax', 'cartalax', 'cartalax.webp', 40, 70, ''],
	['CJC-1295', 'cjc-without-dac', 'v12.webp', 30, 55, '10 mg'],
	['Ipamorelin', 'ipamorelin', 'v04.webp', 30, 70, '10 mg'],
	['GLOW', 'glow-stack', 'glow-stack.webp', 30, 125, ''],
];
const ink = '#123b46';
const type = "Matimo,'Trebuchet MS',Arial,sans-serif";
const cardColors = ['#a9cbd2', '#c8d9d7', '#c4d5c6', '#b5d2dd', '#d5ded7', '#b9d6d2', '#b4d1dc'];
const promoLanding = 'https://puretide.ca/?promo=PUREFIRE#products';

function productCard([name, slug, image, discount, price, size], assets, index, right = false, send = false) {
	const link = `https://puretide.ca/product/${slug}?promo=PUREFIRE`;
	const sale = (price * (1 - discount / 100)).toFixed(2);
	const outer = send ? 'div' : 'td';
	return `<${outer} class="grid-cell" ${send ? '' : 'width="50%" valign="top"'} style="${send ? 'flex:1 1 260px;min-width:0;box-sizing:border-box;padding:0 8px 16px' : `width:50%;padding:0 ${right ? '0' : '8px'} 16px ${right ? '8px' : '0'}`}">
    <a href="${link}" aria-label="View ${name}${size ? ` ${size}` : ''}, regular price ${price.toFixed(2)} CAD, PUREFIRE price ${sale} CAD" style="display:block;text-decoration:none">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#315b61" style="width:100%;border-collapse:separate;border-spacing:0;border-radius:10px;overflow:hidden;background-color:#315b61">
      <tr><td class="card-visual" height="182" align="center" valign="middle" style="height:182px;background:${cardColors[index]};border-radius:10px 10px 0 0">
        <table role="presentation" class="visual-layout" width="100%" height="182" cellpadding="0" cellspacing="0" style="width:100%;height:182px;table-layout:fixed">
          <tr>
            <td width="58" style="width:58px"></td>
            <td align="center" valign="middle"><img class="card-image" src="${assets}bottles/${image}" width="116" height="116" alt="${name}" style="display:block;width:116px;height:116px;object-fit:contain;border:0"></td>
            <td width="58" align="right" valign="top" style="width:58px;padding:10px 10px 0 0">
              <table role="presentation" width="48" height="48" cellpadding="0" cellspacing="0" style="width:48px;height:48px;border-radius:50%;background:#fff"><tr><td align="center" valign="middle" style="color:${ink};font-size:15px;font-weight:700;line-height:1">${discount}%<span style="display:block;margin-top:2px;font-size:8px;letter-spacing:.5px">OFF</span></td></tr></table>
            </td>
          </tr>
        </table>
      </td></tr>
      <tr><td align="left" bgcolor="#315b61" style="height:100px;padding:10px 15px;background-color:#315b61;border-radius:0 0 10px 10px">
        <h3 class="card-title" style="margin:0 0 12px;color:#fff;font-size:17px;font-weight:600;line-height:1.15;min-height:20px">${name}${size ? ` <span style="margin-left:5px;color:#c4dada;font-size:11px;font-weight:500;white-space:nowrap">${size}</span>` : ''}</h3>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td width="56%" valign="middle" style="width:56%;color:#fff;white-space:nowrap"><del style="display:block;margin-bottom:3px;color:#bbd1d0;font-size:12px;line-height:1.1">$${price.toFixed(2)}</del><strong class="sale-price" style="color:#fff;font-size:23px;font-weight:800;line-height:1">$${sale}</strong><span style="margin-left:3px;color:#c4dada;font-size:9px">CAD</span></td>
          <td width="44%" align="right" valign="middle" style="width:44%;padding-left:8px"><table role="presentation" width="100%" height="38" cellpadding="0" cellspacing="0" bgcolor="${ink}" style="width:100%;height:38px;background-color:${ink};border-radius:5px"><tr><td align="center" valign="middle"><img src="${assets}newsletter/cart-icon-2x.png" width="20" height="20" alt="" style="display:block;width:20px;height:20px;border:0"></td></tr></table></td>
        </tr></table>
      </td></tr>
    </table>
    </a>
  </${outer}>`;
}

function productGrid(assets, send = false) {
	let rows = '';
	for (let i = 0; i < products.length; i += 2) {
		const left = productCard(products[i], assets, i, false, send);
		const right = products[i + 1]
			? productCard(products[i + 1], assets, i + 1, true, send)
			: `<${send ? 'div' : 'td'} class="grid-cell" ${send ? '' : 'width="50%" valign="top"'} style="${send ? 'flex:1 1 260px;min-width:0;box-sizing:border-box;padding:0 8px 16px' : 'width:50%;padding:0 0 16px 8px'}">
      <a href="${promoLanding}" aria-label="Explore all Pure Tide products" style="display:block;text-decoration:none">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${ink}" style="width:100%;border-collapse:collapse;background-color:${ink}">
        <tr><td class="card-visual" height="182" align="center" valign="middle" bgcolor="${ink}" style="height:182px;padding:0 13px;background-color:${ink}">
          <p class="promise-heading" style="margin:0 0 9px;color:#f2f8f7;font-size:11px;font-weight:700;letter-spacing:1.4px;text-align:left">THE PURE TIDE PROMISE</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;text-align:left">
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/maple-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #a9cbd2;color:#f2f8f7;font-size:12px;font-weight:600;line-height:1.25">Proudly Canadian</td></tr>
            <tr><td colspan="3" height="7" style="height:7px;font-size:0;line-height:0"></td></tr>
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/lab-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #82b5ba;color:#cce0df;font-size:12px;font-weight:600;line-height:1.25">Independently lab tested</td></tr>
            <tr><td colspan="3" height="7" style="height:7px;font-size:0;line-height:0"></td></tr>
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/shipping-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #c4d5c6;color:#e1ebe8;font-size:12px;font-weight:600;line-height:1.25">Free shipping over $300</td></tr>
          </table>
        </td></tr>
        <tr><td align="left" bgcolor="${ink}" style="height:100px;padding:10px 15px;background-color:${ink}">
          <p class="card-title" style="margin:0 0 11px;color:#fff;font-size:17px;font-weight:600;line-height:1.15;min-height:20px">Keep exploring</p>
          <table role="presentation" width="100%" height="40" cellpadding="0" cellspacing="0" style="width:100%;height:40px;background:#f7fbfa;border-radius:4px"><tr><td align="center" valign="middle" style="color:${ink};font-size:11px;font-weight:700;letter-spacing:.4px">SHOP THE COLLECTION</td></tr></table>
        </td></tr>
      </table></a></${send ? 'div' : 'td'}>`;
		rows += send ? left + right : `<tr>${left}${right}</tr>`;
	}
	return rows;
}

function ingredientList(items) {
	return items
		.map(
			(item) =>
				`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse"><tr><td width="20" valign="middle" style="width:20px;padding:6px 0;color:#72a6aa;font-size:13px;line-height:1">●</td><td valign="middle" style="padding:6px 0;color:${ink};font-size:16px;font-weight:600;line-height:1.35">${item}</td></tr></table>`,
		)
		.join('');
}

function renderPlainText() {
	const picks = products.map(([name, slug, , discount, price, size]) => {
		const sale = (price * (1 - discount / 100)).toFixed(2);
		return `${name}${size ? ` ${size}` : ''} — ${discount}% off, $${sale} CAD (regular $${price.toFixed(2)} CAD)\nhttps://puretide.ca/product/${slug}?promo=PUREFIRE`;
	});
	return `Hi {{first_name}},

A little thank-you from us to you: the Pure Tide Fire Sale is on new and exclusive products. The offer ends Monday at midnight.

Use PUREFIRE at checkout.
Shop the sale: ${promoLanding}

NEW ARRIVAL
GHK-CU Cream 50mg — $29.99 CAD with PUREFIRE (regular $39.99 CAD, 25% off)
Rich texture, smooth finish. Made with GHK-CU copper peptide, vitamin E, aloe vera, collagen and elastin, wheat germ oil, sunflower seed oil, squalane and glycerin.
https://puretide.ca/product/ghk-cu-cream?promo=PUREFIRE

MORE TO EXPLORE
${picks.join('\n\n')}

Shop the full collection: ${promoLanding}

Research compounds are for laboratory and bench research only.
You are receiving this because you subscribed to Pure Tide updates.

{{postal_address}}
Unsubscribe: {{unsubscribe_url}}
`;
}

function render(assets, preview, send = false) {
	const thankYou = preview ? 'A LITTLE THANK-YOU, FROM US TO YOU' : 'A LITTLE THANK-YOU, {{first_name}}, FROM US TO YOU';
	const footer = preview
		? 'Design preview. The sent email will include your business mailing address and unsubscribe link.'
		: '{{postal_address}}<br><a href="{{unsubscribe_url}}" style="color:#6a8084">Unsubscribe</a>';
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PUREFIRE | Pure Tide Fire Sale</title>
<style>
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-regular-webfont.woff2') format('woff2');font-weight:400}
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-medium-webfont.woff2') format('woff2');font-weight:500}
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-semibold-webfont.woff2') format('woff2');font-weight:600}
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-bold-webfont.woff2') format('woff2');font-weight:700}
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-extrabold-webfont.woff2') format('woff2');font-weight:800}
@font-face{font-family:Matimo;src:url('${assets}fonts/matimo-black-webfont.woff2') format('woff2');font-weight:900}
@media only screen and (max-width:660px){.shell{width:100%!important}}
@media only screen and (max-width:620px){
.side{padding-left:22px!important;padding-right:22px!important}
.hero-copy{padding:24px 18px!important}.hero-copy h2{font-size:32px!important}
.ocean-hero{height:300px!important}.ocean-title{font-size:52px!important}.ocean-subtitle{font-size:24px!important}.ocean-copy{font-size:15px!important}
.offer-code{font-size:42px!important}
.grid-wrap{padding-left:16px!important;padding-right:16px!important}
}
@media only screen and (max-width:460px){
.grid-cell{display:block!important;width:100%!important;box-sizing:border-box!important;padding:0 0 16px!important}
.card-visual,.visual-layout{height:218px!important}.card-image{width:148px!important;height:148px!important}.card-title{font-size:19px!important}
.promise-heading{font-size:13px!important;margin-bottom:14px!important}.promise-icon-cell{width:30px!important}.promise-icon{width:26px!important;height:26px!important}.promise-copy{font-size:14px!important}
}
@media only screen and (max-width:440px){
.stack{display:block!important;width:100%!important;box-sizing:border-box!important}
.hero-copy{padding:24px!important}.hero-copy h2{font-size:32px!important;margin:13px 0 10px!important}.cream-title-break{display:none!important}
.cream-description{margin-bottom:20px!important}.cream-cta{display:block!important;width:100%!important;box-sizing:border-box!important;text-align:center!important}
.ingredient-col{padding-left:0!important;padding-top:8px!important}
}
</style></head>
<body style="margin:0;padding:0;background:#e8efef;color:${ink};font-family:${type}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px">The Pure Tide Fire Sale ends Monday at midnight. Discover our new GHK-CU cream and seven selected products with PUREFIRE.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8efef"><tr><td align="center" style="padding:26px 10px 38px">
<table role="presentation" class="shell" width="${send ? '100%' : '640'}" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;border-collapse:collapse;background-color:#fff">
<tr><td class="side" align="center" bgcolor="${ink}" style="padding:15px 36px;background-color:${ink};color:#dbe8e7;font-size:10px;font-weight:600;letter-spacing:1.5px;text-align:center">EXCLUSIVE FOR OUR CUSTOMERS</td></tr>
<tr><td align="center" style="padding:28px 22px 26px"><a href="https://puretide.ca/"><img src="${assets}newsletter/puretide-horizontal-logo-2x.png" width="252" height="40" alt="Pure Tide" style="display:block;width:252px;height:40px;border:0"></a></td></tr>
<tr><td align="center" class="side ocean-hero" height="280" background="${assets}newsletter/tide-water-hero-clean.jpg" style="height:280px;padding:0 ${send ? '22px' : '46px'};background-color:#e8f2f4;background-image:url('${assets}newsletter/tide-water-hero-clean.jpg');background-size:cover;background-position:center;color:${ink}">
  <!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:640px;height:280px"><v:fill type="frame" src="${assets}newsletter/tide-water-hero-clean.jpg" color="#e8f2f4"/><v:textbox inset="0,0,0,0"><![endif]-->
  <p style="margin:0 0 17px;color:#4e747a;font-size:12px;font-weight:700;letter-spacing:2.5px">${thankYou}</p>
  <h1 class="ocean-title" style="margin:0 auto 6px;color:${ink};font-size:${send ? '42px;font-size:clamp(36px,9vw,72px)' : '72px'};font-weight:900;letter-spacing:-2px;line-height:1">FIRE SALE</h1>
  <p class="ocean-subtitle" style="margin:0 0 15px;color:${ink};font-size:28px;font-weight:600;line-height:1.15">On new and exclusive products</p>
  <p class="ocean-copy" style="margin:0;color:#315b63;font-size:17px;font-weight:500;line-height:1.5">Featuring our new GHK-CU cream and seven selected products</p>
  <!--[if gte mso 9]></v:textbox></v:rect><![endif]-->
</td></tr>
<tr><td align="center" class="side" bgcolor="${ink}" style="padding:22px 36px 23px;background-color:${ink}">
  <p style="margin:0 0 9px;color:#b9dcda;font-size:20px;font-weight:800;letter-spacing:1.5px;line-height:1.25">ENDS MONDAY AT MIDNIGHT</p>
  <table role="presentation" width="340" cellpadding="0" cellspacing="0" align="center" style="width:100%;max-width:340px;margin:0 auto 11px;border-collapse:separate;border-spacing:0">
    <tr><td colspan="4" align="center" style="padding:0 0 8px;color:#cce0df;font-size:13px;line-height:1.4">Have a promo code?</td></tr>
    <tr>
      <td width="71" style="width:71px;font-size:0;line-height:0">&nbsp;</td>
      <td align="center" bgcolor="#ffffff" style="padding:10px 6px;border:1px solid #dfe4e5;border-radius:6px;background-color:#ffffff;color:${ink};font-size:18px;font-weight:700;letter-spacing:.4px;line-height:1.2">PUREFIRE</td>
      <td width="7" style="width:7px;font-size:0;line-height:0">&nbsp;</td>
      <td width="64" align="center" bgcolor="#91a2a6" style="width:64px;padding:0;border-radius:6px;background-color:#91a2a6;color:#ffffff;font-size:12px;font-weight:700;letter-spacing:.4px;line-height:1.2"><a href="${promoLanding}" aria-label="Shop with PUREFIRE promo code" style="display:block;padding:10px 4px;color:#ffffff;text-decoration:none">APPLY</a></td>
    </tr>
  </table>
  <p style="margin:0 0 18px;color:#cce0df;font-size:14px;line-height:1.5">Enter this code in the promo code field at checkout to see your savings.</p>
  <a href="${promoLanding}" style="display:inline-block;padding:12px 21px;background:#fff;color:${ink};font-size:12px;font-weight:700;letter-spacing:.5px;text-decoration:none;border-radius:4px">SHOP THE SALE</a>
</td></tr>
<tr><td>${send ? '<div style="display:flex;flex-wrap:wrap;flex-direction:row-reverse;width:100%">' : '<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0"><tr>'}
  <${send ? 'div' : 'td'} class="stack" dir="ltr" ${send ? '' : 'width="50%"'} height="320" align="right" valign="top" background="${assets}newsletter/ghk-cu-cream-hero.jpg" role="img" aria-label="Pure Tide GHK-CU Copper Peptide Cream, 50mg" style="${send ? 'flex:1 1 280px;min-width:0;box-sizing:border-box;' : 'width:50%;'}height:320px;background-color:#e9e2dc;background-image:url('${assets}newsletter/ghk-cu-cream-hero.jpg');background-size:cover;background-position:center">
    <!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:320px;height:320px"><v:fill type="frame" src="${assets}newsletter/ghk-cu-cream-hero.jpg" color="#e9e2dc"/><v:textbox inset="0,0,0,0"><![endif]-->
    <table role="presentation" width="100%" height="320" cellpadding="0" cellspacing="0"><tr><td align="right" valign="top" style="padding:16px">
      <table role="presentation" width="60" height="60" cellpadding="0" cellspacing="0" style="width:60px;height:60px;border-radius:50%;background:#ffffff"><tr><td align="center" valign="middle" style="color:${ink};font-size:18px;font-weight:700;line-height:1">25%<span style="display:block;margin-top:2px;font-size:9px;letter-spacing:.5px">OFF</span></td></tr></table>
    </td></tr></table>
    <!--[if gte mso 9]></v:textbox></v:rect><![endif]-->
  </${send ? 'div' : 'td'}>
  <${send ? 'div' : 'td'} class="stack hero-copy" dir="ltr" ${send ? '' : 'width="50%" valign="middle"'} style="${send ? 'flex:1 1 280px;min-width:0;box-sizing:border-box;' : 'width:50%;'}padding:30px 26px 28px 36px">
    <p style="margin:0;color:#6b898e;font-size:11px;font-weight:700;letter-spacing:2px">NEW ARRIVAL</p>
    <h2 style="margin:18px 0 12px;color:${ink};font-size:38px;font-weight:600;letter-spacing:-1.2px;line-height:1.05">GHK-CU<br class="cream-title-break"> <span style="white-space:nowrap">Cream <span style="font-size:14px;font-weight:600;letter-spacing:0">50mg</span></span></h2>
    <p class="cream-description" style="margin:0 0 8px;color:#48656a;font-size:15px;font-weight:500;line-height:1.45">Rich texture, smooth finish</p>
    <p style="margin:0 0 4px"><del style="color:#6b898e;font-size:14px;line-height:1.2">$39.99 CAD</del></p>
    <p style="margin:0 0 20px;color:${ink};font-size:26px;font-weight:800;line-height:1">$29.99 <span style="font-size:12px;font-weight:600">CAD</span></p>
    <a class="cream-cta" href="https://puretide.ca/product/ghk-cu-cream?promo=PUREFIRE" style="display:inline-block;padding:13px 18px;background-color:${ink};color:#fff;font-size:12px;font-weight:700;letter-spacing:.6px;text-decoration:none;border-radius:4px">SHOP THE CREAM</a>
  </${send ? 'div' : 'td'}>
${send ? '</div>' : '</tr></table>'}</td></tr>
<tr><td class="side" style="padding:30px ${send ? '18px' : '36px'} 34px;background:#f5f8f8">
  <p style="margin:0 0 15px;color:#5d8085;font-size:11px;font-weight:700;letter-spacing:2px">A CLOSER LOOK / INSIDE THE CREAM</p>
  ${send ? '<div style="display:flex;flex-wrap:wrap;width:100%">' : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>'}
    <${send ? 'div' : 'td'} class="stack" ${send ? '' : 'width="50%" valign="top"'} style="${send ? 'flex:1 1 240px;min-width:0;box-sizing:border-box;padding:0;' : 'width:50%;padding:0 18px 0 0'}">${ingredientList(['GHK-CU copper peptide', 'Vitamin E', 'Aloe vera', 'Collagen &amp; elastin'])}</${send ? 'div' : 'td'}>
    <${send ? 'div' : 'td'} class="stack ingredient-col" ${send ? '' : 'width="50%" valign="top"'} style="${send ? 'flex:1 1 240px;min-width:0;box-sizing:border-box;padding:0;' : 'width:50%;padding:0 0 0 18px'}">${ingredientList(['Wheat germ oil', 'Sunflower seed oil', 'Squalane', 'Glycerin'])}</${send ? 'div' : 'td'}>
  ${send ? '</div>' : '</tr></table>'}
</td></tr>
<tr><td class="side" bgcolor="${ink}" style="padding:38px 36px 23px;background-color:${ink}">
  <p style="margin:0 0 7px;color:#b6d4d4;font-size:11px;font-weight:700;letter-spacing:2px">THE PUREFIRE SELECTION</p>
  <h2 style="margin:0 0 9px;color:#ffffff;font-size:37px;font-weight:600;letter-spacing:-1px;line-height:1.1">More to explore</h2>
  <p style="margin:0;color:#c5dddd;font-size:14px;line-height:1.6">Seven selected products, one code at checkout</p>
</td></tr>
<tr><td class="grid-wrap" bgcolor="${ink}" style="padding:0 ${send ? '16px' : '28px'} 20px;background-color:${ink}">${send ? `<div style="display:flex;flex-wrap:wrap;width:100%;background-color:${ink}">${productGrid(assets, true)}</div>` : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${ink}" style="width:100%;border-collapse:collapse;background-color:${ink}">${productGrid(assets)}</table>`}</td></tr>
<tr><td align="center" class="side" style="padding:28px 36px 32px;background:#f5f8f8;color:#6a8084;font-size:11px;line-height:1.65">
  <p style="margin:0 0 8px">Research compounds are for laboratory and bench research only.</p>
  <p style="margin:0 0 8px">You are receiving this because you subscribed to Pure Tide updates.</p>
  <p style="margin:0">${footer}</p>
</td></tr>
</table></td></tr></table></body></html>`;
}

const root = path.resolve(import.meta.dirname, '..');
const sendReady = path.join(root, 'outputs/amino-engine/puretide-cream-newsletter-send.html');
const plainText = path.join(root, 'outputs/amino-engine/puretide-cream-newsletter-plain.txt');
fs.mkdirSync(path.dirname(sendReady), { recursive: true });
fs.writeFileSync(sendReady, render('https://puretide.ca/', false, true).replace(/<style>[\s\S]*?<\/style>/, ''));
fs.writeFileSync(plainText, renderPlainText());
console.log(`Updated ${sendReady} and ${plainText}`);
