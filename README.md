# Grocery + Pantry

Shared grocery list, pantry, meals and budget for a two-person household in Cebu (₱).
Mobile-first web app (iPhone Safari / Home Screen), Material 3 design from `design-reference/`.

- **App:** Vite + React + TypeScript, hand-built Material 3 components (`src/styles/tokens.css`).
- **Data:** Supabase (Postgres + email sign-in + realtime). Schema and seed data in `supabase/migrations/`.
- **Hosting:** Vercel (static app now; serverless functions for receipt scanning and push in later phases).
- **Spec:** `docs/BUILD_PROMPT.md` and the 11 mockups in `design-reference/`.

## One-time setup

### 1. Supabase
1. Create a free project at [supabase.com](https://supabase.com) (region: Singapore is closest to Cebu).
2. **SQL Editor → New query**: paste all of `supabase/migrations/20261211000000_init.sql` and run it.
3. **Authentication → URL Configuration**: set *Site URL* to your Vercel URL (step 2) and add it under *Redirect URLs*.
4. **Authentication → Emails → Magic Link** template: add the line `Your code: {{ .Token }}` so the email
   includes a 6-digit code. Typing the code keeps you inside the Home Screen app instead of opening Safari.
5. **Project Settings → API keys**: copy the *Project URL* and the *publishable* (anon) key for step 2.

The built-in email sender is rate-limited (a few emails per hour), which is fine for two people.

### 2. Vercel
1. [vercel.com/new](https://vercel.com/new) → import `grocery-pantry` from GitHub (framework: Vite, defaults are fine).
2. **Environment Variables**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from step 1.5. Deploy.

### 3. First run
1. Open the Vercel URL, sign in with your email, choose **Start new** — the starter Weekly, Every 2 weeks
   and Household items are added automatically.
2. Your partner signs in on their phone and chooses **Join with code** using the code shown in Settings
   (avatar at top right of Home).

## Development

```sh
cp .env.example .env.local   # fill in the two values
npm install
npm run dev
npm test        # unit tests
npm run build   # typecheck + production build
```

## Build phases
1. ✅ Plan, design tokens, app shell, 5-tab navigation, data model, seed data
2. Shopping list + Add item (duplicate merge, recurring items, undo)
3. Pantry, Item details, Reminders
4. Scanning: barcode, receipt + price tag (Claude vision via serverless function), Receipt review
5. Meals, Budget, Home overview
6. PWA install + Web Push notifications
