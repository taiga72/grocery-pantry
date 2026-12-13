# Kusina as an iPhone app, renewed by itself (design, 2026-12-13)

## Intent
Kim wants Kusina installed on their iPhone ("Burpee") as a real app rather than the home-screen web app. They
chose to stay on the **free Apple ID**, which signs an app for only 7 days, so the Mac has to reinstall it by
itself before it stops opening, the same way Kita and Tally already are. Background: `docs/NATIVE_APP.md`.

## Goals
1. Kusina runs on Burpee as a native app wrapping today's web build, with the kaldero icon and splash.
2. Everything that works in the web app works in the shell, except reminders: email and Google sign-in, all
   the scanning (receipts, price tags, barcodes, recipes from a link or screenshots), the household data.
3. A background job on the Mac reinstalls it before the 7-day signing runs out, building what's on GitHub
   `main`, and tells Kim through a Mac notification when it can't.

## Non-goals (this round)
- Share-sheet entry, push via APNs, TestFlight: all need the paid account. (A links-only share sheet on free
  signing is worth a later look; not in this work.)
- Installing on any phone other than Burpee (JillianJ: "not for now").
- Reminders in the shell. Web push can't run there; the Reminders screen says so instead of offering a switch
  that fails. Local notifications are a possible later step.
- App Store or any distribution.

## Anti-goals (would be a failure even if it technically works)
- The app expires on Burpee because the renewer silently gave up, or because Kim had uncommitted work.
- The renewer installs a half-finished local edit instead of `main`.
- A secret key (Gemini, Anthropic, Supabase secret/service role) goes into the app or the repo. The repo is
  **public**: nothing personal (Apple team id, device UDID) is committed either.
- The web app on Vercel changes behaviour for its current users.

## Constraints and facts found
- Stack: Vite + React 19 + TS, react-router `BrowserRouter`, Supabase (`src/lib/supabase.ts`, needs
  `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` at build time), API on Vercel (`api/scan.ts`, `api/push.ts`,
  web-standard `POST(request)` handlers). The app calls `/api/scan` and `/api/push` with relative URLs
  (`src/lib/scanApi.ts:51`, `src/lib/push.ts:52`). `/api/scan` requires the Supabase bearer token.
- Live site for this project: `https://grocery-pantry-rho.vercel.app` (the address the hourly push job calls,
  README:52). There's no local `.env`; the build needs the two Supabase values once (setup step below).
- Mac: Xcode 27, Node 24, free Apple ID team, Burpee paired over Wi-Fi. No CocoaPods: use Capacitor's Swift
  Package Manager setup.
- Prior art to copy, all in `~/finance-tracker` (Kita), proven on this Mac:
  - Capacitor 8 config and `ios`, `ios:sync`, `ios:phone`, `ios:renew(:on/:off)` scripts (`package.json`).
  - Google sign-in in the shell: `src/lib/nativeAuth.ts` + `ios/App/App/WebAuthPlugin.swift`
    (Apple's web sign-in sheet, return to `<scheme>://auth`, `exchangeCodeForSession`).
  - `scripts/ios-phone.mjs` (pick a paired phone, `xcodebuild -allowProvisioningUpdates`, `devicectl install`)
    and `scripts/ios-renew.mjs` (expiry check, set old profiles aside so Xcode fetches fresh ones, LaunchAgent,
    notifications), both with tests.
  - Tally's `~/Library/Application Support/TallyReinstall/reinstall.sh`: builds from a private worktree of
    `origin/main`, `npm ci` only when the lockfile changes, lock dir against overlapping runs.
- Free account: the Kita and Tally signing stays untouched; Kusina adds one more app id. A free Apple ID allows
  about 3 self-signed apps per phone. Burpee holds 2 (Kita with its widget, Tally; `devicectl device info apps`,
  2026-12-13); whether Kita's widget counts toward the 3 is unverified. **So the first build step is a signing
  probe:** a blank Kusina shell signed and installed on Burpee, before any other work. If Burpee refuses it,
  work stops and Kim decides what gives way (builder's call to stop; Kim's call what to drop).

## Approaches (for the reinstall job)
1. **Kita's form:** in the repo, tested, on/off commands, renews when 2 days are left; builds the working
   checkout and refuses when it has uncommitted changes, so it can expire mid-edit.
2. **Tally's form:** private copy of GitHub `main`, so local edits never block it; untested loose script,
   rebuilds daily whether due or not.
3. **Both (picked by Kim):** Kita's form and timing, building from a private worktree of `origin/main` like
   Tally. Chosen because it never installs half-finished work and never gets blocked by it.

## The design

### The app (stage 1)
- Capacitor 8 (`@capacitor/core`, `/ios`, `/app`, `/cli`), `appId: com.kimsantiago.kusina`, `appName: Kusina`,
  `webDir: dist`, Swift Package Manager. `ios/` is committed, minus the signing team (see Signing).
- **API address:** a `VITE_API_BASE` build value, set to the live site for the iPhone build and empty for the
  web build, so Vercel keeps using relative URLs. Both fetch sites use one helper.
- **CORS:** `/api/scan` answers `OPTIONS` and adds `Access-Control-Allow-Origin` for the app's origin only
  (`capacitor://localhost`), allowing `Authorization` and `Content-Type`. Other origins stay as today.
  `/api/push` is left alone (reminders are off in the shell).
- **Google sign-in:** copy Kita's `WebAuthPlugin.swift` and `nativeAuth.ts`, with the redirect
  `com.kimsantiago.kusina://auth` registered as a URL scheme. `SignIn.tsx` uses it when running in the native
  shell and keeps today's web flow otherwise. **Kim adds that redirect** in Supabase → Authentication → URL
  Configuration → Redirect URLs (a dashboard step only Kim can do).
- **In the shell:** no service worker registration (`src/main.tsx`), reminders screen shows "Reminders aren't
  available in the iPhone app yet". Camera and photo prompts get usage strings in `Info.plist` (barcode
  scanner uses the camera; receipts use the photo picker/camera).
