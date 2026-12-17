# Pure Tide Store

Pure Tide's production e-commerce application. It is built with Next.js 14 and includes the public storefront, checkout and payment flows, inventory-backed product data, order fulfillment, customer email, and an authenticated operations dashboard.

The application is intended for self-hosted deployment with Next.js standalone output.

## Features

- Responsive product catalog, product details, cart, checkout, and order confirmation
- E-transfer and credit-card payment flows
- Server-side price, promotion, inventory, address, and customer validation
- Idempotent order creation and rate-limited public endpoints
- Selectable Zoho Inventory or Google Sheets product and stock catalog
- Google Sheets-backed promotions, clients, and Friends & Family access
- SQLite-backed order persistence using `sql.js`
- Zoho SMTP order, shipping, contact, and stock-alert emails
- Wrike order tasks, fulfillment workflows, and Avery 5162 shipping labels
- Authenticated operations dashboard for orders, stock, promotions, clients, and labels
- Friends-and-family checkout flow with email verification

## Privacy and Security

The site minimizes unnecessary data collection, but it is not an anonymous or client-only application. Order, customer, payment-status, and fulfillment data are processed server-side and shared with configured service providers as required to complete orders.

- No Google Analytics
- Optional Meta Pixel PageView and server-side Purchase events, controlled by a server deployment gate
- Cart contents persist locally in the customer's browser
- Orders persist in the server-side order database
- CSP, HSTS in production, clickjacking protection, and restrictive permissions headers
- Search-engine indexing disabled with `X-Robots-Tag`
- Cookie-based dashboard sessions enforced by middleware
- API-key and secret protection for operational endpoints

Review the application's configuration and applicable privacy obligations before deploying it.

## Technology

- Next.js 14 App Router and React 18
- TypeScript
- Tailwind CSS
- Framer Motion and Lucide React
- Google APIs
- `sql.js`
- Nodemailer
- Zod

## Project Structure

```text
privacy-shop/
├── app/                  # Pages, layouts, and API routes
│   ├── api/              # Storefront, payment, webhook, cron, and dashboard APIs
│   ├── cart/             # Cart
│   ├── checkout/         # Checkout
│   ├── dashboard/        # Operations dashboard and login
│   ├── order-confirmation/
│   └── product/
├── components/           # Storefront and dashboard UI
├── context/              # Browser cart state
├── docs/                 # Email and integration notes
├── lib/                  # Domain logic and external integrations
├── scripts/              # Operations, diagnostics, migrations, and maintenance
├── tests/                # Node test suite
└── types/                # Shared TypeScript declarations
```

## Architecture

### Storefront and checkout

The App Router renders server components by default, with client components for the interactive cart and checkout. `context/CartContext.tsx` persists cart state in `localStorage`.

Matomo loads only on `puretide.ca` and `www.puretide.ca`. Cart changes send full Ecommerce cart updates, and checkout sends non-personal step/error events. The `matomo-orders` cron sends paid orders from the server so delayed e-Transfers are included. Set `MATOMO_ECOMMERCE_START_AT` to the UTC ISO timestamp at which paid-order reporting should begin (for example `2026-12-18T00:00:00Z`), then deploy the code and cron together. This prevents an accidental historical backfill. The cron requires the existing `CRON_SECRET` and stores a delivered flag on each order. Before using client reports, verify one paid card order, one paid e-Transfer, and an abandoned cart against the live Matomo Ecommerce report. Server-delivered orders currently count revenue but do not retain the visitor's original acquisition attribution.

Checkout requests are recalculated and validated on the server. The server does not trust product prices, discounts, shipping costs, or totals supplied by the browser. An idempotency key reduces duplicate order submissions.

### Orders and fulfillment

`POST /api/orders` validates the customer, cart, inventory, promotion, shipping, and payment path before persisting the order. Fulfillment logic coordinates order status, stock updates, emails, and Wrike tasks. Retry cron routes handle recoverable background failures.

Orders are stored in a SQLite database managed through `sql.js`. Products and inventory can be sourced from Zoho Inventory, while promotions, client records, and Friends & Family access continue to use Google Sheets. Product reads are cached by the application.

### Payments

The application supports:

