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

function productCard([name, slug, image, discount, price, size], assets, index, right = false) {
	const link = `https://puretide.ca/product/${slug}`;
	const sale = (price * (1 - discount / 100)).toFixed(2);
	return `<td class="grid-cell" width="50%" valign="top" style="width:50%;padding:0 ${right ? '0' : '8px'} 16px ${right ? '8px' : '0'}">
    <a href="${link}" aria-label="View ${name}${size ? ` ${size}` : ''}, regular price ${price.toFixed(2)} CAD, PUREFIRE price ${sale} CAD" style="display:block;text-decoration:none">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:separate;border-spacing:0;border-radius:10px;overflow:hidden;background:#315b61">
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
      <tr><td align="left" style="height:100px;padding:10px 15px;background:#315b61;border-radius:0 0 10px 10px">
        <h3 class="card-title" style="margin:0 0 12px;color:#fff;font-size:17px;font-weight:600;line-height:1.15;min-height:20px">${name}${size ? ` <span style="margin-left:5px;color:#c4dada;font-size:11px;font-weight:500;white-space:nowrap">${size}</span>` : ''}</h3>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td width="56%" valign="middle" style="width:56%;color:#fff;white-space:nowrap"><del style="display:block;margin-bottom:3px;color:#bbd1d0;font-size:12px;line-height:1.1">$${price.toFixed(2)}</del><strong class="sale-price" style="color:#fff;font-size:23px;font-weight:800;line-height:1">$${sale}</strong><span style="margin-left:3px;color:#c4dada;font-size:9px">CAD</span></td>
          <td width="44%" align="right" valign="middle" style="width:44%;padding-left:8px"><table role="presentation" width="100%" height="38" cellpadding="0" cellspacing="0" style="width:100%;height:38px;background:${ink};border-radius:5px"><tr><td align="center" valign="middle"><img src="${assets}newsletter/cart-icon-2x.png" width="20" height="20" alt="" style="display:block;width:20px;height:20px;border:0"></td></tr></table></td>
        </tr></table>
      </td></tr>
    </table>
    </a>
  </td>`;
}

