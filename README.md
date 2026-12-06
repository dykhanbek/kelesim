# Kelisim — MVP

**Kelisim** (from Kazakh *келісім* — "agreement") is a web service for small businesses in Kazakhstan that import from China and Turkey. One deal form → a risk check → a bilingual document package (RU/CN or RU/EN) → a calendar of currency-control deadlines with reminders.

> "A contract with your Chinese supplier in 15 minutes: no lawyer, no fines."

**Live demo:** https://kelisim.erseit-aid.workers.dev · click **"Демо-кабинет"** for a pre-filled account.

- Full project documentation: [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md)
- Demo video script (3–5 min): [`docs/DEMO_VIDEO_SCRIPT.md`](docs/DEMO_VIDEO_SCRIPT.md)
- Design inputs (brief, personas, journey, sitemap, flows, mockups): [`docs/design/`](docs/design)
- Screenshots of the running MVP: [`docs/screenshots/`](docs/screenshots) (phone layout: [`docs/screenshots/mobile/`](docs/screenshots/mobile))

## Tech stack

| Layer | Technology |
|---|---|
| Hosting / runtime | Cloudflare Workers (one Worker serves the API and the static app) |
| Database | Cloudflare D1 (SQLite), SQL migrations in `migrations/` |
| API | TypeScript + [Hono](https://hono.dev) |
| Frontend | React 19 + React Router + Vite, plain CSS design tokens (UI kit from the brief) |
| Documents | `docx` (DOCX export), browser print → PDF |
| Real data | OpenSanctions (OFAC SDN, EU, UK) imported into D1 + FTS5; official NBRK exchange rates |
| Files | Cloudflare R2 (or D1 fallback) for proof files |
| Notifications | Telegram bot, email via Resend, in-app bell |
| Scheduling | Cloudflare Cron Trigger (reminders, rates) + GitHub Actions (deploy, daily sanctions import) |
| App | PWA (installable, offline shell), light / dark theme |
| Tests | Vitest (unit, 47 tests) + Playwright (end-to-end journey + mobile audit) |

## Project structure

```
kelisim/
├── shared/                 # Domain logic shared by API and UI (pure TypeScript, unit-tested)
│   ├── compliance.ts       #   compliance engine: sanctions, UCN rule, deadlines, validation
│   ├── documents.ts        #   bilingual document generator (contract, spec, invoice, packing list)
│   ├── opensanctions.ts    #   OpenSanctions CSV parser + FTS candidate query
│   ├── fx.ts               #   NBRK rate parser, currency conversion for the UCN threshold
│   ├── sanctions-data.ts   #   fictitious demo entries (screened in addition to the real lists)
│   ├── sanitize.ts, types.ts, dates.ts, bin.ts, countries.ts, sample.ts
├── worker/                 # Cloudflare Worker (API)
│   ├── index.ts            #   routes, error handling, cron handler
│   ├── routes/             #   auth, account, deals, counterparties, tracker, files, telegram
│   └── lib/                #   auth (PBKDF2, sessions), deals service, external data (sanctions, rates),
│                           #   telegram bot, email, demo seed
├── scripts/import-sanctions.ts  # daily OpenSanctions → D1 import
├── .github/workflows/      # deploy on push, daily sanctions import
├── src/                    # React frontend
│   ├── pages/              #   Landing, Auth, Onboarding, Dashboard, Wizard, Check, Package,
│   │                       #   DealPage, Documents, Counterparties, Calendar, Company, Settings, Help
│   ├── components/         #   AppShell (sidebar, header, mobile menu), UI kit, deadlines
│   ├── lib/                #   DOCX / PDF export, formatting
│   └── i18n.tsx            #   RU / EN interface dictionary
├── migrations/             # D1 schema
├── tests/                  # unit tests (Vitest)
├── e2e/                    # end-to-end journey + mobile audit (Playwright)
├── public/                 # logo, icons, PWA manifest, service worker
├── docs/                   # documentation, design inputs, screenshots
└── wrangler.toml           # Cloudflare configuration
```

## 1. Install

Requirements: **Node.js 20+** and a free **Cloudflare account** (only for deployment).

```bash
npm install
```

## 2. Run locally

```bash
npm run dev
```

This builds the frontend, applies the D1 migrations to a local SQLite database and starts the Worker at **http://localhost:8787** (no Cloudflare account needed).

- Click **"Посмотреть демо-кабинет"** on the landing page (or **"Открыть демо-кабинет"** on the login page) to get a pre-filled Pro account with 3 deals, an overdue deadline and a deal that needs a UCN.
- Or register a new account: onboarding → BIN `950312400129` (demo registry) → create a deal → use **"Заполнить примером"** in the wizard.
- Demo BINs: `950312400129` (ИП Aigerim Store), `140540005313` (ТОО Строй Импорт Астана), `181140007622` (ТОО Dinara Accounting). Any other BIN with a valid check digit → manual entry.
- Load the **real sanctions lists** into the local database (needs internet): `npm run sanctions:import:local -- --budget 0` (no daily limit locally). Without it the demo entries below are used.
- Sanctions demo names that trigger a **red** result: `Shenzhen Redline Electronics Co., Ltd.`, `Pacific Dragon Logistics Limited`, `Bosphorus Dual Trade A.S.`, `Ningbo Blackwater Machinery Co.`, `Golden Crane Import Export Ltd`.
- A deal above **50,000 USD** (e.g. 5,000 jackets × 24 USD) triggers the **yellow** "UCN required" result.

For frontend hot reload, run `npx wrangler dev` in one terminal and `npm run dev:ui` in another (Vite proxies `/api` to the Worker).

## 3. Test

```bash
npm test              # 142 unit tests: compliance rules, deadlines, validation, documents,
                      #   OpenSanctions CSV import, FTS query, NBRK rate parsing, transliteration,
                      #   USCC, business scope, ownership shares, evasion flags, plans, KPIs
npm run typecheck     # TypeScript, frontend + worker

# end-to-end (with `npm run dev` running in another terminal):
npx playwright install chromium   # once
node e2e/journey.mjs && node e2e/services.mjs              # registration → onboarding → deal → check → download → calendar
                                  # → counterparty screening → red deal → Free limit → demo → mobile
node e2e/services.mjs             # contract check → sign-up → order → payment → admin closes it; claim letter
node e2e/mobile-audit.mjs         # screenshots of every screen at 375 px + horizontal-overflow check
node e2e/final.mjs                # final release: pilot link → due diligence → payment red flags → Cyrillic match
                                  # → survey → deal outcome → plan purchase → admin activation → success metrics
```

## 4. Deploy to Cloudflare

```bash
npx wrangler login                       # opens the browser once
npx wrangler d1 create kelisim-db        # copy the printed database_id …
#   … into wrangler.toml → [[d1_databases]] database_id = "…"
npm run deploy                           # build + remote migrations + wrangler deploy
```

npm run sanctions:import                 # sync OFAC / EU / UK / UN + PEP into production D1 (incremental, ≤ 8000 changes per run: D1 free plan = 100k rows written/day)
```

After the first deploy, set the public URL (used in Telegram buttons) in `wrangler.toml` → `[vars] APP_URL = "https://kelisim.<your-subdomain>.workers.dev"` and run `npm run deploy` again.

### Updating an existing deployment

Copy the new files over your project folder **keeping your `wrangler.toml`** (it holds your `database_id`), then `npm install && npm run deploy`. New SQL migrations are applied automatically.

### Automatic deploys and daily sanctions import (GitHub Actions)

1. Push the project to a GitHub repository (with your real `database_id` in `wrangler.toml`).
2. Cloudflare dashboard → *My Profile → API Tokens* → create a token from the **"Edit Cloudflare Workers"** template and add the **D1 → Edit** permission. Copy your **Account ID** from the Workers overview page.
3. GitHub → *Settings → Secrets and variables → Actions*: add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. Every push to `main` now runs typecheck + tests and deploys (`.github/workflows/deploy.yml`); the lists are refreshed every day at 06:30 Astana (`.github/workflows/sanctions.yml`, also runnable by hand from the *Actions* tab).

### Real data sources

- **Sanctions**: [OpenSanctions](https://www.opensanctions.org) datasets `us_ofac_sdn`, `eu_fsf`, `gb_fcdo_sanctions` / `gb_hmt_sanctions` (organisations only), CC BY-NC 4.0 — free for non-commercial use. The import runs outside the Worker because the CSV files are several MB; the Worker searches candidates with SQLite FTS5 and scores them with the fuzzy matcher. Fictitious demo entries are also screened while `DEMO_SANCTIONS = "on"` (for demos without naming real companies); set it to `"off"` in production.
- **Exchange rates**: official NBRK rates (`nationalbank.kz/rss/get_rates.cfm?fdate=DD.MM.YYYY`) on the contract signing date, cached in D1; the result shows which rate was used. If the feed is unreachable, a clearly labelled demo rate is used.

### Optional: email (password reset + reminders)

1. Create a free account at [resend.com](https://resend.com), verify your sending domain, create an API key.
2. `wrangler.toml` → `EMAIL_FROM = "Kelisim <noreply@your-domain.kz>"`; `npx wrangler secret put RESEND_API_KEY`; `npm run deploy`.

Then the reset link is emailed (instead of being shown on screen) and users get deadline reminders by email (Settings → Notifications).

### Optional: R2 storage for proof files

Without R2, proof files up to **1 MB** are stored in D1. For files up to **10 MB**: `npx wrangler r2 bucket create kelisim-proofs`, uncomment the `[[r2_buckets]]` block in `wrangler.toml`, `npm run deploy`.

### Optional: Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather), put its username into `wrangler.toml` → `TELEGRAM_BOT_USERNAME`.
2. Set the secrets:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET     # any random string
   ```
3. Register the webhook (once):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://kelisim.erseit-aid.workers.dev/api/telegram/webhook&secret_token=<WEBHOOK_SECRET>"
   ```
4. Settings → Notifications → **Connect Telegram** (QR code / button). The daily cron (08:00 Astana) sends reminders 7, 3 and 1 day before each deadline and on overdue; the inline buttons "Done" and "Remind me tomorrow" update the deal. Bot commands: `/deadlines` (upcoming deadlines), `/help`; the command menu is registered automatically when an account is linked.

Without the bot token everything else works; Settings shows a preview of the bot messages, and in-app reminders (bell + dashboard) are always on.

### Contact confirmation and password reset

- Email logins are confirmed with a 6-digit code and password reset works by email — both need `RESEND_API_KEY` + `EMAIL_FROM`. Without email, production shows "contact support" (reset links are **never** shown on screen except in local dev: `localhost` or `DEV_SHOW_LINKS=on`).
- Phone logins are confirmed through the Telegram bot (contact sharing) — needs the bot configured (see above).

### Legal documents and personal data (before a public launch)

The legal pages (`/legal/privacy`, `/legal/consent`, `/legal/marketing`, `/legal/cookies`, `/legal/offer`, `/legal/terms`) are generated from `src/legal/docs.ts`.

1. Fill in the operator's details (name, BIN/IIN, address, bank, phone) in `OPERATOR` in `src/config.ts` — until then the pages show a "draft" notice.
2. When a document text changes, bump `LEGAL_VERSION` in **both** `src/legal/docs.ts` and `worker/lib/consent.ts` (new consents are logged with the new version) and `VERSION` in `src/components/CookieBanner.tsx` if the cookie policy changed (the banner is shown again).
3. Have the texts reviewed by a lawyer and provide a Kazakh-language version.
4. Data localisation: personal data of RK citizens must be stored on servers in Kazakhstan (Law No. 94-V, Art. 12(2)); Cloudflare D1 is not — move personal-data tables to hosting in Kazakhstan before a commercial launch.

### Paid services, orders and the admin area

The product earns on services around a deal, not on the software: the automatic checks are free and bring customers, people do the paid work.

- **Supplier contract review** (`/check-contract` without an account, `/app/contracts` inside): a rule engine (`shared/contract-review.ts`, no AI key needed) reads the supplier's contract in Russian / English / Chinese — PDF, DOCX or pasted text, extracted in the browser — and checks 18 points: governing law, disputes, prepayment, refund, delivery time, penalty, Incoterms, quality, claims, prevailing language, numbers that differ between the language versions, the payee bank's country, amount and supplier against the deal. It also drafts a letter to the supplier with the requested changes in English and Chinese.
- **Services** (`/app/services`, catalogue and prices in `shared/services.ts`): supplier check in China, contract review by a lawyer, recovery of money from a supplier (success fee), turnkey import (quote), safe payment (waiting list only — Kelisim never holds customers' money).
- **Orders**: fixed-price services go to "awaiting payment" with Kaspi transfer details (`PAY_KASPI`, `PAY_RECIPIENT` in `wrangler.toml`); the customer presses "I have paid", an administrator confirms, does the work and attaches the result.
- **Admin area** (`/app/admin`): order list, statuses, result, and counters (users, deals, reviews, revenue). Administrators are the logins in the `ADMIN_LOGINS` secret; they get a Telegram message about every new order and reported payment if they linked the bot:
  ```bash
  npx wrangler secret put ADMIN_LOGINS      # e.g. +77011234567,owner@example.kz
  ```
- **Scans and photos**: contracts without a text layer are recognised in the browser (Tesseract WebAssembly, English + Russian + Chinese). `scripts/copy-ocr.mjs` copies the engine and language data from `node_modules` to `public/ocr` before every build, so nothing is loaded from third-party servers. Test: `node e2e/ocr.mjs`.
- **Import cost calculator** (`/calculator`, `shared/landed-cost.ts`): freight, duty, 16% import VAT, fees and cost per unit at the official NBRK rate (`GET /api/rates`).
- **Sample report** (`/sample-report`): what the customer gets for the supplier check (fictional company).
- **Claim letter**: deal → "Protection" tab builds a bilingual claim (non-delivery, delay, defects, shortage) from the deal data, with DOCX / PDF export.

### Final release: supplier due diligence, subscriptions and success metrics

- **Cross-script name matching** (`shared/translit.ts`): every name is expanded into Latin variants — Cyrillic (Russian and Kazakh) transliteration, Chinese company terms in English plus toneless pinyin (`pinyin-pro`), and a folded phonetic key (kh/h, w/v, ei/ey…). "Хуавей Текнолоджис" and "华为技术有限公司" both match "Huawei Technologies Co., Ltd.". The variants also feed the FTS candidate query.
- **Company verification** (`shared/uscc.ts`): the 18-character Chinese Unified Social Credit Code is checked (GB 32100-2015 check character), decoded (entity type, province / city of registration) and compared with the address.
- **Business activity check** (`shared/business-scope.ts`): the registered business scope (经营范围) is matched against the HS chapters of the goods in Chinese, English and Russian; a trading company without manufacturing in its scope is marked as an intermediary.
- **Litigation, enforcement, insolvency** (`shared/diligence.ts`): five free official Chinese registers (gsxt, zxgk, wenshu, pccz) with instructions; the user records "nothing found / found", the answers go into the check and the readiness score. Automatic look-ups need paid aggregators — not used.
- **Advanced ownership analysis** (`shared/kyb.ts`): look-through shares along the chain, the aggregate 50% rule (a listed minority owner is yellow, 50%+ or unknown share is red), and links between the user's counterparties (shared owners / directors, links to a flagged supplier).
- **End user, payee and evasion red flags** (`shared/evasion.ts`): the named end user and a third-party payee are screened; third-party payments, a beneficiary bank in another country or a transshipment hub (BIS / FinCEN alerts), CHPL goods transiting hubs and offshore intermediaries are flagged.
- **Adverse media** (`shared/media.ts`, `worker/lib/external.ts`): GDELT DOC 2.0 news search for the supplier with risk words, three-month window, cached for a week in D1 (`media_cache`). Demo suppliers get fixed demo results.
- **Subscriptions** (`shared/plans.ts`, `worker/lib/billing.ts`): Basic 12 000 ₸ and Pro 29 000 ₸ a month, −10% for 3 months, −20% for 12. Settings → Plan creates an order with Kaspi details; an administrator presses "Payment received — activate"; unused days of the previous plan are carried over. The daily cron sends a renewal reminder 3 days before the end and moves expired plans back to Free. A paid plan cannot be set through the profile API (402).
- **Success metrics** (`shared/metrics.ts`, `worker/routes/feedback.ts`, Admin → "Success metrics"): activation, time to the document package, time to first value, deals with a risk flagged, deadlines met on time, 30-day retention, SUS usability score and NPS (in-product survey after the first package), paid conversion, revenue, self-reported time saved and loss-free deals (deal-outcome form), estimated legal fees avoided — each with a target, plus the funnel and sign-ups by channel (`?ref=` / `?utm_source=` on any link). CSV export: `/api/admin/metrics/csv`.

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `DB` | `wrangler.toml` binding | D1 database |
| `APP_URL` | `[vars]` | Public URL for links in Telegram messages |
| `TELEGRAM_BOT_USERNAME` | `[vars]` | Bot username for the deep link |
| `TELEGRAM_BOT_TOKEN` | secret | Bot API token (optional) |
| `TELEGRAM_WEBHOOK_SECRET` | secret | Verifies webhook calls from Telegram |
| `DEMO_SANCTIONS` | `[vars]` | `"on"` screens fictitious demo entries in addition to the real lists |
| `RESEND_API_KEY` | secret | Email sending via Resend (optional) |
| `EMAIL_FROM` | `[vars]` | Sender address for emails |
| `ADMIN_LOGINS` | secret | Comma-separated logins that can open `/app/admin` and receive order notifications |
| `PAY_KASPI`, `PAY_RECIPIENT` | `[vars]` | Kaspi number / card and recipient name shown on an order awaiting payment |
| `PROOFS` | `wrangler.toml` R2 binding | Proof file storage (optional) |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub secrets | Deploy and sanctions import from GitHub Actions |

Locally, secrets go into `.dev.vars` (see `.dev.vars.example`).