- E-transfer order creation and confirmation webhooks
- Gatewaylinx Payments API hosted credit-card checkout with status reconciliation

The hosted card checkout uses `CARD_PAYMENTS_KEY` on the server. The card option is controlled by `NEXT_PUBLIC_ENABLE_CREDIT_CARD`. Provider credentials must never be committed.

### Operations

The dashboard is available under `/dashboard` and protected by a signed, HTTP-only session cookie. It exposes operational views for stock, orders, clients, promotions, affiliate payouts, fulfillment health, tracking emails, and shipping labels.

`DASHBOARD_SECRET` continues to provide the original email-less owner login. Individual accounts use Auth0. Configure `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, and `APP_BASE_URL`, then add verified dashboard users to the comma-separated `DASHBOARD_AUTH0_EMAILS` allowlist. Auth0 must allow `https://puretide.ca/auth/callback` as a callback URL and `https://puretide.ca` as a logout URL and web origin. Keep all Auth0 secrets in the deployment environment.

For payout-only accounts, add verified email addresses to the comma-separated `DASHBOARD_AFFILIATE_EMAILS` environment variable instead. These users land on `/dashboard/affiliates` and can call only the affiliate payout API among dashboard APIs. If an email appears in both lists, payout-only access wins. Auth0 database users need an enabled database connection for the dashboard application and must verify their email before they can access payouts.

The payout-only dashboard includes a PDF Statements section. Select an affiliate code, month, and either the 1st–15th or 16th–month-end period to download a statement. PDFs separate confirmed commission from pending commission, list conversion dates and amounts, and omit customer names. The export is generated on demand and is not a payment receipt.

Affiliate settings live in the `PromoCodes` Google Sheet. Its columns are `Code`, `Discount`, `FreeShipping`, `Active`, `MinimumSubtotal`, `Products`, `AffiliateName`, `CommissionPercentage`, `StartDate`, and `EndDate`. Promotion dates use `YYYY-MM-DD`, are inclusive, and follow Vancouver time. The dashboard maintains these fields. A commission percentage greater than zero makes the code appear in **Dashboard → Affiliate Payouts**. Reports merge the order database with historical Wrike order tasks, show pending conversions separately, and count commission as owed only after payment is confirmed. Credit-card payment confirmation comes from the order database; manual e-transfer confirmation comes from changing the Wrike order task to `Paid`, which also triggers database fulfillment through the Wrike webhook. Older tasks can still use the `Transferred` payment field. Completing a Wrike task is a shipping/tracking event and does not confirm payment. Commission is calculated on merchandise subtotal after the promo discount, excluding shipping and card fees. New orders store a commission snapshot so later rate changes do not alter historical payouts; older orders fall back to the currently configured rate.

Printed business-card offers use the existing checkout promo field; there is no QR flow on the website. The shared codes are `FINDYOURTIDE25` (25% off) and `FINDYOURTIDE30` (30% off). Both were added to `PromoCodes` with `BusinessCardPromo` in column L, an internal `Notes` column M, and a 10% partner commission on discounted merchandise (excluding shipping and card fees). The commission rate and distributor name are editable in **Dashboard → Discounts**. They remain inactive until the checkout reservation logic is deployed. Across both codes, one pending or completed redemption per customer email is allowed; failed or cancelled attempts release the email for another attempt. An existing customer can use either code once. The order database stores the attribution snapshot. The five-minute `business-card-promos` cron creates or updates the **Business Card Promo Conversions** spreadsheet tab with order number, email, code, discount, payment status, distributor, and paid commission. A pending order is visible for follow-up but counts as a conversion only after payment is confirmed. The distributor currently reads `Community Card Campaign`; assign the actual person before individual payout. If multiple people distribute cards, each needs distinct codes for individual attribution. If the exclusive `SITEWIDE_25_SALE_ENABLED` sale is on, checkout continues to block all manually entered promo codes, including these printed-card codes.

While the active, sitewide `SITEWIDE25` campaign is within its scheduled dates, it is the exclusive discount: quantity tiers and other promo codes do not stack with or replace it. Normal quantity and promo-code behavior resumes after the campaign ends.

