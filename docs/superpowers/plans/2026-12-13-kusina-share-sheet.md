# Kusina in the iPhone Share Sheet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Share a recipe link or photos from any iPhone app to Kusina, which opens Add a recipe on Your dishes with them.

**Architecture:**
- A share extension (`KusinaShare`) writes what was shared into the App Group folder and asks iOS to open Kusina.
- In the app, a Capacitor plugin (`ShareInbox`) hands that over to the web side and empties the folder.
- A pure function decides what to do with it, and a hook opens Your dishes with the result.
- The reinstall job renews both signing profiles.

**Tech Stack:** Swift (UIKit share extension, Capacitor 8 plugin), React 19 + TS, vitest, Node renewer script.

**Spec:** `docs/superpowers/specs/2026-12-13-kusina-share-sheet-design.md`

## Global Constraints

- **App Group** `group.com.kimsantiago.kusina`.
- **Bundle ids:** `com.kimsantiago.kusina` (the app) and `com.kimsantiago.kusina.share` (the extension).
- **iOS 15.0 minimum** for both targets.
- **Never commit `DEVELOPMENT_TEAM`**, the Apple team ID, device UDIDs or `.env*`. The repo is public. Never add `.superpowers/`.
- **Links and photos only.** No shared text.
- **At most 4 photos are read.** With more selected, Kusina takes the first 4 and shows "Kusina reads up to 4 photos at a time, so it took the first 4."
- **A share older than 24 hours is dropped.**
- **Fallback copy** when iOS won't open Kusina: "Saved. Open Kusina to add it."
- **Web app behaviour unchanged.** Everything new runs only when `isNativeApp()`.
- **Don't touch Kita's or Tally's** projects, profiles or LaunchAgents.

## Starting point

The tree on branch `share-sheet` holds the throwaway test's uncommitted files. Each task says what happens to the spike's files:
- **Native config** (project file, entitlements, extension Info.plist) is kept as configuration and checked by structural tests.
- **Logic** (`src/lib/shareInbox.ts`, the edits to `Dishes.tsx` and `RecipeSheet.tsx`, the Swift collection code) is rewritten under its task's tests.

## Review Focus

1. **A share arriving while Add a recipe is already open on Your dishes,** halfway through a review. Expected: the new share replaces it and starts reading.
2. **Cold launch from the share sheet** (Kusina swiped away), while the household is still loading. Expected: the share opens once Kusina is ready, not lost and not opened twice.
3. **Opening Kusina and coming back to the front close together.** Both look at the inbox. Expected: the share opens once.
4. **A HEIC photo or a large PNG screenshot.** Expected: it is read like a photo picked in Add a recipe.
5. **A shared link that is Instagram, TikTok or Facebook.** Expected: the server's existing "Screenshot the caption…" message, not a generic error.

---

### Task 1: Decide what a share becomes

**Files:**
- Replace: `src/lib/shareInbox.ts`. The pure part goes here; Task 2 adds the hook to the same file.
- Test: `tests/shareInbox.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface InboxNote { found: boolean; url?: string | null; images?: string[]; total?: number; at?: number } // at: Unix seconds
  export type SharePickup = { kind: 'link'; url: string } | { kind: 'photos'; images: string[]; tookFirst: boolean };
  export const SHARE_MAX_AGE_MS = 86_400_000;
  export function decidePickup(note: InboxNote, now: Date, maxAgeMs = SHARE_MAX_AGE_MS): SharePickup | null;
  ```

- [ ] **Step 1: Write the file with stand-ins.** Export the types and constant above, and `decidePickup` returning `null`. Delete the spike's body.
- [ ] **Step 2: Write the failing tests in `tests/shareInbox.test.ts`.** `now = new Date('2026-12-14T03:00:00Z')`, `at = now/1000 - 60`.
  - `found: false` → `null`.
  - `at` missing → `null`. `at` 25 h old → `null`. `at` 23 h old with a url → `{kind:'link', url}`.
  - `url: 'https://example.com/adobo'` and no images → `{ kind: 'link', url: 'https://example.com/adobo' }`.
  - `url: 'file:///x.jpg'` or `'ftp://x'` with no images → `null`.
  - Images `['a','b']` with `total: 2` → `{ kind: 'photos', images: ['a','b'], tookFirst: false }`.
  - 4 images with `total: 6` → `tookFirst: true`.
  - 6 images with `total: 6` → `images` has length 4 and `tookFirst: true`. The extension should never send more than 4; this guards it anyway.
  - Images and a url together → photos win.
  - `total` missing → `tookFirst: false`.
- [ ] **Step 3: Run the tests and see them fail.**
  - Run: `npx vitest run tests/shareInbox.test.ts`
  - Expected: FAIL on assertions. The four `null` cases pass against the stand-in; note them as never seen failing.