- **Look:** icon and splash from `public/icons` (kaldero; the 1024 px iOS icon rendered from `kusina.svg`, since the largest PNG is 512 px); safe areas as the web app already handles them.
- `npm run ios` (build, sync, open Xcode) and `npm run ios:phone` (build and install on a named phone) as in Kita.

### Signing
- The Apple team id is never committed. Local builds read it from Xcode as Kita does; the renewer passes
  `DEVELOPMENT_TEAM` to `xcodebuild` from its own settings, so the private `main` checkout builds unchanged.

### The reinstall job (`scripts/ios-renew.mjs`)
- Runs at 9:20 AM, 9:20 PM and at login (20 minutes after Kita's runs so the two don't build at once; builder's call) (LaunchAgent `com.kimsantiago.kusina.renew`), turned on with
  `KUSINA_DEVICE=Burpee npm run ios:renew:on`, off with `npm run ios:renew:off`, checked by hand with
  `npm run ios:renew` (`KUSINA_RENEW_FORCE=1` to reinstall anyway).
- Does nothing until the installed build's signing has under 2 days left (or can't be read).
- When due: a private worktree of `origin/main` under `~/Library/Application Support/KusinaRenew/checkout`
  (created once, then `fetch` + detached checkout of `origin/main`), `npm ci` only when `package-lock.json`
  changed, build with `VITE_API_BASE` and the Supabase values from `~/Library/Application Support/KusinaRenew/.env`,
  set Kusina's old profiles aside, `xcodebuild -allowProvisioningUpdates`, `devicectl install` on Burpee, try
  to open it. A lock stops two runs overlapping.
- Notifications: "Kusina renewed on Burpee, good until <date>" on success; if the phone can't be reached, retry
  quietly at the next run and notify only when under a day is left; if the new signing didn't move forward,
  say to open the project in Xcode once. Old profiles are put back when a build fails. Log at
  `~/Library/Logs/kusina-renew.log`.
- The pure parts (is it due, which profiles are Kusina's, the LaunchAgent file, which phone) have vitest tests.

### One-time setup (Kim, guided)
1. Supabase: add `com.kimsantiago.kusina://auth` to the Redirect URLs.
2. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public ones Vercel already has) into
   `.env.local` for local builds; the renewer gets a copy in its own folder.
3. First install from Xcode with Burpee unlocked; trust the developer on the phone if iOS asks.
4. `KUSINA_DEVICE=Burpee npm run ios:renew:on`.

## Left to the builder
- File layout of the native helpers, test file names, exact notification wording within the rules above.
- Whether `ios-phone.mjs` is shared by the renewer or the renewer calls `xcodebuild` itself.
- Splash colours from the app's existing theme.
