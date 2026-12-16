import fs from 'node:fs';
import path from 'node:path';

// Campaign rates checked against the live PUREFIRE promotion on 2026-12-16.
const fortyPercent = [
  { name: '5-Amino-1MQ', slug: '5-amino', image: 'bottles/5-amino.webp' },
  { name: 'Tirzepatide', slug: 'tirzepatide', image: 'bottles/tirzepatide.webp' },
  { name: 'Epitalon 50 mg', slug: 'epitalon', image: 'bottles/v17.webp' },
  { name: 'Cartalax', slug: 'cartalax', image: 'bottles/cartalax.webp' },
];
const thirtyPercent = [
  { name: 'CJC-1295 10 mg', slug: 'cjc-without-dac', image: 'bottles/v12.webp' },
  { name: 'Ipamorelin 10 mg', slug: 'ipamorelin', image: 'bottles/v04.webp' },
];

function card(product, discount, assetBase, right = false) {
  return `<td class="stack card-column" width="50%" valign="top" style="width:50%;padding:0 ${right ? '0 14px 7px' : '7px 14px 0'};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border:1px solid #d8e9e8;border-collapse:separate;background:#f8fbfb;">
      <tr><td align="right" style="padding:13px 13px 0;"><span style="display:inline-block;padding:7px 10px;background:#1e5260;color:#ffffff;font-size:12px;font-weight:800;letter-spacing:.3px;">${discount}% OFF</span></td></tr>
      <tr><td align="center" style="padding:0 13px 22px;">
        <a href="https://puretide.ca/product/${product.slug}"><img class="product-image" src="${assetBase}${product.image}" width="150" height="150" alt="${product.name}" style="display:block;width:150px;height:150px;object-fit:contain;margin:0 auto;border:0;"></a>
        <h3 style="min-height:46px;margin:12px 0 7px;color:#103842;font-size:18px;line-height:1.3;">${product.name}</h3>
        <p style="margin:0 0 13px;color:#477078;font-size:11px;font-weight:700;letter-spacing:1px;">WITH CODE PUREFIRE</p>
        <a href="https://puretide.ca/product/${product.slug}" style="color:#1e5260;font-size:13px;font-weight:800;text-decoration:underline;">VIEW PRODUCT &rarr;</a>
      </td></tr>
    </table>
  </td>`;
}

function row(left, right, discount, assetBase) {
  return `<tr>${card(left, discount, assetBase)}${card(right, discount, assetBase, true)}</tr>`;
}

