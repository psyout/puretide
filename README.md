# Pure Tide Store

Pure Tide's online store and operations dashboard. Customers can browse products, add them to a cart, and pay by e-transfer or hosted credit-card checkout. The dashboard helps the team manage orders, stock, promotions, affiliates, and shipping.

## What the app does

- **Storefront:** Product catalog, product details, cart, checkout, and order confirmation. The cart is saved in the customer's browser.
- **Catalog and pricing:** Zoho Inventory supplies products and stock. Google Sheets supplies promotions and some customer and operations data. The server recalculates prices, discounts, shipping, and stock at checkout.
- **Orders and fulfillment:** Orders are saved in a SQLite database. Wrike tracks fulfillment tasks and shipping; SMTP sends order and shipping emails. Scheduled jobs handle payment checks, reminders, retries, and other background work.
- **Dashboard:** Private views for orders, stock, promotions, clients, affiliate payouts, labels, and operations health. Owner login uses a secret; individual accounts can use Auth0.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, and `sql.js` for SQLite. External services include Zoho Inventory, Google Sheets, Wrike, Auth0, Gatewaylinx for cards, and SMTP for email.

## Project structure

```text
app/
├── page.tsx                 Storefront homepage
├── product/[id]/            Product pages
├── cart/                    Cart and recovery pages
├── checkout/                Checkout
├── order-confirmation/      Post-checkout page
├── dashboard/               Private operations UI
├── auth/                    Login and logout routes
└── api/                     Orders, payments, webhooks, dashboard, and cron routes
components/                  Storefront and dashboard components
context/                     Browser cart state
lib/                         Pricing, orders, auth, email, and service integrations
public/                      Static assets
ops/                         Production server and cron configuration
scripts/                     Maintenance and diagnostic tools
tests/                       Automated tests
types/                       Shared TypeScript types
```

## Run locally

Use Node.js 20.9 or newer and npm:

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Put local credentials in `.env.local` (which is not committed). The storefront can render with limited configuration, but live catalog, checkout, email, and dashboard features need their services configured.

### Configuration

The main settings for a working production deployment are below. Replace the placeholders with real values in your secret store or an uncommitted environment file:

```dotenv
APP_BASE_URL=https://your-domain.example
DASHBOARD_SECRET=long-random-secret
ORDER_CONFIRMATION_SECRET=another-long-random-secret
CRON_SECRET=another-long-random-secret
ORDERS_DB_PATH=/persistent/path/orders.sqlite

ZOHO_INVENTORY_ORGANIZATION_ID=your-organization-id
ZOHO_INVENTORY_CLIENT_ID=your-client-id
ZOHO_INVENTORY_CLIENT_SECRET=your-client-secret
ZOHO_INVENTORY_REFRESH_TOKEN=your-refresh-token

GOOGLE_SHEET_ID=your-sheet-id
GOOGLE_SERVICE_ACCOUNT_EMAIL=service-account@example.com
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY=your-private-key

SMTP_HOST=your-smtp-host
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
ORDER_NOTIFICATION_EMAIL=orders@example.com
```

Zoho can use `ZOHO_INVENTORY_ACCESS_TOKEN` instead of the client ID, client secret, and refresh token. Set `ZOHO_ACCOUNTS_BASE_URL` and `ZOHO_INVENTORY_API_BASE_URL` if the Zoho account uses a data center outside the default US endpoints. The production database path must be absolute and survive deployments.

Add settings for the features you enable:

| Feature | Main settings |
| --- | --- |
| Hosted card checkout | `NEXT_PUBLIC_ENABLE_CREDIT_CARD=true`, `CARD_PAYMENTS_KEY` |
| BluePeak e-transfer | `ETRANSFER_PROVIDER=bluepeak`, `BLUEPEAK_SECRET_KEY`, `BLUEPEAK_WEBHOOK_SECRET` |
| Wrike fulfillment | `ENABLE_WRIKE_INTEGRATION=true`, `WRIKE_API_TOKEN`, and the Wrike folder IDs |
| Auth0 dashboard accounts | `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, and dashboard email allowlists |

Other switches and integration settings live near their code in `lib/env.ts` and the relevant `lib/` modules. Keep all secrets out of source control.

## Checks and deployment

```bash
npm test
npm run build
```

`next.config.js` produces a standalone Next.js build. Deploy `.next/standalone`, `.next/static`, and `public/` with runtime secrets and persistent storage for the order database. The server and scheduled jobs use the configuration in `ops/`.

## License

Private and proprietary.

Designed, built, and maintained by [Felipe Gonzalez](https://felipegonzalez.dev/).