- [ ] **Step 4: Implement `decidePickup`.**
  - Stale means `!at || now - at*1000 > maxAgeMs`.
  - Photos means `images.length > 0`: take `images.slice(0, 4)`, with `tookFirst = (total ?? images.length) > 4 || images.length > 4`.
  - Otherwise a link if `/^https?:\/\//i` matches.
- [ ] **Step 5: Run the tests and see them pass.**
  - Run: `npx vitest run`
  - Expected: all pass.
- [ ] **Step 6: Commit** `src/lib/shareInbox.ts` and `tests/shareInbox.test.ts` by path:
  - Message: "Share sheet: decide what a shared link or photos become".

### Task 2: Open Your dishes with the share

**Files:**
- Modify: `src/lib/shareInbox.ts` (add the hook), `src/App.tsx`, `src/screens/meals/Dishes.tsx`, `src/screens/meals/RecipeSheet.tsx`.

**Interfaces:**
- Consumes: `decidePickup` and `InboxNote` from Task 1.
- Produces:
  - `export interface SharedRecipe { id: number; url?: string; images?: PreparedImage[]; tookFirst?: boolean }`
  - `export function useShareInbox(): void`
  - The native plugin `ShareInbox` with `take(): Promise<InboxNote>` (Task 3 provides it).
  - Navigation state `{ share: SharedRecipe }` on `/meals/dishes`.

This task has no screen-test setup (the repo has no DOM test library). It is verified by typecheck here and by the phone checks in Task 4. Say so in the PR.

- [ ] **Step 1: Write `useShareInbox` in `src/lib/shareInbox.ts`.**
  - Native only.
  - Runs on mount and on `visibilitychange` to visible.
  - A module-level `busy` flag stops two pickups at once.
  - Calls `ShareInbox.take()` and then `decidePickup(note, new Date())`.
  - Photos go through `prepareFile(new File([bytes], …, {type:'image/jpeg'}))`.
  - Navigates to `/meals/dishes` with `{ share: { id: Date.now(), … } }`.
  - Errors go to `console.warn` only.
- [ ] **Step 2: Mount it.** Call `useShareInbox()` inside the existing ready-branch component in `src/App.tsx`, next to `useAppReminders()`, so it only runs signed in. Rename that component `NativeHooks`.
- [ ] **Step 3: Dishes reacts to every share.**
  - In `Dishes.tsx`, a `useEffect` keyed on `incoming?.share?.id` sets `shared` and opens the sheet.
  - Clear the hand-off from history as the existing code does.
  - Render `<RecipeSheet key={shared?.id ?? 'manual'} shared={shared} …/>` so a new share remounts it (Review Focus 1).
- [ ] **Step 4: RecipeSheet uses the share.**
  - `RecipePick` starts with `shared.url` or `shared.images`.
  - It starts reading on mount unless `shared.tookFirst`.
  - When `tookFirst`, it shows the exact note from Global Constraints above the photos.
- [ ] **Step 5: Verify.**
  - Run: `npm run typecheck`. Expected: exit 0.
  - Run: `npx vitest run`. Expected: all pass.
- [ ] **Step 6: Commit** the four files by path:
  - Message: "Share sheet: open Add a recipe on Your dishes with what was shared".

### Task 3: The share extension and the plugin

**Files:**
- Keep from the spike, as configuration:
  - `ios/App/App.xcodeproj/project.pbxproj`, with no `DEVELOPMENT_TEAM`
  - `ios/App/App/App.entitlements`
  - `ios/App/KusinaShare/KusinaShare.entitlements`
  - `ios/App/KusinaShare/Info.plist`
- Rewrite: `ios/App/KusinaShare/ShareViewController.swift`, `ios/App/App/ShareInboxPlugin.swift`.
- Modify: `ios/App/App/MainViewController.swift` (register the plugin).
- Test: `tests/ios-shell.test.ts`.

**Interfaces:**
- Produces:
  - The App Group file `share-inbox/share.json` with `{url: string|null, images: Int, total: Int, at: Double}`, plus `image-1.jpg`…`image-4.jpg`.
  - The plugin `ShareInbox.take()`, which resolves `{found:false}` or `{found:true, url, images: [base64], total, at}` and then deletes `share-inbox`.

- [ ] **Step 1: Write the failing structural tests in `tests/ios-shell.test.ts`.** Add to the existing describe:
  1. `MainViewController.swift` matches `/registerPluginInstance\(ShareInboxPlugin\(\)\)/`.
  2. `project.pbxproj` contains `KusinaShare.appex in Embed Foundation Extensions`, `PRODUCT_BUNDLE_IDENTIFIER = com.kimsantiago.kusina.share;`, `CODE_SIGN_ENTITLEMENTS = App/App.entitlements;` and `ShareInboxPlugin.swift in Sources`, and does not match `/DEVELOPMENT_TEAM/`.
  3. Both entitlements files contain `<string>group.com.kimsantiago.kusina</string>`.
  4. `KusinaShare/Info.plist`:
     - has `NSExtensionActivationSupportsWebURLWithMaxCount` with `1`
     - has `NSExtensionActivationSupportsImageWithMaxCount` with `20`
     - has no `NSExtensionActivationSupportsText`
     - has `com.apple.share-services`
  5. `ShareViewController.swift` contains `"total"`, `Saved. Open Kusina to add it.` and `group.com.kimsantiago.kusina`.