function render(assetBase, publicPreview) {
  const footer = publicPreview
    ? '<p style="margin:0;">Design preview. The sent newsletter will include the business mailing address and unsubscribe link.</p>'
    : '<p style="margin:0 0 8px;">{{postal_address}}</p><p style="margin:0;"><a href="{{unsubscribe_url}}" style="color:#1e5260;text-decoration:underline;">Unsubscribe</a></p>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PUREFIRE: Introducing the GHK-Cu Copper Cream</title>
  <style>
    @media only screen and (max-width:620px) {
      .shell { width:100% !important; }
      .pad { padding-left:22px !important; padding-right:22px !important; }
      .stack { display:block !important; width:100% !important; box-sizing:border-box !important; }
      .card-column { padding:0 0 14px !important; }
      .hero-title { font-size:30px !important; }
      .mobile-code { display:block !important; width:100% !important; text-align:center !important; }
      .mobile-button { display:block !important; text-align:center !important; }
      .product-image { width:140px !important; height:140px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#edf4f5;font-family:Arial,Helvetica,sans-serif;color:#103842;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;">A thank-you for our customers: 25% off the new cream and up to 40% off selected products with PUREFIRE.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#edf4f5;">
    <tr><td align="center" style="padding:25px 12px 38px;">
      <table role="presentation" class="shell" width="640" cellpadding="0" cellspacing="0" border="0" style="width:640px;max-width:640px;border-collapse:collapse;background:#ffffff;">
        <tr><td align="center" style="padding:10px 18px;background:#103842;color:#ffffff;font-size:11px;font-weight:800;letter-spacing:1.3px;">A THANK-YOU FOR OUR CUSTOMERS &nbsp;·&nbsp; USE CODE PUREFIRE</td></tr>
        <tr><td align="center" style="padding:26px 22px 24px;background:#ffffff;"><a href="https://puretide.ca/" style="text-decoration:none;"><img src="${assetBase}newsletter/puretide-horizontal-logo-2x.png" width="260" height="41" alt="Pure Tide" style="display:block;width:260px;height:41px;margin:0 auto;border:0;"></a></td></tr>
        <tr><td class="pad" style="padding:28px 36px 39px;background:#103842;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td valign="top" style="color:#91e0d8;font-size:11px;font-weight:800;letter-spacing:2px;">NEW AT PURE TIDE</td>
            <td align="right" valign="top"><span style="display:inline-block;padding:8px 11px;background:#91e0d8;color:#103842;font-size:13px;font-weight:800;white-space:nowrap;">25% OFF</span></td>
          </tr></table>
          <h1 class="hero-title" style="margin:20px 0 14px;color:#ffffff;font-size:42px;line-height:1.12;letter-spacing:-1px;">Meet GHK-Cu<br>Copper Cream.</h1>
          <p style="margin:0 0 24px;color:#dceced;font-size:16px;line-height:1.6;">Rich moisture, a silky glide and a soft, radiant finish. Discover the newest side of Pure Tide in a 50 mL cream.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #5d939a;border-collapse:separate;background:#174a57;"><tr>
            <td class="mobile-code" width="55%" style="padding:14px 18px;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:1.5px;">YOUR CODE<br><strong style="font-size:26px;line-height:1.35;letter-spacing:2px;">PUREFIRE</strong></td>
            <td class="mobile-code" width="45%" style="padding:14px 18px;color:#c9f0ed;font-size:13px;line-height:1.5;">25% off the cream.<br>Up to 40% off selected products.</td>
          </tr></table>
          <p style="margin:23px 0 0;"><a class="mobile-button" href="https://puretide.ca/product/ghk-cu-cream" style="display:inline-block;padding:15px 24px;background:#91e0d8;color:#103842;font-size:13px;font-weight:800;letter-spacing:.5px;text-decoration:none;">EXPLORE THE CREAM &rarr;</a></p>
        </td></tr>
        <tr><td style="padding:0;background:#e9e4dd;"><a href="https://puretide.ca/product/ghk-cu-cream"><img src="${assetBase}newsletter/ghk-cu-cream-hero.jpg" width="640" alt="Pure Tide GHK-Cu Copper Peptide Cream on a warm stone background" style="display:block;width:100%;max-width:640px;height:auto;border:0;"></a></td></tr>
        <tr><td class="pad" style="padding:31px 36px 35px;background:#e5f3f1;">
          <p style="margin:0 0 8px;color:#08787c;font-size:11px;font-weight:800;letter-spacing:2px;">INSIDE THE CREAM</p>
          <h2 style="margin:0 0 13px;color:#103842;font-size:25px;line-height:1.2;">Featured ingredients</h2>
          <p style="margin:0;color:#315a63;font-size:15px;line-height:1.7;">GHK-Cu copper peptide, vitamin E, aloe vera, collagen, elastin, wheat germ oil, sunflower seed oil, squalane and glycerin.</p>
          <p style="margin:16px 0 0;"><a href="https://puretide.ca/product/ghk-cu-cream" style="color:#1e5260;font-size:13px;font-weight:800;text-decoration:underline;">SEE THE CREAM &rarr;</a></p>
        </td></tr>
        <tr><td align="center" class="pad" style="padding:41px 36px 22px;background:#ffffff;">
          <p style="margin:0 0 9px;color:#08787c;font-size:11px;font-weight:800;letter-spacing:2px;">SPECIAL PRODUCTS · PUREFIRE</p>
          <h2 style="margin:0 0 11px;color:#103842;font-size:29px;line-height:1.2;">Four picks. 40% off.</h2>
          <p style="margin:0;color:#57747b;font-size:14px;line-height:1.55;">Use the same code at checkout for these featured products.</p>
        </td></tr>
        <tr><td class="pad" style="padding:0 28px 19px;background:#ffffff;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
          ${row(fortyPercent[0], fortyPercent[1], 40, assetBase)}
          ${row(fortyPercent[2], fortyPercent[3], 40, assetBase)}
        </table></td></tr>
        <tr><td align="center" class="pad" style="padding:31px 36px 22px;background:#e5f3f1;">
          <p style="margin:0 0 9px;color:#08787c;font-size:11px;font-weight:800;letter-spacing:2px;">MORE SPECIAL PRODUCTS</p>
          <h2 style="margin:0;color:#103842;font-size:29px;line-height:1.2;">Three more. 30% off.</h2>
        </td></tr>
        <tr><td class="pad" style="padding:0 28px 4px;background:#e5f3f1;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
          ${row(thirtyPercent[0], thirtyPercent[1], 30, assetBase)}
        </table></td></tr>
        <tr><td class="pad" style="padding:0 35px 34px;background:#e5f3f1;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border:1px solid #d8e9e8;border-collapse:separate;background:#ffffff;">
            <tr><td colspan="2" align="right" style="padding:13px 13px 0;"><span style="display:inline-block;padding:7px 10px;background:#1e5260;color:#ffffff;font-size:12px;font-weight:800;">30% OFF</span></td></tr>
            <tr>
            <td class="stack" width="36%" align="center" valign="middle" style="width:36%;padding:17px;"><a href="https://puretide.ca/product/glow-stack"><img src="${assetBase}bottles/glow-stack.webp" width="160" height="160" alt="GLOW Stack" style="display:block;width:160px;height:160px;object-fit:contain;margin:0 auto;border:0;"></a></td>
            <td class="stack" width="64%" valign="middle" style="width:64%;padding:18px 20px;">
              <h3 style="margin:0 0 7px;color:#103842;font-size:22px;">GLOW Stack</h3>
              <p style="margin:0 0 13px;color:#477078;font-size:11px;font-weight:700;letter-spacing:1px;">WITH CODE PUREFIRE</p>
              <a href="https://puretide.ca/product/glow-stack" style="color:#1e5260;font-size:13px;font-weight:800;text-decoration:underline;">VIEW PRODUCT &rarr;</a>
            </td>
          </tr></table>
        </td></tr>
        <tr><td align="center" class="pad" style="padding:35px 36px 37px;background:#103842;">
          <p style="margin:0 0 9px;color:#91e0d8;font-size:11px;font-weight:800;letter-spacing:2px;">ONE CODE FOR YOUR NEXT ORDER</p>
          <h2 style="margin:0 0 13px;color:#ffffff;font-size:29px;line-height:1.2;">Make it PUREFIRE.</h2>
          <p style="margin:0 0 22px;color:#dceced;font-size:14px;line-height:1.6;">Enter <strong>PUREFIRE</strong> at checkout to unlock the product discounts shown above.</p>
          <a class="mobile-button" href="https://puretide.ca/#products" style="display:inline-block;padding:15px 24px;background:#91e0d8;color:#103842;font-size:13px;font-weight:800;text-decoration:none;">EXPLORE THE CATALOG &rarr;</a>
        </td></tr>
        <tr><td align="center" class="pad" style="padding:25px 36px 30px;background:#f5f9f9;color:#688188;font-size:12px;line-height:1.7;">
          <p style="margin:0 0 8px;">Research compounds are for laboratory and bench research only.</p>
          <p style="margin:0 0 8px;">You are receiving this because you subscribed to Pure Tide updates.</p>
          ${footer}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`;
}

const projectRoot = path.resolve(import.meta.dirname, '..');
const localPath = path.join(projectRoot, 'outputs/amino-engine/puretide-cream-newsletter-mockup.html');
const publicPath = path.join(projectRoot, 'public/previews/cream-newsletter.html');
fs.mkdirSync(path.dirname(localPath), { recursive: true });
fs.mkdirSync(path.dirname(publicPath), { recursive: true });
fs.writeFileSync(localPath, render('../../public/', false));
fs.writeFileSync(publicPath, render('https://puretide.ca/', true));
console.log(`Updated ${localPath} and ${publicPath}`);
