# Reminders in the iPhone App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Kusina iPhone app schedules its own daily reminder for the next 7 days, from the same digest the server sends, refreshed whenever the app opens or data changes.

**Architecture:** A pure planner turns household data + settings into up to 7 dated notifications using `buildDigest`. A small native layer (`@capacitor/local-notifications`) cancels and reschedules them, handles taps, and is driven by a hook mounted in the ready app shell. The Reminders screen's in-app card gets Turn on / Send a test / Turn off.

**Tech Stack:** React 19 + TS, Capacitor 8 `@capacitor/local-notifications`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-13-kusina-app-reminders-design.md`

## Global Constraints

- 7 days ahead, at most one notification per day, at `sendHour(settings)` in the phone's local time; none for a day whose digest is null; none for today once its hour has passed.
- Content only from `buildDigest` (`src/data/digest.ts`); the web app, `api/push.ts` and the server digest are unchanged.
- Notification ids 1–7 for days, 99 for the test; the planner never uses other ids, so cancelling Kusina's pending reminders can't touch anything else.
- On/off is per phone: localStorage key `kusina:app-reminders` = `'1'` / `'0'`.
- Signed out → nothing scheduled.
- Work on branch `app-reminders` (check `git ls-remote --heads origin app-reminders` is empty first). Merging and pushing are Kim's call.

## Review Focus

1. **Today's hour already passed** — no notification for today; tomorrow's is the first. Test in Task 1.
2. **Every switch off, or nothing to say all week** — nothing scheduled, and earlier ones are cancelled. Tests in Tasks 1 and 2.
3. **Data changes quickly (ticking off several list items)** — rescheduling is debounced, and each run cancels before scheduling, so no duplicates. Test in Task 2 (`replaceReminders` cancels first).
4. **iOS permission denied** — the card says how to allow it in Settings, and nothing is scheduled. Verified on device in Task 3.
5. **Signing out on the phone** — pending reminders are cleared. Verified on device in Task 3.

---

### Task 1: The planner

**Files:**
- Create: `src/data/appReminders.ts`
- Test: `tests/appReminders.test.ts`

**Interfaces:**
- Consumes: `buildDigest(input, now: LocalNow)`, `sendHour(settings)` from `src/data/digest.ts`; `NotificationSettings` from `src/data/pantry`.
- Produces: `interface PlannedReminder { id: number; at: Date; title: string; body: string; url: string }`;
  `planAppReminders(input: { items: Item[]; entries: ListEntry[]; meals: Meal[]; settings: NotificationSettings }, now: Date, days = 7): PlannedReminder[]` — uses the device's local calendar (`getFullYear/getMonth/getDate/getDay`), `at = new Date(y, m, d + i, sendHour(settings))`, `id = i + 1`.

- [ ] **Step 1: Branch** (`git switch -c app-reminders` after the ls-remote check).
- [ ] **Step 2: Tests** (build dates with local constructors so they pass in any time zone; build fixtures with the factories the existing digest tests use — find them with `grep -l buildDigest tests/`): a meal planned for 2026-12-15 with `now = new Date(2026, 11, 14, 8)` and `dailySummaryTime: '09:00'` gives a reminder at `new Date(2026, 11, 15, 9)` titled `Tonight: <title>` and none on days without meals (other switches off); `now` at 10:00 with a meal today → no reminder today; all switches off → `[]`; never more than 7, ids within 1–7 and equal to day index + 1; shopping-day line only on `shoppingWeekday` with pending entries; an item expiring in 3 days with `expiryDaysBefore: 2` appears from day 1, not day 0 (proves per-day dates reach `buildDigest`). Stand-in returns `[]`.
- [ ] **Step 3: Run** `npx vitest run tests/appReminders.test.ts` — FAIL on assertions (the all-off test may pass against the stand-in; note it).
- [ ] **Step 4: Implement** `planAppReminders`.
- [ ] **Step 5: Run** `npx vitest run && npm run typecheck` — PASS.
- [ ] **Step 6: Commit** — "App reminders: plan the next 7 days from the daily digest".

### Task 2: Scheduling on the phone

**Files:**
- Modify: `package.json` (`@capacitor/local-notifications@^8`), then `npx cap sync ios` (check `ios/App/CapApp-SPM/Package.swift` lists it)
- Create: `src/lib/appReminders.ts`
- Modify: `src/App.tsx` (mount the hook in the `ready` branch of `Gate`; on `signed-out` call `clearAppReminders()`)
- Test: `tests/appRemindersNative.test.ts`

**Interfaces:**
- Consumes: `planAppReminders` (Task 1); `isNativeApp()` from `src/lib/nativeAuth.ts`.
- Produces: `type AppReminderState = 'on' | 'off' | 'denied'`; `appReminderState(): Promise<AppReminderState>`; `turnOnAppReminders(): Promise<void>` (throws "Notifications are off for Kusina. Turn them on in Settings → Notifications → Kusina." when denied); `turnOffAppReminders()`; `clearAppReminders()`; `sendAppTest()` (id 99, in 5 s, "Reminders are on. You'll get them at <time>."); `replaceReminders(plugin, plan: PlannedReminder[]): Promise<void>` (cancels pending ids 1–7, then schedules the plan with `extra: { url }` and `allowWhileIdle: true`; `plugin` is injectable for tests); `useAppReminders(): void` — native only; reschedules 1.5 s after the last change to on/off, items, entries, meals, household settings, or the app coming back to the front; registers `localNotificationActionPerformed` once and `navigate(extra.url)`.

- [ ] **Step 1: Tests** with a fake plugin recording calls: `replaceReminders` cancels `[1..7]` pending before scheduling; scheduled entries carry `extra.url`, `allowWhileIdle: true`, `schedule.at`; an empty plan cancels and schedules nothing; pending id 99 (the test) is left alone. Stand-in does nothing.
- [ ] **Step 2: Run** `npx vitest run tests/appRemindersNative.test.ts` — FAIL on assertions.
- [ ] **Step 3: Install and implement** as above, after Kita's `src/lib/phoneNotifications.ts`. Check that `cap sync` registers the plugin (the plugin list printed and `Package.swift`); this plugin is auto-registered by Capacitor, unlike WebAuth.
- [ ] **Step 4: Run** `npx vitest run && npm run typecheck && npm run build` — PASS.
- [ ] **Step 5: Commit** — "App reminders: schedule on the phone and open the right screen on tap".

### Task 3: The Reminders card, and proof on Burpee

**Files:**
- Modify: `src/screens/settings/PhoneNotifications.tsx` (the `isNativeApp()` branch: status line per `AppReminderState`, Turn on / Send a test / Turn off, denied text, errors via `errorText`)

- [ ] **Step 1: Implement** the card; `npm test && npm run typecheck` PASS.
- [ ] **Step 2: Install** on Burpee (`npm run ios:phone` with `KUSINA_DEVICE`, `KUSINA_TEAM`).
- [ ] **Step 3: Verify with Kim on Burpee:** Turn on asks iOS once; Send a test arrives in about 5 s; tapping it opens Kusina. Then set "Send at" to the next hour on a day with something to say and confirm it arrives and opens the right screen (or confirm the scheduled list via Safari Web Inspector: `LocalNotifications.getPending()`). Turn off → pending empty. Sign out → pending empty.
- [ ] **Step 4: Commit** — "App reminders: turn on, test and turn off in Reminders".
- [ ] **Step 5: Whole-branch review**, then the merge/push question to Kim (the renewer builds `main`, so the reminders stay in the app across renewals only once merged).
