[Português (Brasil)](README.md) · **English**

# Patinhas de Esperança

A veterinary fundraising platform built with Next.js App Router, TypeScript, Tailwind CSS, shadcn/Radix-style components, Motion, PostgreSQL/Supabase, administrative authentication, private storage and official Mercado Pago integration. Prepared for Vercel.

**The code runs locally without credentials in its configuration state. It does not invent donations, diagnoses, people or photographs. No real payment was made for this delivery.** Publishing an actual campaign requires genuine campaign information and provider validation in the authorized account.

Portfolio project · **Voiden**. This branch is for external validation: the Orders integration was previously validated in an isolated test environment, with no real charge. Actual campaign activation requires authorization and genuine campaign information. See [Orders preview validation](docs/mercado-pago-orders-preview.md).

## Run locally

Recommended: Node.js 22 LTS or 24 LTS and npm. The lockfile pins installed versions.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

On macOS/Linux, use `cp .env.example .env.local` instead of Copy-Item. Open [localhost:3000](http://localhost:3000). The admin panel is at `/admin`. To view the site without integrations, leave credentials blank. To run the local production build:

```powershell
npm run build
npm run start
```

## Implemented features

- Editable campaign story, treatment status, costs, fundraising goal, gallery, updates, organizer and policies.
- Gallery carousel, accessible enlargement, captions, cover image, drag-and-drop ordering and keyboard alternative.
- Validated JPEG, PNG and WebP uploads rewritten as WebP without EXIF. PDF documents and receipt images are separate from the gallery and remain private until authorized and reviewed.
- Donation amount, anonymity, and separate consent for showing donor name and amount. Public supporter names require consent.
- Individual Pix QR code, copy-and-paste code and expiration when enabled, plus hosted Checkout Pro for card and available Mercado Pago methods.
- Official-SDK webhook verification, payment lookup, amount/currency/account/environment/reference checks and atomic financial updates.
- Creation and refund idempotency; transactional refund reservation prior to the provider call, resumption of the original operation, and provider lookup for financial confirmation.
- Admin dashboard, 30-day chart, paginated transactions, filters, CSV, reconciliation and provider refund requests.
- Supabase Auth, `owner`/`editor` roles, secure cookies, RLS, persisted database limits, Zod validation, origin protection and audit trail.
- Transparency, privacy, sharing, metadata/Open Graph with an authorized real photo, sitemap, robots, 404, loading, error and notification states.

The amount raised **is not an editable field**. It adds approved production transactions and subtracts refunds. Transactions in dispute or chargeback are excluded. Fees are displayed separately. Test payments are excluded from public totals and charts even if credentials are accidentally switched.

## Structure

```text
src/app/                       Public pages, administration and Route Handlers
src/app/api/donations/         Creation and private tracking
src/app/api/webhooks/          Mercado Pago notifications
src/app/api/admin/             Content, uploads, CSV, refunds and reconciliation
src/app/api/cron/              Authenticated scheduled reconciliation
src/components/               Public experience, shadcn/Radix and administration
src/lib/payments/             Official SDK, financial logic and idempotency
src/lib/supabase/              Public, authenticated and service clients
src/lib/admin/                 Validation, uploads and administrative queries
supabase/migrations/          Schema, RLS, audit and atomic functions
supabase/operations/          Data anonymization procedure
tests/                        Unit and embedded PostgreSQL tests
tests/e2e/                    Desktop and 360px browser tests
docs/                         Configuration, operations and external validation
```

## Configure services

The separation of content, private data and financial confirmation is documented in [Architecture](docs/architecture.md). Some supporting documentation is written in Brazilian Portuguese.

1. Follow [Database and Supabase](docs/database.md): create a project, apply **all** migrations in order, create the Auth user and authorize their UUID in `admin_users`.
2. Follow [Payments and external validation](docs/payments.md): authorized receiving account, application, credentials, webhook and tests.
3. Fill `.env.local` using [.env.example](.env.example). No secret should have the `NEXT_PUBLIC_` prefix.
4. Open the [local admin panel](http://localhost:3000/admin), complete the fields and publish only authentic, authorized materials. See the [administrative guide](docs/admin.md).
5. Review the [pre-publication checklist](docs/deploy.md) before activation.

`npm run verify:config` checks variable presence and format without printing secrets. `npm run verify:config -- --production` also requires a production environment. It does not establish connectivity or credential validity.

## Verification

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm audit
```

The E2E configuration uses Edge by default. On Linux, install Chromium (`npx playwright install --with-deps chromium`) and set `PLAYWRIGHT_CHANNEL=chromium`. Set `PLAYWRIGHT_PORT` for isolated local runs and `PLAYWRIGHT_EXECUTABLE_PATH` only for an installed test browser. Run E2E tests **without real campaign credentials**. Playwright starts and stops the test server as needed.

Financial integration tests use embedded PostgreSQL (PGlite) and apply all migrations unchanged. Hosted Auth/Storage and external Mercado Pago calls require authorized external validation. The payments SDK is tested with controlled responses and without moving money. See [VALIDACAO.md](docs/VALIDACAO.md) for details. The Quality workflow uses Node.js 24 LTS and tests refund reservation with two connections to a disposable PostgreSQL 16 instance, without campaign credentials.

## Deploy to Vercel

See [docs/deploy.md](docs/deploy.md).

1. Create an appropriate controlled repository for deployment, keeping `.gitignore` intact.
2. Import the repository in Vercel as **Next.js** with the project root, Node.js 22 or 24, install `npm ci` and build `npm run build`.
3. Configure variables in Vercel; separate Preview and Production credentials/projects. Never commit `.env.local`.
4. Set the final HTTPS domain in `NEXT_PUBLIC_SITE_URL`, Supabase and the Mercado Pago webhook. Redeploy after changing public variables.
5. Complete authorized external validation and the checklist. Enable the campaign only after real campaign details and receiving-account setup are correct and approved.

## Costs and limits

No paid service was contracted for the original delivery. Verify pricing and plan eligibility in the authorized accounts. Supabase Free has quotas and may pause inactive projects; evaluate backups and availability. The Vercel configuration includes a daily cron; verify plan terms and scheduling eligibility. Mercado Pago charges depend on method, settlement period and account agreement. The software does not set or invent a fee.

Uploads are limited to 4 MiB per file for Vercel function-body constraints. The admin panel loads up to 500 items per editorial content type; transactions use pagination. Scheduled reconciliation processes 100 donations by default, configurable from 25 to 250 subject to function duration; webhooks and private tracking are immediate paths. Increase reconciliation frequency if operational volume requires it. The supporting documentation describes these limits and pending verification.

Official references: [Next.js](https://nextjs.org/docs), [Supabase](https://supabase.com/docs), [Mercado Pago SDK](https://github.com/mercadopago/sdk-nodejs), [Vercel limits](https://vercel.com/docs/functions/limitations), [Vercel Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [Supabase pricing](https://supabase.com/pricing).

## Portfolio mode (prelaunch)

When `PUBLIC_CAMPAIGN_MODE=portfolio` is configured on the published environment, the site presents a campaign in preparation without querying public campaign data, and the donation-creation POST returns 503 before any financial call. The isolated validation Preview remains independent. Removing this mode and enabling a real campaign require separate configuration and authorization. Existing-payment webhooks and tracking are unchanged by this switch.