Wrike integration can create order and client tasks, track fulfillment, and attach generated Avery 5162 label documents.

After this code is deployed, new order tasks use the payment stages in Wrike's **Default Workflow**: `Awaiting payment → Paid → Completed`. The other default statuses remain available. Manual e-transfer orders start at `Awaiting payment`; after verifying the deposit, change the task to `Paid` to send the paid order confirmation. Paid card orders start at `Paid` automatically. Enter a valid tracking number and change the task to `Completed` only after shipping; that sends the shipping confirmation. Historical order tasks keep their payment field. Hide the old Payment Status column from the order folder only after deployment; its historical values remain available for compatibility.

Pending manual e-transfer orders receive one friendly payment reminder after two hours. The VPS cron checks every 15 minutes, confirms the Wrike task is still `Awaiting payment` (or the legacy payment field is `Awaiting Transfer`), and sends the customer an order summary plus payment instructions through the order SMTP account. It also recovers a missed payment webhook if the task is already `Paid`. Set `ETRANSFER_REMINDER_DELAY_HOURS` to a number of hours to override the default, and optionally set `ETRANSFER_REMINDER_FROM` to change the sender address.

## Local Development

Requirements:

- Node.js 20 or a compatible current LTS release
- npm
- Environment credentials for each integration you intend to exercise

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Some storefront features can render without every integration configured, but checkout and operational routes require their corresponding credentials.

## Validation

Run the automated tests:

```bash
npm test
```

Build the production application:

```bash
npm run build
```

Email and integration-specific diagnostic scripts are available under `scripts/`. Many of them contact live services or mutate operational data; inspect a script and its required environment variables before running it.

## Configuration

Configuration is environment-driven. Major groups include:

- Zoho Inventory product and stock access
- Google Sheets promotions, clients, and Friends & Family access
- SMTP sender credentials
- Gatewaylinx Payments API key
- Wrike API and folder identifiers
- Dashboard, cron, webhook, and orders API secrets
- Promotion, friends-and-family, and storefront feature flags

Use deployment secrets or a local uncommitted environment file. Do not put real credentials in source control.

The early Black Friday storefront has two independent switches:

```dotenv
SITEWIDE_25_SALE_ENABLED=true
SALE_HERO_ENABLED=true
```

`SITEWIDE_25_SALE_ENABLED` applies `SITEWIDE25` at 25% to every product and makes it the exclusive discount; quantity tiers and submitted promo codes cannot replace or stack with it. Set it to `false` to restore normal pricing and promo-code behavior. `SALE_HERO_ENABLED` shows the single video-backed sale hero; set it to `false` to restore the standard three-slide hero. Both flags are read from the server environment at runtime and take effect after restarting the application; no rebuild is required.

The slim promotional banner can remain active while the newsletter offer is controlled separately:

```dotenv
NEXT_PUBLIC_PROMO_BANNER_ENABLED=true
NEXT_PUBLIC_PROMO_BANNER_NEWSLETTER_ENABLED=false
```

With the newsletter flag disabled, the banner continues rotating the free-shipping and third-party-testing messages but omits the first-order discount message and its CTA. The newsletter flag is read from the server environment at runtime and takes effect after restarting the application. Deploy the runtime-prop version of the banner once before relying on VPS-only changes.

### Zoho Inventory catalog

The integration uses each item's `Website Slug` as the website product ID. Only items with a slug are loaded, and only items whose `Website Status` is `published` are purchasable. Zoho-only/internal items can be omitted from the website by leaving the slug blank or using a non-published status.

For a read-only local test, add the following to `.env.local`:

```dotenv
ZOHO_INVENTORY_WRITE_ENABLED=false
ZOHO_INVENTORY_ORGANIZATION_ID=replace-with-your-organization-id
ZOHO_INVENTORY_CLIENT_ID=replace-with-your-client-id
ZOHO_INVENTORY_CLIENT_SECRET=replace-with-your-client-secret
ZOHO_INVENTORY_REFRESH_TOKEN=replace-with-your-refresh-token

# Use the matching Zoho data center when the account is not hosted in the US.
# Canada examples:
ZOHO_ACCOUNTS_BASE_URL=https://accounts.zohocloud.ca
ZOHO_INVENTORY_API_BASE_URL=https://www.zohoapis.ca/inventory/v1
```