function productGrid(assets) {
	let rows = '';
	for (let i = 0; i < products.length; i += 2) {
		const left = productCard(products[i], assets, i);
		const right = products[i + 1]
			? productCard(products[i + 1], assets, i + 1, true)
			: `<td class="grid-cell" width="50%" valign="top" style="width:50%;padding:0 0 16px 8px">
      <a href="https://puretide.ca/#products" aria-label="Explore all Pure Tide products" style="display:block;text-decoration:none">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;background:transparent">
        <tr><td class="card-visual" height="182" align="center" valign="middle" style="height:182px;padding:0 13px;background:transparent">
          <p class="promise-heading" style="margin:0 0 9px;color:#f2f8f7;font-size:11px;font-weight:700;letter-spacing:1.4px;text-align:left">THE PURE TIDE PROMISE</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;text-align:left">
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/maple-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #a9cbd2;color:#f2f8f7;font-size:12px;font-weight:600;line-height:1.25">Proudly Canadian</td></tr>
            <tr><td colspan="3" height="7" style="height:7px;font-size:0;line-height:0"></td></tr>
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/lab-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #82b5ba;color:#cce0df;font-size:12px;font-weight:600;line-height:1.25">Independently lab tested</td></tr>
            <tr><td colspan="3" height="7" style="height:7px;font-size:0;line-height:0"></td></tr>
            <tr><td class="promise-icon-cell" width="24" valign="middle" style="width:24px"><img class="promise-icon" src="${assets}newsletter/shipping-icon-2x.png" width="22" height="22" alt="" style="display:block;width:22px;height:22px;border:0"></td><td width="8" style="width:8px"></td><td class="promise-copy" valign="middle" style="padding:3px 0 3px 7px;border-left:2px solid #c4d5c6;color:#e1ebe8;font-size:12px;font-weight:600;line-height:1.25">Free shipping over $300</td></tr>
          </table>
        </td></tr>
        <tr><td align="left" style="height:100px;padding:10px 15px;background:transparent">
          <p class="card-title" style="margin:0 0 11px;color:#fff;font-size:17px;font-weight:600;line-height:1.15;min-height:20px">Keep exploring</p>
          <table role="presentation" width="100%" height="40" cellpadding="0" cellspacing="0" style="width:100%;height:40px;background:#f7fbfa;border-radius:4px"><tr><td align="center" valign="middle" style="color:${ink};font-size:11px;font-weight:700;letter-spacing:.4px">SHOP THE COLLECTION</td></tr></table>
        </td></tr>
      </table></a></td>`;
		rows += `<tr>${left}${right}</tr>`;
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

function render(assets, preview) {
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
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px">The Pure Tide Fire Sale ends Monday at midnight. Discover our new GHK-Cu cream and seven selected products with PUREFIRE.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8efef"><tr><td align="center" style="padding:26px 10px 38px">
<table role="presentation" class="shell" width="640" cellpadding="0" cellspacing="0" style="width:640px;max-width:640px;border-collapse:collapse;background:#fff">
<tr><td class="side" style="padding:15px 36px;background:${ink};color:#dbe8e7;font-size:10px;font-weight:600;letter-spacing:1.5px">ADVANCED PEPTIDE WELLNESS <span style="float:right">EXCLUSIVE FOR OUR CUSTOMERS</span></td></tr>
<tr><td align="center" style="padding:28px 22px 26px"><a href="https://puretide.ca/"><img src="${assets}newsletter/puretide-horizontal-logo-2x.png" width="252" height="40" alt="Pure Tide" style="display:block;width:252px;height:40px;border:0"></a></td></tr>
<tr><td align="center" class="side ocean-hero" height="280" background="${assets}newsletter/tide-water-hero-clean.jpg" style="height:280px;padding:0 46px;background-color:#e8f2f4;background-image:url('${assets}newsletter/tide-water-hero-clean.jpg');background-size:cover;background-position:center;color:${ink}">
  <!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:640px;height:280px"><v:fill type="frame" src="${assets}newsletter/tide-water-hero-clean.jpg" color="#e8f2f4"/><v:textbox inset="0,0,0,0"><![endif]-->
  <p style="margin:0 0 17px;color:#4e747a;font-size:11px;font-weight:700;letter-spacing:2.5px">A LITTLE THANK-YOU, FROM US TO YOU</p>
  <h1 class="ocean-title" style="margin:0 auto 6px;color:${ink};font-size:72px;font-weight:900;letter-spacing:-2px;line-height:1">FIRE SALE</h1>
  <p class="ocean-subtitle" style="margin:0 0 15px;color:${ink};font-size:28px;font-weight:600;line-height:1.15">On new and exclusive products</p>
  <p class="ocean-copy" style="margin:0;color:#315b63;font-size:17px;font-weight:500;line-height:1.5">Featuring our new GHK-Cu cream and seven selected products</p>
  <!--[if gte mso 9]></v:textbox></v:rect><![endif]-->
</td></tr>
<tr><td align="center" class="side" style="padding:33px 36px 35px;background:${ink}">
  <p style="margin:0 0 9px;color:#b9dcda;font-size:19px;font-weight:700;letter-spacing:1.5px;line-height:1.25">ENDS MONDAY AT MIDNIGHT</p>
  <p class="offer-code" style="margin:0 0 6px;color:#fff;font-size:54px;font-weight:800;letter-spacing:2px;line-height:1.1">PUREFIRE</p>
  <p style="margin:0 0 18px;color:#cce0df;font-size:14px;line-height:1.5">Enter this code at checkout</p>
  <a href="https://puretide.ca/#products" style="display:inline-block;padding:12px 21px;background:#fff;color:${ink};font-size:12px;font-weight:700;letter-spacing:.5px;text-decoration:none">SHOP THE SALE</a>
</td></tr>
<tr><td><table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0"><tr>
  <td class="stack" dir="ltr" width="50%" height="320" align="right" valign="top" background="${assets}newsletter/ghk-cu-cream-hero.jpg" role="img" aria-label="Pure Tide GHK-Cu Copper Peptide Cream, 50mg" style="width:50%;height:320px;background-color:#e9e2dc;background-image:url('${assets}newsletter/ghk-cu-cream-hero.jpg');background-size:cover;background-position:center">
    <!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:320px;height:320px"><v:fill type="frame" src="${assets}newsletter/ghk-cu-cream-hero.jpg" color="#e9e2dc"/><v:textbox inset="0,0,0,0"><![endif]-->
    <table role="presentation" width="100%" height="320" cellpadding="0" cellspacing="0"><tr><td align="right" valign="top" style="padding:16px">
      <table role="presentation" width="60" height="60" cellpadding="0" cellspacing="0" style="width:60px;height:60px;border-radius:50%;background:#ffffff"><tr><td align="center" valign="middle" style="color:${ink};font-size:18px;font-weight:700;line-height:1">25%<span style="display:block;margin-top:2px;font-size:9px;letter-spacing:.5px">OFF</span></td></tr></table>
    </td></tr></table>
    <!--[if gte mso 9]></v:textbox></v:rect><![endif]-->
  </td>
  <td class="stack hero-copy" dir="ltr" width="50%" valign="middle" style="width:50%;padding:30px 26px 28px 36px">
    <p style="margin:0;color:#6b898e;font-size:11px;font-weight:700;letter-spacing:2px">NEW ARRIVAL</p>
    <h2 style="margin:18px 0 12px;color:${ink};font-size:38px;font-weight:600;letter-spacing:-1.2px;line-height:1.05">GHK-Cu<br class="cream-title-break"> <span style="white-space:nowrap">Cream <span style="font-size:14px;font-weight:600;letter-spacing:0">50mg</span></span></h2>
    <p class="cream-description" style="margin:0 0 8px;color:#48656a;font-size:15px;font-weight:500;line-height:1.45">Rich texture, smooth finish</p>
    <p style="margin:0 0 20px;color:${ink};font-size:26px;font-weight:800;line-height:1">$39.99 <span style="font-size:12px;font-weight:600">CAD</span></p>
    <a class="cream-cta" href="https://puretide.ca/product/ghk-cu-cream" style="display:inline-block;padding:13px 18px;background:${ink};color:#fff;font-size:12px;font-weight:700;letter-spacing:.6px;text-decoration:none">SHOP THE CREAM</a>
  </td>
</tr></table></td></tr>
<tr><td class="side" style="padding:30px 36px 34px;background:#f5f8f8">
  <p style="margin:0 0 15px;color:#5d8085;font-size:11px;font-weight:700;letter-spacing:2px">A CLOSER LOOK / INSIDE THE CREAM</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td class="stack" width="50%" valign="top" style="width:50%;padding:0 18px 0 0">${ingredientList(['GHK-Cu copper peptide', 'Vitamin E', 'Aloe vera', 'Collagen &amp; elastin'])}</td>
    <td class="stack ingredient-col" width="50%" valign="top" style="width:50%;padding:0 0 0 18px">${ingredientList(['Wheat germ oil', 'Sunflower seed oil', 'Squalane', 'Glycerin'])}</td>
  </tr></table>
</td></tr>
<tr><td class="side" style="padding:38px 36px 23px;background:${ink}">
  <p style="margin:0 0 7px;color:#b6d4d4;font-size:11px;font-weight:700;letter-spacing:2px">THE PUREFIRE SELECTION</p>
  <h2 style="margin:0 0 9px;color:#ffffff;font-size:37px;font-weight:600;letter-spacing:-1px;line-height:1.1">More to explore</h2>
  <p style="margin:0;color:#c5dddd;font-size:14px;line-height:1.6">Seven selected products, one code at checkout</p>
</td></tr>
<tr><td class="grid-wrap" style="padding:0 28px 20px;background:${ink}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${productGrid(assets)}</table></td></tr>
<tr><td align="center" class="side" style="padding:28px 36px 32px;background:#f5f8f8;color:#6a8084;font-size:11px;line-height:1.65">
  <p style="margin:0 0 8px">Research compounds are for laboratory and bench research only.</p>
  <p style="margin:0 0 8px">You are receiving this because you subscribed to Pure Tide updates.</p>
  <p style="margin:0">${footer}</p>
</td></tr>
</table></td></tr></table></body></html>`;
}

const root = path.resolve(import.meta.dirname, '..');
const local = path.join(root, 'outputs/amino-engine/puretide-cream-newsletter-mockup.html');
const publicPreview = path.join(root, 'public/previews/cream-newsletter.html');
fs.mkdirSync(path.dirname(local), { recursive: true });
fs.mkdirSync(path.dirname(publicPreview), { recursive: true });
fs.writeFileSync(local, render('../../public/', false));
fs.writeFileSync(publicPreview, render('https://puretide.ca/', true));
console.log(`Updated ${local} and ${publicPreview}`);
