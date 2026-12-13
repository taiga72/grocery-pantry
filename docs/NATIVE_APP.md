# Making Kusina an iPhone app (handoff, 2026-12-13)

Kusina is a Vite + React + TypeScript PWA on Vercel with Supabase. This note is for continuing the
native-app work in Claude Code on Kim's Mac.

## Where things stand (updated 2026-12-13)
- **Built:** Kusina runs on Kim's iPhone "Burpee" as a Capacitor 8 app (`com.kimsantiago.kusina`, Swift
  Package Manager, no CocoaPods), signed with Kim's **free** Apple ID (Kim's choice: 7-day signing).
  Design: `docs/superpowers/specs/2026-12-13-kusina-iphone-app-design.md`; plan:
  `docs/superpowers/plans/2026-12-13-kusina-iphone-app.md`.
- Done from the plan below: 1 (Capacitor), 2 (`VITE_API_BASE` + CORS for `capacitor://localhost` in
  `api/scan.ts`), 3 (Google sign-in through Apple's sign-in sheet: `src/lib/nativeAuth.ts`,
  `ios/App/App/WebAuthPlugin.swift`, redirect `com.kimsantiago.kusina://auth` is in Supabase's Redirect URLs),
  6 (icon, splash). Reminders: the app schedules its own daily reminder for the next 7 days
  (`@capacitor/local-notifications`, `src/lib/appReminders.ts`), as of the last time it was opened; no server push.
- Share sheet: "Kusina" appears when sharing a web link or photos from any app. The `KusinaShare` extension
  (`ios/App/KusinaShare/`, bundle id `com.kimsantiago.kusina.share`) saves the link or the first 4 photos in the
  App Group `group.com.kimsantiago.kusina` and opens Kusina; `ShareInboxPlugin.swift` hands it to the web side
  (`src/lib/shareInbox.ts`), which opens Add a recipe on Your dishes. Design:
  `docs/superpowers/specs/2026-12-13-kusina-share-sheet-design.md`.
- Not done (need the paid account): APNs reminders, TestFlight. JillianJ's phone: not for now.

## Installing and the 7-day renewal
- `KUSINA_DEVICE=Burpee KUSINA_TEAM=<team id> npm run ios:phone` builds and installs from this folder.
  The team id is never committed (the repo is public); don't pick a team in Xcode's Signing tab, as that
  writes it into `project.pbxproj`.
- **One exception, done once on 2026-12-13:** on the free account the build tools can't attach the App Group to the
  signing profiles, so it was ticked by hand in Xcode (Signing & Capabilities → App Groups →
  `group.com.kimsantiago.kusina`, for both the App and KusinaShare targets). That writes `DEVELOPMENT_TEAM` lines
  into `project.pbxproj`: delete them before committing (`tests/ios-shell.test.ts` fails while they're there).
- The renewer (`scripts/ios-renew.mjs`, LaunchAgent `com.kimsantiago.kusina.renew`) runs at 9:20, 21:20 and
  login. It renews both signing profiles, the app's and the share sheet's. Under 2 days left, it builds GitHub's `main` in a private worktree
  (`~/Library/Application Support/KusinaRenew/checkout`) and reinstalls on Burpee. Its settings
  (`KUSINA_TEAM`, `VITE_*`) are in `~/Library/Application Support/KusinaRenew/.env`; log at
  `~/Library/Logs/kusina-renew.log`. On / off / check now: `npm run ios:renew:on` (with `KUSINA_DEVICE`),
  `ios:renew:off`, `ios:renew` (`KUSINA_RENEW_FORCE=1` to force).
- It needs: the Mac on, Burpee on the same Wi-Fi (or cabled) and unlocked now and then, and **Xcode signed in**
  (Settings → Accounts). On 2026-12-13 Xcode was found signed out, which also breaks Kita's and Tally's renewals.
- It runs the copy of itself in the private checkout, so changes to the renewer take effect once on `main`.

## Why go native
The main gain is a **Share extension**: share an Instagram reel / recipe link / screenshot from any app
straight into Kusina (recipes: Your dishes › Add a recipe, `src/screens/meals/RecipeSheet.tsx`,
`/api/scan` mode `recipe` with `{url}` or `{images}`). Home-screen web apps can't be share targets on iOS.

## Plan (Capacitor)
1. `npm i @capacitor/core @capacitor/ios && npm i -D @capacitor/cli`, `npx cap init Kusina <bundle id>`
   with `webDir: dist`. Use Swift Package Manager (Capacitor 7+), so CocoaPods isn't needed.
2. The app calls `/api/scan` with a relative URL (`src/lib/scanApi.ts`). Inside the native shell that must
   become the absolute Vercel URL (e.g. `VITE_API_BASE`), and `api/scan.ts` needs CORS for the
   `capacitor://localhost` origin.
3. Google sign-in: Google blocks OAuth inside embedded web views. Use the system browser
   (`@capacitor/browser` + a custom URL scheme / universal link as the Supabase redirect, then
   `supabase.auth.exchangeCodeForSession`) or a native Google sign-in plugin. Email/password sign-in
   keeps working as-is.
4. Reminders: web push (`src/lib/push.ts`, `api/push.ts`) doesn't run in a native shell. Use
   `@capacitor/push-notifications` with APNs (paid account only) and teach `api/push.ts` to send to APNs.
5. Share extension (paid account; App Group to hand data to the app): accept URLs and images, open
   Kusina at `/meals/dishes` with the recipe sheet (Dishes already accepts `location.state.recipe` /
   `addRecipe`).
6. Icons and splash from `public/` (kaldero icon). Then TestFlight (internal testing, no review, builds
   expire after 90 days) for Kim and the other household member.

Never put API keys (Gemini, Supabase secret) in the app; they stay in Vercel.