Zoho Inventory is always the product catalog and stock source of truth; no product-source switch is required. The local diagnostic is read-only and prints a catalog summary without printing credentials:

```bash
npm run test:zoho:inventory
```

Stock writes require an additional `ZohoInventory.inventoryadjustments.CREATE` OAuth scope, `ZOHO_INVENTORY_ADJUSTMENT_ACCOUNT_ID`, and an explicit `ZOHO_INVENTORY_WRITE_ENABLED=true`. Keep writes disabled until a controlled checkout test is approved. The website dashboard intentionally refuses product edits because those changes belong in Zoho Inventory.

The dashboard's limited Website Status fallback requires the `ZohoInventory.items.UPDATE` OAuth scope. It can change only the `Website Status` custom field between `published`, `draft`, and `inactive`; all other product information remains managed in Zoho Inventory.

The catalog is cached for 30 minutes, the shared paginated item list for 25 minutes, and item details for 24 hours. Successful catalog reads are persisted beside `ORDERS_DB_PATH` as `zoho-products-cache.json` (or under `data/` when no orders database path is configured). Catalog and stock-sheet reads share the same item-list request, concurrent requests coalesce, and a stale persisted catalog is used if Zoho is temporarily unavailable or rate-limited. A Zoho 429 response opens a short cooldown for burst limits or a six-hour cooldown for daily limits, preventing every storefront request from retrying an exhausted API.

For grouped products such as Retatrutide, set `COA File` separately on each Zoho variant item. Each value should name a PDF deployed in `public/coa` (a `https://puretide.ca/coa/<filename>.pdf` link also works). The product page shows the certificate for the selected strength only; if its file is missing, the lab report link is hidden.

The defaults can be overridden with `ZOHO_INVENTORY_CATALOG_CACHE_TTL_MS`, `ZOHO_INVENTORY_ITEMS_CACHE_TTL_MS`, `ZOHO_INVENTORY_DETAIL_CACHE_TTL_MS`, `ZOHO_INVENTORY_RATE_LIMIT_COOLDOWN_MS`, `ZOHO_INVENTORY_BURST_RATE_LIMIT_COOLDOWN_MS`, and `ZOHO_INVENTORY_CACHE_PATH`. The authenticated operations-health endpoint reports process-local Zoho call counts, the last error, cooldown state, and cache refresh times.

The `Inventory` tab is synchronized directly from Zoho Inventory. `POST /api/cron/zoho-stock-sheet`, authenticated with `CRON_SECRET`, matches rows by the hidden Zoho Item ID (with slug as the fallback), reconciles the Current/New batch quantities to Zoho, and updates Website Status. Total Live Stock is a visible spreadsheet formula (`Current + New`) rather than a fixed value. Each Zoho item or grouped variant receives its own row and its own item-level total; variants are never combined in this internal view. Reductions consume Current Stock first; increases are placed in New Stock so the team can add the new lot, free-text COA reference, cap colour, purity, and date of analysis (DOA). New website-connected Zoho items and their group variants are appended automatically. The lightweight sync uses Zoho's paginated item list rather than fetching every item detail. Run it locally with `npm run sync:zoho-stock-sheet`; production keeps the existing 30-minute schedule through `ops/puretide.cron` so it stays within Zoho's API quota. Sheet1 is not used by this Inventory sync.

### Email

Zoho Mail is the primary SMTP service used for order confirmations, shipping updates, contact submissions, and low-stock alerts.

```dotenv
SMTP_HOST=smtp.zoho.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=orders@example.com
SMTP_PASS=replace-with-a-secret
SMTP_FROM=orders@example.com
```

Related setup notes:

- [Zoho migration](docs/MIGRATION-TO-ZOHO.md)
- [Mac Mail configuration](docs/MAC-MAIL-ZOHO-CONFIG.md)
- [Email migration guide](docs/EMAIL-MIGRATION-GUIDE.md)

### Abandoned-cart reminders

The storefront includes an optional, consent-based abandoned-cart reminder flow for the custom store. It does not depend on Zoho Campaigns: delivery uses the configured Zoho Mail SMTP account, while the operations dashboard controls the delay, retention period, test delivery, queue, retries, suppression, and live/pause state.