- [ ] **Step 2: Run the tests and see them fail.**
  - Run: `npx vitest run tests/ios-shell.test.ts`
  - Expected: test 1 passes against the spike (registration exists), so note it as never seen failing. Tests 4 and 5 FAIL (the spike uses 4 photos, has Text, and has no `total` or fallback). Tests 2 and 3 pass against the kept config, so note them too.
- [ ] **Step 3: Edit `Info.plist`.** Image max `20`; remove the Text key.
- [ ] **Step 4: Rewrite `ShareViewController.swift`.**
  - Collect the first web URL (not a file URL) and images, saving the first 4 as JPEG at quality 0.85 and counting all of them in `total`.
  - Write `share.json` last, so a half-written share is never picked up.
  - Open `com.kimsantiago.kusina://share` through the `UIApplication` found up the responder chain, using `open(_:options:completionHandler:)`.
  - On `true`: complete the request.
  - On `false`, or with no `UIApplication` found: show "Saved. Open Kusina to add it." and a Done button that completes the request.
- [ ] **Step 5: Rewrite `ShareInboxPlugin.swift`.** Read `share.json` and the images it names. Return `total` and `at` too, then remove the folder. A missing or unreadable file resolves `{found:false}`.
- [ ] **Step 6: Run the tests and see them pass.**
  - Run: `npx vitest run`. Expected: all pass.
  - Run: `npm run typecheck`. Expected: exit 0.
- [ ] **Step 7: Build onto Burpee.**
  - Run: `KUSINA_DEVICE=Burpee KUSINA_TEAM=<from Kusina's profile> npm run ios:phone`
  - Expected: `Done: Kusina is installed and open on Burpee.`
  - Then: `grep -c DEVELOPMENT_TEAM ios/App/App.xcodeproj/project.pbxproj`. Expected: 0.
- [ ] **Step 8: Commit by path.** The six iOS files, the KusinaShare folder and the test.
  - Message: "Share sheet: KusinaShare extension and the ShareInbox plugin".
  - Before committing: `git diff --cached | grep -c DEVELOPMENT_TEAM`, expected 0.

### Task 4: Renew both parts, document, check on the phone

**Files:**
- Modify: `scripts/ios-renew.mjs` (`isKusinaProfile`), `scripts/ios-renew.test.mjs`, `docs/NATIVE_APP.md`.

- [ ] **Step 1: Change the failing test.** In `scripts/ios-renew.test.mjs`, add `expect(isKusinaProfile('ABCDE12345.com.kimsantiago.kusina.share')).toBe(true)`. Keep `.kusina.extra` → false.
- [ ] **Step 2: Run the tests and see them fail.**
  - Run: `npx vitest run scripts/ios-renew.test.mjs`
  - Expected: FAIL on the `.share` assertion.
- [ ] **Step 3: Widen the regex.** Use `/^[A-Z0-9]+\.com\.kimsantiago\.kusina(\.share)?$/` and update its doc comment.
- [ ] **Step 4: Run the tests and see them pass.**
  - Run: `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Update `docs/NATIVE_APP.md`.**
  - The share sheet: what it does and where the code lives.
  - The one-time Xcode step: Signing & Capabilities → App Groups → tick `group.com.kimsantiago.kusina` for App and KusinaShare.
  - Then delete the `DEVELOPMENT_TEAM` lines before committing.
  - The renewer renews both profiles.
- [ ] **Step 6: Commit** the three files by path:
  - Message: "Share sheet: renew both signing profiles; native app note".
- [ ] **Step 7: Phone checks with Kim on Burpee.** Share a link, 2 photos and 6 photos (6 photos → note shown, no auto-read):
  - (a) Kusina swiped away
  - (b) Kusina open on Home
  - (c) Kusina open on Your dishes with Add a recipe mid-review
  - (d) signed out, then after signing in
  - (e) an Instagram link, which should show the screenshot message
  - Record each result in the ledger.

## After the merge (finishing step, needs Kim's go-ahead to push)

The renewer runs from `main`, so the renewal check comes after merge and push:
- Run: `KUSINA_RENEW_FORCE=1 npm run ios:renew`
- Expected: "Moved 2 old Kusina signing profile(s)", then a successful install.
- Both fresh profiles list `group.com.kimsantiago.kusina`, and sharing a link still works.
