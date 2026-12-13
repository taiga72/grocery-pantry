# Kusina

Shared grocery list, pantry, meals and budget for a two-person household in Cebu (₱).
Mobile-first web app (iPhone Safari / Home Screen), Material 3 design from `design-reference/`.

- **App:** Vite + React + TypeScript, hand-built Material 3 components (`src/styles/tokens.css`).
- **Data:** Supabase (Postgres + email sign-in + realtime). Schema and seed data in `supabase/migrations/`.
- **Hosting:** Vercel: the static app plus one serverless function, `api/scan.ts`, that reads receipt and price-tag
  photos with Gemini (or Claude), using structured JSON output, and looks barcodes up on Open Food Facts.
- **Spec:** `docs/BUILD_PROMPT.md` and the 11 mockups in `design-reference/`.

## One-time setup

### 1. Supabase
1. Create a free project at [supabase.com](https://supabase.com) (region: Singapore is closest to Cebu).
2. **SQL Editor → New query**: paste and run each file in `supabase/migrations/`, oldest first
   (`20261211000000_init.sql`, then `20261211010000_api_grants.sql`, then any newer ones).
3. **Authentication → Sign In / Providers → Email**: keep Email enabled and turn **off** "Confirm email",
   then Save. The app signs in with email + password and never sends email: on new free projects Supabase's
   built-in sender only reaches members of your Supabase organization and its templates can't be edited.
4. **Project Settings → API keys**: copy the *Project URL* and the *publishable* (anon) key for step 2.

### 2. Vercel
1. [vercel.com/new](https://vercel.com/new) → import `grocery-pantry` from GitHub (framework: Vite, defaults are fine).
2. **Environment Variables**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from step 1.4. Deploy.

### 2a. Receipt and price-tag reading (Gemini API key)
1. Use an existing Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey), or create one there.
2. Vercel → your project → **Settings → Environment Variables**: add `GEMINI_API_KEY` (Production and Preview),
   then **Deployments → ⋯ → Redeploy**. Optional: `GEMINI_MODEL` to use another model (default `gemini-3.8-flash`).
   The key stays on the server: the browser only ever talks to `/api/scan`, which also checks that the caller is
   signed in and in a household. Barcode lookups work without any key.
3. Alternative: set `ANTHROPIC_API_KEY` instead to read photos with Claude (`claude-opus-5-5`). If both are set,
   Gemini is used.

### 2b. Google sign-in (after Vercel gives you a URL)
1. [Google Cloud console](https://console.cloud.google.com/) → create a project (e.g. "Grocery Pantry").
2. **Google Auth Platform → Branding**: app name "Grocery + Pantry", your email as support and developer contact.
3. **Audience**: User type *External*. While it says *Testing*, add both of your Google emails under
   **Test users** (or press *Publish app*; the basic email/profile scopes don't need Google review).
4. **Clients → Create client → Web application**
   - Authorized JavaScript origins: your Vercel URL, e.g. `https://grocery-pantry.vercel.app`
   - Authorized redirect URIs: the *Callback URL* shown in Supabase → Authentication → Sign In / Providers → Google
     (looks like `https://YOUR-PROJECT.supabase.co/auth/v1/callback`)
5. Copy the **Client ID** and **Client secret** into Supabase → Authentication → Sign In / Providers → **Google**,
   turn it on, Save.
6. Supabase → Authentication → **URL Configuration**: Site URL = your Vercel URL; add `https://YOUR-VERCEL-URL/**`
   under Redirect URLs.

### 2c. Phone notifications (Phase 6)
1. Supabase → **SQL Editor** → paste all of `supabase/migrations/20261211020000_push.sql` → **Run**, then do the same with `supabase/migrations/20261211030000_push_server_access.sql` (lets the notification server read its keys; without it "Turn on" says "permission denied for table app_secrets").
   It makes two server-only tables and an hourly job that calls `https://grocery-pantry-rho.vercel.app/api/push`
   (change that URL in the file first if your app lives elsewhere). If the `pg_cron` or `pg_net` line fails, turn both
   on under Database → Extensions and run the file again.
2. Supabase → Project Settings → **API Keys** → copy the **secret** key (`sb_secret_…`, or the legacy `service_role` key).
   Vercel → Project → Settings → Environment Variables → add `SUPABASE_SECRET_KEY` with it → **Redeploy**.
   This key can read every household's data: keep it in Vercel only.
3. On iPhone: open the app in Safari → Share → **Add to Home Screen** → open Kusina from the Home Screen →
   Reminders (bell on Home) → **Turn on**. A test notification should arrive. iOS 16.4 or newer is needed.

The notification keys (VAPID) are made automatically on first use and stored in `app_secrets`.
Each household gets at most one notification a day, in the hour picked under Reminders → Send at.

### 3. First run
1. Open the Vercel URL, tap **Continue with Google** (or create an email + password account), then choose **Start new** — the starter Weekly, Every 2 weeks
   and Household items are added automatically.
2. Your partner signs in the same way on their phone and chooses **Join with code** using the code shown in Settings
   (avatar at top right of Home).

## Development

```sh
cp .env.example .env.local   # fill in the two values
npm install
npm run dev     # the app; /api/scan isn't served by Vite: use `npx vercel dev` to try scanning locally
npm test        # unit tests
npm run build   # typecheck + production build
```

## Build phases
1. ✅ Plan, design tokens, app shell, 5-tab navigation, data model, seed data
2. ✅ Shopping list + Add item (duplicate merge, recurring items, undo)
3. ✅ Pantry, Item details, Reminders
4. ✅ Scanning: barcode (Open Food Facts, remembered once named), receipt + price tag (Gemini or Claude via `api/scan.ts`),
   Receipt review, Past trips, household spending
5. ✅ Meals (week plan, ingredients vs pantry/list, swap), Budget (combined budget by category, week/month,
   snack card + limit, price changes, recent trips), Home overview
6. ✅ Kusina name and icon, installable app (manifest, service worker, offline shell), Web Push: once-a-day
   notification for expiring items, low stock, shopping day and tonight's meal (`api/push.ts`, hourly Supabase pg_cron job)

## Daily snapshots (optional)

Supabase → **SQL Editor** → paste all of `supabase/migrations/20261213000000_snapshots.sql` → **Run**. Kusina then saves a copy of your data every night at 3 AM (Manila) and keeps 14 days; Settings › Your data › Back up and restore lists them with a Roll back button. It needs pg_cron, which the Reminders setup already turned on.

Saved recipes (Your dishes › + reads a recipe link or screenshots): Supabase → **SQL Editor** → paste `supabase/migrations/20261213010000_saved_recipes.sql` → **Run**. It lets a meal have status `saved` (kept in Your dishes, not on the calendar).