The feature has three independent safety gates and starts paused. Configure these variables, deploy, confirm every readiness check in **Dashboard → Abandoned Carts**, create an opted-in test cart, and use **Send test** before enabling live sending.

```dotenv
# Server-side deployment gate. The dashboard live switch is a separate gate.
ABANDONED_CART_FEATURE_ENABLED=true

# Use a separate random secret when possible. DASHBOARD_SECRET is a fallback.
ABANDONED_CART_SECRET=replace-with-a-long-random-secret

# Required identification included beside the unsubscribe link.
ABANDONED_CART_BUSINESS_ADDRESS=replace-with-your-complete-business-mailing-address
ABANDONED_CART_CONTACT_EMAIL=info@puretide.ca
ABANDONED_CART_FROM=info@puretide.ca
SITE_URL=https://puretide.ca

# Optional ABANDONED_CART_SMTP_* overrides; otherwise the shared SMTP_* values above are used.
ABANDONED_CART_SMTP_HOST=smtp.zoho.com
ABANDONED_CART_SMTP_PORT=465
ABANDONED_CART_SMTP_SECURE=true
ABANDONED_CART_SMTP_USER=info@puretide.ca
ABANDONED_CART_SMTP_PASS=replace-with-a-secret
```

Run the protected processor every five minutes. It sends at most one reminder per captured cart and rechecks suppression, completed orders, current stock, and current prices immediately before delivery.

```cron
*/5 * * * * curl -fsS -X POST "https://puretide.ca/api/cron/abandoned-carts" -H "x-cron-secret: $CRON_SECRET" >/dev/null
```

The checkout checkbox is optional and unchecked by default. It appears only when live sending is enabled and all required email/business configuration is present. Production use still requires the operator to confirm that the wording, business identification, privacy policy, retention, and consent records meet the laws applicable to the business and recipients.

## Shipping Labels

The application generates Avery 5160/8160 `.docx` sheets from order data and attaches them to Wrike.

```dotenv
WRIKE_API_TOKEN=replace-with-a-secret
WRIKE_ORDERS_FOLDER_ID=replace-with-an-id
WRIKE_LABELS_FOLDER_ID=replace-with-an-id
CRON_SECRET=replace-with-a-secret
```

Labels can be generated from the dashboard or through the protected cron routes:

- `POST /api/cron/daily-labels`
- `POST /api/cron/afternoon-labels`
- `POST /api/cron/labels-range`

Send `CRON_SECRET` through the `x-cron-secret` header or a bearer authorization header.

Production uses `ops/puretide.cron` to retry the previous Vancouver business
day hourly from 6 AM onward. The route skips dates that already completed,
and returns an error status when generation fails so cron records the failure.
For a manual backfill, pass `?date=YYYY-MM-DD` to `daily-labels`.

Example:

```cron
0 * * * * root /var/www/puretide/ops/run-cron.sh daily-labels >> /var/log/wrike-labels-cron.log 2>&1
```

## Deployment

`next.config.js` enables `output: 'standalone'`. A production deployment must include:

- `.next/standalone`
- `.next/static`
- `public`
- Runtime environment variables and writable persistent storage for the order database

Build and start locally with:

```bash
npm run build
npm start
```

Production deployments must use HTTPS, preserve the database across releases, and restrict dashboard, payment, and operational secrets. Configure authenticated webhooks for e-transfer payments.

### Meta Pixel and Conversions API

Meta tracking is disabled unless `META_CAPI_ENABLED=true`. Configure `META_PIXEL_ID` and `META_CAPI_ACCESS_TOKEN` only in the protected server environment. The access token is never exposed to browser code or committed to source control. `META_GRAPH_API_VERSION` defaults to `v24.0`, and `META_CAPI_TEST_EVENT_CODE` can be set temporarily for Events Manager testing.

The browser pixel sends PageView events. Purchase events are queued only after the store verifies a paid order, then delivered and retried through `/api/cron/meta-conversions`. Keep the deployment gate disabled until the Pixel ID and server event have been validated.

## License

Private and proprietary.
