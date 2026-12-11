# Prompt for Claude Code — Grocery + Pantry app redesign

> Put the `design-reference/` folder in the root of your repo first, then paste everything below the line into Claude Code.

---

I'm rebuilding my Grocery + Pantry web app with a new Material 3 (Google-style) design. The design mockups are in `design-reference/` — 11 HTML files, one per screen, sized for a 390 × 844 phone. Treat them as the visual spec: match layout, spacing, colors, type and copy as closely as practical. They're static mockups (no real logic), so you build the real behavior.

**Start by inspecting this repo** (framework, styling, data storage, deployment) and give me a short plan before writing code. Reuse what's already here and don't lose any existing data — migrate it if the data model changes. Work in the phases below and stop after each phase so I can test.

## Who it's for
Two people sharing groceries in Cebu, Philippines. Currency is ₱ (PHP). We shop mostly at The Marketplace and S&R, weekly plus a bigger run every 2 weeks, and meal prep on weekends. Mobile-first (iPhone, Safari / home-screen app); it should also work on desktop.

## Design system (from the mockups)
- Font: Roboto (Google Fonts).
- Colors: primary `#4F5B92`, primary container `#DDE1FF`, on-primary-container `#0A154B`, surface `#FBF8FF`, surface container `#EFECF4`, surface container low `#F5F2FA`, on-surface `#1B1B21`, on-surface-variant `#45464F`, outline `#767680`, outline variant `#C6C5D0`, error container `#FFDAD6` / `#410002`, warning container `#FFDDB3` / `#2A1800`.
- Components: pill search bar, segmented buttons, filter chips, list rows with leading letter avatars, extended FAB, snackbar with Undo, bottom sheet, switches, outlined text fields, 5-tab navigation bar.
- Accessibility: real buttons/links/inputs with labels, touch targets ≥ 44 px, 4.5:1 text contrast.

## Navigation
Bottom bar with 5 tabs: **Home, List, Pantry, Meals, Budget**. Scan and Reminders open from buttons on those screens.

## Screens and behavior
0. **Home** (`00-home.html`) — overview: tonight's meal and what's missing, this week's trip progress, counts of expiring-soon and running-low items, month budget status, quick actions (Scan receipt, Add item, Household, Reminders). Bell icon shows the number of active reminders.
1. **Shopping list** (`01`) — two lists: **Weekly** and **Every 2 weeks**. Items grouped by category with subtotals. Tap to check off; checking shows a snackbar with **Undo**. Summary card: in-cart total vs estimate with progress bar. Search covers list and pantry.
2. **Add item** (`02`) — bottom sheet. On typing, **check for duplicates** (fuzzy match against both lists): offer **Merge** (adds quantity) or **Add separately**. Category chips: Protein, Veg, Fruit, Staples, Household (categories should be editable). Switches: **Repeat every week/2 weeks** (recurring items re-added after a trip is completed) and **Remind me when it runs low**.
3. **Scan** (`03`) — camera with three modes: Receipt, Barcode, Price tag. Needs HTTPS and graceful handling of denied camera permission.
   - **Barcode:** use a library that works on iPhone Safari (e.g. ZXing / html5-qrcode — not the native BarcodeDetector). Look up names via Open Food Facts; if unknown, let me name it once and remember the barcode.
   - **Receipt / Price tag:** send the photo to the Claude API (vision) from a **server-side function** (e.g. Vercel serverless) so the API key is never in the browser. Ask for structured JSON: store, date, total, and line items (raw text, cleaned name, quantity, unit price, weight for by-kg items like `1.172 x P190.00`, line total).
4. **Receipt review** (`04`) — show parsed lines; auto-match each to a list item (check it off), a pantry item (add stock), or tag it (Snack, Processed meat, Household…). Flag price changes vs my estimates. Every line editable before **Save**. Saving updates list, pantry, price history and spending.
5. **Pantry** (`05`) — tabs by location: **Fridge, Freezer, Cupboard, Counter, Household** (locations should be editable/addable). Rows show quantity, a **Low** badge, and a one-tap add-to-list button. "Use soon" card at top linking to Reminders.
6. **Meals** (`06`) — week strip (Mon–Sun), tonight's meal card with ingredients marked "in pantry" or "on list", rest of the week list. Meals can be swapped.
7. **Budget** (`07`) — **one combined monthly budget (₱10,000) covering food AND household**, broken down by category (Protein, Vegetables, Fruit, Staples, Household) with progress bars and % of budget. Week/Month toggle. A card flagging snack + processed-meat spending from receipts with a "Set a snack limit" action. "Price changes from your receipts" list.
8. **Reminders** (`08`) — Expiring soon (sorted by date, today in red), Running low (food + household together) with Add / **Add all to list**, and notification settings: expiry alerts (X days before + on the day), low-stock alerts, daily summary (9:00 AM), shopping-day nudge.
9. **Item details** (`09`) — stock stepper, location, category, **best-before date**, **remind me N days before**, **alert when below** (minimum quantity), "add to list automatically when low", last price, and "Used it up".
10. **Household** (`10`) — the Household pantry tab: Cleaning and Bathroom sections, same low-stock behavior as food, and household spending shown as part of the combined budget.

## Notifications
Make the app installable as a PWA (manifest + service worker). Use Web Push for expiry / low-stock / daily-summary notifications (on iPhone this only works when the app is added to the Home Screen, iOS 16.4+). Fall back to in-app reminders if push isn't enabled.

## Starter data (seed if the lists are empty)
**Weekly (~₱2,095):** Chicken breast fillet 1 kg ₱320 · Chicken thighs or leg quarters 1 kg ₱240 · Fish or lean ground pork (alternate weeks) ₱180 · Eggs 2½ dozen ₱325 · Tofu 2 blocks ₱60 · Cabbage 1 head ₱80 · Broccoli 500 g ₱100 · Pechay or bok choy 2 bundles ₱60 · Kangkong 2 bundles ₱40 · Tomatoes 500 g ₱80 · Carrots 500 g ₱130 · Sitaw or Baguio beans 250 g ₱50 · Bell pepper 2 pcs ₱60 · Cucumber 2 pcs ₱40 · Calamansi 250 g ₱40 · Bananas (lakatan) 1 kg ₱190 · Seasonal fruit ~1 kg ₱100.

**Every 2 weeks (~₱1,130):** Onions 1 kg ₱160 · Garlic 250 g ₱60 · Potatoes or kamote 1 kg ₱100 · Ginger 100 g ₱20 · Jasmine rice (₱440 bag, monthly) ₱220 · Plain Greek yogurt 500 g ₱180 · Canned tuna in water 3 cans ₱120 · Popcorn kernels 250 g ₱50 · Frozen veggie dumplings 1 pack ₱220.

**Household (~₱600/month):** dishwashing liquid, laundry detergent, trash bags, sponges, toilet paper, bath soap, shampoo, toothpaste.

## Build phases (stop after each)
1. Plan, design tokens, app shell, 5-tab navigation, data model + migration, seed data.
2. Shopping list + Add item (duplicate merge, recurring items, undo).
3. Pantry (locations incl. Household), Item details (expiry, minimums), Reminders screen.
4. Scanning: barcode first, then receipt + price tag via the server function, then Receipt review.
5. Meals, Budget (combined budget + categories + price history), Home overview.
6. PWA install + Web Push notifications.

Later (not now): an "Import from Keep" paste box — I add items by voice with Google Home, which saves to Google Keep.
