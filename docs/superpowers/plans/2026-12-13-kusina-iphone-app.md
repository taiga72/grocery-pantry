# Kusina iPhone App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kusina runs on Kim's iPhone "Burpee" as a Capacitor app signed with a free Apple ID, and a Mac background job reinstalls it from GitHub `main` before its 7-day signing runs out.

**Architecture:** The existing Vite build (`dist/`) is wrapped by Capacitor 8 (Swift Package Manager). The web code learns three native differences: absolute API address, Google sign-in through Apple's web sign-in sheet, no service worker or web push. `/api/scan` allows the app's origin. Two Node scripts copied from Kita (`~/finance-tracker/scripts/ios-phone.mjs`, `ios-renew.mjs`) build and install; the renewer builds a private git worktree of `origin/main`.

**Tech Stack:** Capacitor 8 (`@capacitor/core`, `@capacitor/ios`, `@capacitor/app`, `@capacitor/cli`), Swift (AuthenticationServices), React 19 + TS, Vercel functions, Supabase JS, Node 24 scripts, vitest, launchd, `xcodebuild`, `xcrun devicectl`.

**Spec:** `docs/superpowers/specs/2026-12-13-kusina-iphone-app-design.md`

## Global Constraints

- Bundle id `com.kimsantiago.kusina`, app name `Kusina`, sign-in redirect `com.kimsantiago.kusina://auth`.
- Live site / API base for the iPhone build: `https://grocery-pantry-rho.vercel.app`. Web build: `VITE_API_BASE` unset → relative `/api/...` exactly as today.
- Allowed app origin for CORS: `capacitor://localhost` only.
- The repo is public: never commit the Apple team id, a device UDID, a Supabase key or any `.env*` file. Signing team comes from env `KUSINA_TEAM`.
- Renewer: LaunchAgent label `com.kimsantiago.kusina.renew`, runs 9:20, 21:20 and at load; renews when under 2 days remain; device from env `KUSINA_DEVICE` (`Burpee`); settings file `~/Library/Application Support/KusinaRenew/.env`; worktree `~/Library/Application Support/KusinaRenew/checkout`; derived data `~/Library/Caches/kusina-ios-build`; log `~/Library/Logs/kusina-renew.log`.
- Kita's and Tally's projects, profiles and LaunchAgents are not touched.
- Work happens on branch `iphone-app` (check the name is free on origin first). Merging to `main` is Kim's call (Task 6).
- No new UI copy beyond: "Reminders aren't available in the iPhone app yet."

## Review Focus

1. **Burpee locked, asleep or off the Wi-Fi at 9:20** — no notification until under a day is left, then one saying to unlock it; the next run retries. Test in Task 5 (`renewMessage`).
2. **A failed run leaves a lock behind** (crash, Mac slept mid-build) — a lock older than 2 hours is ignored, so renewals don't stop forever. Test in Task 5 (`lockIsStale`).
3. **Scan errors from the app** (expired session 401, 422 "no recipe") — error responses carry the CORS header too, or the app shows "Couldn't reach the server" instead of the real message. Test in Task 2.
4. **Vercel web app unchanged** — with `VITE_API_BASE` unset the URL is exactly `/api/scan`; with a trailing slash in the base there's no `//`. Test in Task 2.
5. **Google sign-in sheet closed by the user** — back on the sign-in screen with no error shown. Test in Task 3 (`signInWithProvider` resolves `false`).

---

### Task 1: Signing probe — a Kusina shell installed on Burpee

Stop condition: if the install is refused for the free account's app limit ("maximum number of apps"), stop the plan and report to Kim. Do not touch Kita or Tally.

**Files:**
- Modify: `package.json` (deps + scripts `ios`, `ios:sync`, `ios:phone`)
- Create: `capacitor.config.ts`, `ios/` (from `npx cap add ios`), `scripts/ios-phone.mjs`
- Test: `scripts/ios-phone.test.mjs`

**Interfaces:**
- Produces: `pickPhone(devices: DevicectlDevice[], wanted?: string): { phone: { name: string; udid: string } } | { error: string }`; `buildAndInstall({ udid, team, derived }): void` (build with `-allowProvisioningUpdates DEVELOPMENT_TEAM=<team>`, `devicectl install`); CLI `node scripts/ios-phone.mjs` reading `KUSINA_DEVICE`, `KUSINA_TEAM`. Constant `BUNDLE_ID = 'com.kimsantiago.kusina'`.

