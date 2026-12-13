# Reminders in the iPhone app (short design, 2026-12-13)

**Intent:** Kusina's daily reminder (tonight's meal, use soon, running low, shopping day) on Kim's iPhone in the
native app, which replaced the home-screen web app and lost web push. Free Apple account, so no APNs.

**Goals:** Turn on / Send a test in Reminders; the existing switches and "Send at" hour drive it; one
notification a day at that hour, only when there's something to say; tapping opens the same screen the web
notification would.
**Non-goals:** server push, background refresh, Android, changes to the web app or `api/push.ts`.
**Anti-goals:** reminders with week-old news (so none beyond 7 days); duplicate reminders scheduled on top of
each other; a signed-out phone still getting the household's reminders.

**Constraints:** content = `buildDigest(...)` in `src/data/digest.ts`, the same code the server and the
Reminders preview use, computed per future day from the data the app holds (`useReadyHousehold`). The hour is
the phone's local time. The web app's Reminders screen is unchanged.

**Approaches:**
1. **On-phone scheduled notifications (picked by Kim).** `@capacitor/local-notifications`; works on the free
   account and offline; content is as of the app's last refresh.
2. iOS background refresh on top: fresher, but iOS decides when it runs and it isn't dependable. Not now.
3. APNs push from the server: freshest, needs the paid account. Out.

**Design (as approved):**
- Reminders screen, in the app only: "Notifications on this phone" card with **Turn on** (asks iOS once),
  **Send a test**, **Turn off**; if iOS permission is denied, say to allow it in Settings → Notifications →
  Kusina. On/off is per phone (local storage), like the web subscription.
- Whenever the app opens, comes back to the front, or household data or settings change (debounced), cancel
  Kusina's pending reminders and schedule the next 7 days: for each day, `buildDigest` with that day's local
  date and weekday at the chosen hour; days with no digest get nothing; today's is skipped if its hour has passed.
- A tap opens the digest's `url` (`/reminders`, `/list`, `/meals`) in the app.
- Signing out clears everything scheduled.
- Prior art: Kita's `src/lib/phoneNotifications.ts` (`~/finance-tracker`).

**Left to the builder:** notification ids, debounce length, test-notification wording, file layout.
