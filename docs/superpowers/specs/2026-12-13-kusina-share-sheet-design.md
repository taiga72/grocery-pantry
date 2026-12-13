# Kusina in the iPhone share sheet — design

Approved by Kim on 2026-12-13, after a throwaway test on Burpee (branch `spike/share-sheet`) showed it works on the free Apple account.

## Why

Recipes turn up in other apps: recipe websites in Safari, and screenshots of Instagram and TikTok captions in Photos. Today, getting one into Kusina means copying a link or picking the photos again inside Add a recipe. With this change you share it to Kusina, Kusina opens on Your dishes, and Add a recipe reads it.

## Goals

- "Kusina" appears in the iPhone share sheet for **one web link** or **one or more photos**.
- **A link, or 1–4 photos:** Kusina opens on Your dishes, Add a recipe opens with them, and reading starts straight away.
- **5 or more photos:** Kusina still appears. The sheet opens with the first 4 and the note "Kusina reads up to 4 photos at a time, so it took the first 4." It waits for you to tap Read.
- **It works whatever state Kusina is in:** closed, open on another screen, or already open on Your dishes (a new share opens the sheet again).
- **Signed out:** the share waits and opens once you're signed in.
- **Old shares are dropped.** A share older than 24 hours is thrown away instead of opening later.
- **If iOS won't let the share sheet open Kusina,** the share sheet says "Saved. Open Kusina to add it." Kusina picks the share up when it's next opened.
- **The 7-day re-signing renews both parts.** The reinstall job checks, and sets aside, the share-sheet part's profile as well as the app's.

## Non-goals

- Shared text, such as a message, a note or a copied caption. Kim's choice: links and photos only.
- Reading the recipe inside the share sheet itself. That would need the sign-in stored in the share sheet, which costs more than it gives.
- Any change to the web app, or for anyone using Kusina in a browser.
- More than 4 photos per read. This is the existing limit, likely set by the host's 4.5 MB upload cap.

## Anti-goals

- **A share that vanishes without a word.** Kusina hidden for too many photos, a share dropped while signed out, or the share sheet closing with nothing happening.
- **The share sheet quietly stopping after 7 days** because only the app's signing was renewed.
- **The Apple team ID in the public repo.** Ticking the App Group in Xcode writes it into the project file.

## Constraints

- Free Apple ID, 7-day signing. Burpee holds 3 self-signed apps. The share-sheet part travels inside Kusina and doesn't count as a 4th; the test confirmed this.
- **App Group `group.com.kimsantiago.kusina`** is the shared folder between the share sheet and Kusina. It had to be ticked once, by hand, in Xcode's Signing & Capabilities for both targets; the build tools can't do it. This is already done on Kim's Mac. `docs/NATIVE_APP.md` records the step, and that the `DEVELOPMENT_TEAM` lines Xcode adds must be removed before committing.
- **Bundle ids:** `com.kimsantiago.kusina` for the app, `com.kimsantiago.kusina.share` for the share sheet.
- iOS 15 minimum, the same as the app.
- Don't touch Kita's or Tally's projects, profiles or reinstall jobs.
- Existing Instagram, TikTok and Facebook links keep the server's message "Instagram, TikTok and Facebook don't let apps read their posts. Screenshot the caption and add the screenshots instead."

## Approaches

1. **The share sheet saves to a shared folder and opens Kusina, which picks it up (chosen).**
   - This is what the test proved works.
   - It handles links and photos the same way.
   - It keeps the sign-in and server calls in the app, where they already are.
2. **No shared folder: the link rides in the "open Kusina" request, and photos go through the clipboard.**
   - iOS asks "Allow Paste" on every photo share.
   - It breaks for several photos.
   - Rejected.
3. **The share sheet reads the recipe itself.**
   - It would need the sign-in and the server calls inside the share sheet.
   - It's a second copy of the review screen.
   - Rejected as a non-goal.

## Decided how

- **Hand-off format:** the share sheet writes `share-inbox/share.json` in the App Group, with fields `{url | null, images, total, at}`. It saves the first 4 photos as `image-N.jpg` and keeps the total count it was given. A new share replaces the old one.
- **Pickup:** Kusina's plugin reads and empties the inbox. It runs when the signed-in app opens and each time Kusina comes back to the front. It goes to Your dishes with the share, and a share Your dishes is already showing still opens the sheet.
- **The keepable parts of the test:** the native pieces carry over, rebuilt with tests where there's logic to test. The project-file wiring is configuration. The test's photo preparation is reused: a shared JPEG goes through `prepareFile` like a picked photo.

## Left to the builder

- Exact names and file layout.
- How Your dishes notices a new share while it's open. A changing key in the navigation state is one way.
- The wording of the "Saved. Open Kusina to add it." screen, apart from that sentence.
- Which logic gets automated tests. At minimum:
  - the pickup decision (stale share, link, 1–4 photos, 5 or more)
  - the reinstall job matching both profiles
  - a structural check that the share sheet is in the project, both parts ask for the App Group, and the plugin is registered.

## Phone checks (Burpee)

Share a link, 2 photos and 6 photos:
- when Kusina is closed (swiped away)
- when it's open on another screen
- when it's open on Your dishes
- when you're signed out, then after signing in

Then a forced renewal (`FORCE=1`) leaves both profiles fresh and the share sheet still working.