- [ ] **Step 1: Branch.** `git ls-remote --heads origin iphone-app` prints nothing; `git switch -c iphone-app`.
- [ ] **Step 2: Write `scripts/ios-phone.test.mjs`**, ported from `~/finance-tracker/scripts/ios-phone.test.mjs`: picks the one reachable physical iPhone; named phone by name or UDID (case-insensitive); named phone not connected → error containing "not connected"; none reachable → "No iPhone is connected"; Simulators ignored. Create `scripts/ios-phone.mjs` exporting a `pickPhone` stand-in that returns `{ error: '' }`.
- [ ] **Step 3: Run** `npx vitest run scripts/ios-phone.test.mjs` — expected: FAIL on assertions (not on import).
- [ ] **Step 4: Implement `pickPhone` and the CLI** as in Kita's `ios-phone.mjs`, plus: refuse with "Set KUSINA_TEAM to your Apple team id." when `KUSINA_TEAM` is unset; pass `DEVELOPMENT_TEAM=${team}` and `CODE_SIGN_STYLE=Automatic` to `xcodebuild`; derived data `~/Library/Caches/kusina-ios-build`.
- [ ] **Step 5: Run** the test — PASS.
- [ ] **Step 6: Capacitor.** `npm i @capacitor/core@^8 @capacitor/ios@^8 @capacitor/app@^8 && npm i -D @capacitor/cli@^8`; `capacitor.config.ts` with `appId`, `appName`, `webDir: 'dist'`, `ios: { contentInset: 'never' }`; `npx cap add ios` (SPM; confirm no `Podfile` is created). Scripts: `"ios": "npm run build && cap sync ios && cap open ios"`, `"ios:sync": "npm run build && cap sync ios"`, `"ios:phone": "node scripts/ios-phone.mjs"`.
- [ ] **Step 7: Find the team id** without committing it: `security cms -D -i` on Tally's profile in `~/Library/Developer/Xcode/UserData/Provisioning Profiles`, field `TeamIdentifier`. Ask Kim for the two public Supabase values and write them to `.env.local` (gitignored).
- [ ] **Step 8: Probe.** With Burpee unlocked: `KUSINA_DEVICE=Burpee KUSINA_TEAM=<id> npm run ios:phone`. Expected: "Done: Kusina is installed…". Then `xcrun devicectl device info apps --device <udid>` lists Kita, Tally and Kusina. If refused → stop condition above.
- [ ] **Step 9: Check nothing personal is staged:** `git diff --cached | grep -E "<team id>|<udid>|eyJ"` prints nothing; `ios/App/App.xcodeproj/project.pbxproj` has no `DEVELOPMENT_TEAM`.
- [ ] **Step 10: Commit** `package.json package-lock.json capacitor.config.ts ios scripts/ios-phone.*` — "iPhone: Capacitor shell and install script"; compare `git show --stat` with that list.

### Task 2: API address and CORS

**Files:**
- Create: `src/lib/apiBase.ts`
- Modify: `src/lib/scanApi.ts:51`, `src/lib/push.ts:52`, `api/scan.ts` (`json()`, `POST`, new `OPTIONS`), `.env.example` (document `VITE_API_BASE`)
- Test: `tests/apiBase.test.ts`, `tests/scan-api.test.ts`

**Interfaces:**
- Produces: `apiUrl(path: string, base?: string): string` (default `base = import.meta.env.VITE_API_BASE ?? ''`); in `api/scan.ts`: `APP_ORIGIN = 'capacitor://localhost'`, `corsHeaders(origin: string | null): Record<string, string>`, `export async function OPTIONS(request: Request): Promise<Response>`.

- [ ] **Step 1: Tests.** `apiUrl('/api/scan', '')` → `'/api/scan'`; `apiUrl('/api/scan', 'https://grocery-pantry-rho.vercel.app/')` → `'https://grocery-pantry-rho.vercel.app/api/scan'`. `corsHeaders('capacitor://localhost')` includes `Access-Control-Allow-Origin: capacitor://localhost`, `Access-Control-Allow-Headers` containing `Authorization` and `Content-Type`, `Access-Control-Allow-Methods: POST, OPTIONS`, `Vary: Origin`; `corsHeaders('https://evil.example')` and `corsHeaders(null)` → `{}`. `OPTIONS` from the app origin → 204 with those headers. `POST` with no token from the app origin → 401 **and** `Access-Control-Allow-Origin: capacitor://localhost`. Stand-ins first (`apiUrl` returns `''`, `corsHeaders` returns `{}`, `OPTIONS` returns 405).
- [ ] **Step 2: Run** `npx vitest run tests/apiBase.test.ts tests/scan-api.test.ts` — the new tests FAIL on assertions.
- [ ] **Step 3: Implement.** `json(body, status, origin)` merges `corsHeaders(origin)`; `POST` reads `request.headers.get('Origin')` once and passes it to every `json(...)` including the error path. Use `apiUrl('/api/scan')` and `apiUrl('/api/push')` at the two fetch sites.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — all PASS.
- [ ] **Step 5: Commit** — "iPhone: absolute API address and CORS for the app".

