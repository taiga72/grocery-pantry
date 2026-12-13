# Making Kusina an iPhone app (handoff, 2026-12-13)

Kusina is a Vite + React + TypeScript PWA on Vercel with Supabase. This note is for continuing the
native-app work in Claude Code on Kim's Mac.

## Where things stand
- The PWA works (Add to Home Screen). Live at the Vercel main URL; data in Supabase.
- Kim's Mac (checked 2026-12-13): macOS 27, Xcode 27 + iOS 27 SDK and simulators, Node 24, git, GitHub CLI
  signed in as taiga72. One "Apple Development" certificate, no "Apple Distribution". CocoaPods not installed.
  The repo isn't cloned there yet.
- Open question for Kim: paid Apple Developer Program ($99/yr) or a free Apple ID? Free signing expires
  after 7 days and can't do push or a share extension.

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