### Task 3: Google sign-in in the app

**Files:**
- Create: `src/lib/nativeAuth.ts`, `ios/App/App/WebAuthPlugin.swift`, `ios/App/App/MainViewController.swift`
- Modify: `src/screens/SignIn.tsx` (`google()`), `ios/App/App/Info.plist` (`CFBundleURLTypes` scheme `com.kimsantiago.kusina`), `ios/App/App/Base.lproj/Main.storyboard` (custom class `MainViewController`)
- Test: `tests/nativeAuth.test.ts`

**Interfaces:**
- Consumes: Capacitor plugin `WebAuth.start({ url, callbackScheme }) → { url }`, rejects with `code: 'cancelled'`.
- Produces: `APP_REDIRECT = 'com.kimsantiago.kusina://auth'`; `readCallback(url: string): { code: string } | { accessToken: string; refreshToken: string }` (throws provider error text); `signInWithProvider(auth, provider, webAuth = WebAuth): Promise<boolean>`; `isNativeApp(): boolean` (`Capacitor.isNativePlatform()`), exported from `src/lib/nativeAuth.ts` or a small `src/lib/native.ts`.

- [ ] **Step 1: Tests**, ported from `~/finance-tracker/src/lib/nativeAuth.ts` behaviour: `?code=abc` → `{ code: 'abc' }`; `#access_token=a&refresh_token=r` → tokens; `#error_description=Denied` throws "Denied"; nothing → throws "Sign-in didn’t finish. Try again."; `signInWithProvider` with a fake `webAuth` rejecting `{ code: 'cancelled' }` resolves `false` and never calls `exchangeCodeForSession`; with `…://auth?code=abc` calls `exchangeCodeForSession('abc')` and resolves `true`; `signInWithOAuth` called with `redirectTo: APP_REDIRECT, skipBrowserRedirect: true`. Stand-ins first.
- [ ] **Step 2: Run** `npx vitest run tests/nativeAuth.test.ts` — FAIL on assertions.
- [ ] **Step 3: Implement** `nativeAuth.ts` (Kita's, minus `watchSignInLinks`, with `webAuth` injectable) and copy `WebAuthPlugin.swift` unchanged; `MainViewController: CAPBridgeViewController` registers it in `capacitorDidLoad()`. In `SignIn.tsx`, `google()` calls `signInWithProvider(supabase.auth, 'google')` when `isNativeApp()`, keeping the `prompt: 'select_account'` query param; web path unchanged.
- [ ] **Step 4: Run** `npm test && npm run typecheck` — PASS.
- [ ] **Step 5: Kim's dashboard step.** Ask Kim to add `com.kimsantiago.kusina://auth` under Supabase → Authentication → URL Configuration → Redirect URLs; wait for the yes.
- [ ] **Step 6: Verify on Burpee:** `npm run ios:phone` (with `VITE_API_BASE=https://grocery-pantry-rho.vercel.app` in `.env.local`); Continue with Google → Apple's sheet → back in Kusina signed in; closing the sheet leaves the sign-in screen with no error; email sign-in still works.
- [ ] **Step 7: Commit** — "iPhone: Google sign-in through Apple's sign-in sheet".

### Task 4: Native look and the parts that differ

**Files:**
- Modify: `src/main.tsx` (skip service worker when `isNativeApp()`), `src/screens/settings/PhoneNotifications.tsx` (native → the one-line message, no switch), `ios/App/App/Info.plist` (`NSCameraUsageDescription`: "Kusina uses the camera to scan barcodes, receipts and price tags."; `NSPhotoLibraryUsageDescription`: "Kusina reads the photos you pick, like receipts and recipe screenshots."), `ios/App/App/Assets.xcassets` (AppIcon 1024 px from `public/icons/kusina.svg`, splash in the app's background colour)

- [ ] **Step 1: Render the icon:** `sips`/`qlmanage` or `rsvg-convert` from `kusina.svg` to a 1024×1024 PNG with no transparency (iOS rejects alpha in app icons); check with `sips -g hasAlpha` → `no`.
- [ ] **Step 2: Code changes** above; `npm test && npm run typecheck` PASS.
- [ ] **Step 3: Verify on Burpee:** icon and splash show; Settings › Notifications shows "Reminders aren't available in the iPhone app yet."; barcode scan asks for the camera once and reads a code; a receipt photo and a recipe link both come back parsed (proves Task 2 against the live API — requires Task 2 deployed: ask Kim before pushing `iphone-app`, then point `VITE_API_BASE` at its Vercel preview URL for this check).
- [ ] **Step 4: Verify the web app** in the Vercel preview for `iphone-app`: sign-in with Google, a scan, and the notifications switch behave as before.
- [ ] **Step 5: Commit** — "iPhone: icon, splash, permissions; no web push in the app".

### Task 5: The renewer

**Files:**
- Create: `scripts/ios-renew.mjs`
- Modify: `package.json` (scripts `ios:renew`, `ios:renew:on`, `ios:renew:off`)
- Test: `scripts/ios-renew.test.mjs`

**Interfaces:**
- Consumes: the Task 1 CLI, run as `node scripts/ios-phone.mjs` inside the worktree with `KUSINA_DEVICE`, `KUSINA_TEAM`, `VITE_*` in its env (no import).
- Produces (pure, tested): `renewDue(expiresAt: Date | null, now: Date, days = 2): boolean`; `isKusinaProfile(appId: string): boolean` (`/^[A-Z0-9]+\.com\.kimsantiago\.kusina$/`); `launchAgentPlist({ node, script, path, device, log }): string`; `parseEnv(text: string): Record<string, string>`; `lockIsStale(lockMtime: Date, now: Date): boolean` (older than 2 h); `renewMessage(outcome: 'renewed' | 'stale' | 'unreachable' | 'failed', { device, ends, next, now }): string | null` (null = log only, no notification).

- [ ] **Step 1: Tests**, starting from `~/finance-tracker/scripts/ios-renew.test.mjs` (the `renewDue` cases carry over unchanged). New: `isKusinaProfile('ABCDE12345.com.kimsantiago.kusina')` true, Tally's and Kita's ids false; plist has Label `com.kimsantiago.kusina.renew`, `StartCalendarInterval` Hour 9 Minute 20 and Hour 21 Minute 20, `RunAtLoad` true, `KUSINA_DEVICE` Burpee, XML-escapes `&` in a path; `parseEnv` handles comments, blank lines, quoted values; `lockIsStale` false at 1 h 59 m, true at 2 h 1 m; `renewMessage('unreachable', ends 30 h away)` → `null`, at 20 h away → contains "unlock Burpee"; `'renewed'` → contains "good until"; `'stale'` (next ≤ ends) → contains "open the project in Xcode once". Stand-ins first.
- [ ] **Step 2: Run** `npx vitest run scripts/ios-renew.test.mjs` — FAIL on assertions.
- [ ] **Step 3: Implement the pure functions**, then `check()`: env from `parseEnv(settings file)`; refuse without `KUSINA_DEVICE`; read expiry from the derived app's `embedded.mobileprovision`; return if not due (unless `KUSINA_RENEW_FORCE=1`); take the lock (`mkdir`, clearing a stale one); worktree: create with `git -C <repo> worktree add --detach <checkout> origin/main` if missing, else `git fetch origin main` + `git checkout -f --detach FETCH_HEAD`; `npm ci` when `package-lock.json`'s hash differs from the stored one or `node_modules` is missing; set Kusina's profiles aside (Kita's `setProfilesAside`, keyed on `isKusinaProfile`); run `node scripts/ios-phone.mjs` in the checkout with `VITE_API_BASE`, Supabase values, `KUSINA_TEAM`, `KUSINA_DEVICE`; put profiles back on failure; notify per `renewMessage` via `osascript`; release the lock. `--on` / `--off` as Kita's. `<repo>` = this script's repo (the working checkout), so the worktree shares its git objects.
- [ ] **Step 4: Run** `npm test` — PASS.
- [ ] **Step 5: Commit** — "iPhone: renew Kusina from main before its 7-day signing runs out".

### Task 6: Merge, turn on, prove it

- [ ] **Step 1: Whole-branch review** (fresh reviewer), fix findings, `npm test && npm run typecheck` PASS.
- [ ] **Step 2: Ask Kim** whether to merge `iphone-app` into `main` (renewer builds `main`, and Vercel redeploys the CORS change). Push in its own step and check exit status; open the PR and confirm `gh pr view --json headRefOid` equals local HEAD.
- [ ] **Step 3: Settings file:** write `~/Library/Application Support/KusinaRenew/.env` (`KUSINA_TEAM`, `VITE_API_BASE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), mode 600.
- [ ] **Step 4: Forced run:** `KUSINA_DEVICE=Burpee KUSINA_RENEW_FORCE=1 npm run ios:renew`. Expected: notification "Kusina renewed on Burpee, good until <date about 7 days out>"; `security cms -D -i ~/Library/Caches/kusina-ios-build/Build/Products/Debug-iphoneos/App.app/embedded.mobileprovision` ExpirationDate matches; Kita's and Tally's profiles still present and unchanged.
- [ ] **Step 5: Turn on:** `KUSINA_DEVICE=Burpee npm run ios:renew:on`; `launchctl list | grep kusina` shows it; the log's first line says "Not due yet."
- [ ] **Step 6: Update `docs/NATIVE_APP.md`** with what was built, the renewer commands, and what's still open (share sheet, reminders, JillianJ); commit.
