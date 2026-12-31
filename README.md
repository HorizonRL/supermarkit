<div align="center">

<img src="public/icon-192.png" width="88" alt="">

# SuperMarkIt

**Shared grocery lists, live shopping trips and store-ordered aisles.**

![status: ready](https://img.shields.io/badge/status-ready-2ea44f) [![Build](https://github.com/HorizonRL/supermarkit/actions/workflows/deploy.yml/badge.svg)](https://github.com/HorizonRL/supermarkit/actions/workflows/deploy.yml) ![React: TypeScript](https://img.shields.io/badge/React-TypeScript-3178c6) ![languages: English | עברית](https://img.shields.io/badge/languages-English%20|%20עברית-6e7781)

[**Open the app**](https://supermarkit-b698b.firebaseapp.com)

<img src="docs/media/demo.gif" width="800" alt="Typing groceries into a list, then ticking them off on a shopping trip">

</div>

An installable web app (React, TypeScript) that works offline, with Google sign-in and live sync through Firebase.

The original Android app (Kotlin, Jetpack Compose) is kept in git history at the `android-v1.1.3` tag. Both use the same Firestore data.

## Screenshots

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/media/list.png" alt="Type it, and it is sorted by aisle"><br><sub>Type it, and it is sorted by aisle</sub></td>
    <td align="center" width="33%"><img src="docs/media/trip.png" alt="Tick items off as you shop"><br><sub>Tick items off as you shop</sub></td>
    <td align="center" width="33%"><img src="docs/media/finish.png" alt="Finish and log the price"><br><sub>Finish and log the price</sub></td>
  </tr>
</table>

## Features
- **Fast list building.** The quick-add bar understands `2 milk`, `1.5 kg tomatoes`, `500g cheese` and `חלב 2`. **Write or paste a message** on the home screen turns a request the way people text it ("היי תקנה בבקשה חלב ולחם, שני קילו עגבניות", or several copied WhatsApp messages) into items: review, one tap, done. It goes to your shared list unless you pick another. On Android, the installed app also accepts text from the Share menu. Suggestions come from your own history and from a built-in bilingual catalog, and each item's type is detected automatically. Adding something that's already on the list increases its amount instead of creating a duplicate.
- **"No need" items.** Swipe an item right-to-left to mark it "no need": it stays on the list, grayed out, and is left out of shopping trips. Swipe left-to-right, or tap **Need** in the "Not needed this time" section, to need it again. A household can keep one long list and switch items on and off as they run out. Delete an item from its editor (with Undo).
- **Items** have a type, name, amount (with a unit) and a picture: upload a photo (compressed and stored inline), paste an image URL, or pick a web suggestion (Wikimedia Commons and Open Food Facts, no API key needed).
- **Sharing:** invite people by their Google account email. Members can edit the list. Only the owner can delete it; other members can leave it.
- **Open and do.** The app opens on the trip you're in the middle of, or on the list you last used (all lists are one step back). *Start shopping* begins right away in the store you last used; tap the store's name to change it. Android's Back button steps through the screens, closes open sheets and menus, and asks for a second press before it leaves the app.
- **Made for the desk too.** From 1000px wide the app has a sidebar with all lists, the whole list in columns, and a side panel with what's not needed or the item being edited. Everything works from the keyboard: `/` jumps to the add box, arrows pick a suggestion, and a copied message can be pasted anywhere on the list.
- **Shopping trips** go shopping → finished, and everyone on the list sees them update live. The screen stays on while shopping.
  - Tap an item to mark it *picked*. Swipe it right for *didn't find*, left for *no need*; both are also in its menu. The progress counts both as done ("7 of 10 done").
  - Nothing is ever blocked: a trip can be paused (*Back to prepare*), and tapping an item resumes it.
  - **Took less:** record that you took 4 of 5. The missing 1 stays on the list.
  - **No need** while shopping: drop an item from this trip (and mark it "no need" on its list). It waits under *Not needed this time*, together with the rest of what the list doesn't need, one tap from coming back.
  - Picked items move down to a folded *In the cart* section (with Undo), so what's next is always near the top.
  - One button folds or opens all sections.
  - Search by name and filter by type; on a phone the search takes over the screen so the keyboard doesn't cover the results. Remembered something? Type it in the same box to add it to the trip and its list. A store sets the aisle order.
- **Shop several lists in one trip.** Pick any lists that aren't already being shopped. Their items are merged into one aisle order, each row shows which list it's from, and each list keeps its own history. The total price is recorded once, so spending isn't double-counted.
- **Finish & log:** record the total price and choose what happens to what you bought: keep it on the list as "not needed" (the default, for a household list), remove it, or leave the list as is. No receipt at hand? Finish without a price and add it later. Per-list history, plus **Trips · Stores · Spending** tabs: trips by month (tap one for details or to set its price), stores, and spending by period, store, list and shopper.
- **Price comparison:** see what a list costs at Shufersal, Rami Levy, Yochananof, Osher Ad, Carrefour / Yeinot Bitan and Tiv Taam, cheapest first. Prices come from the files every chain must publish under Israel's Price Transparency Law: a daily job (`scripts/prices/build_index.py`) samples 15 branches per chain and takes each product's median price. Items are matched to products automatically (loose produce per kg at each chain; staples like milk get sensible defaults), and you can pin the exact product for any item. Promotions aren't included.
- **Settings:** theme (light / dark / system), language (English / עברית, full RTL), stopwatch, shopping speed (items per minute), sharing purchases with Diners, and the Google Home *voice list*.
- **Purchase receipts (for Diners):** when a trip finishes, one read-only receipt per list is saved in `receipts/{listId}_{sessionId}`. It holds what was actually picked (with the amount taken), the store and the shopper, and only that list's members can read it. Diners (a separate meal-planning app) uses receipts to offer the purchase to its kitchen inventory. SuperMarkit doesn't depend on Diners. It's off until someone turns it on: the app offers it once, after the first finished trip, and it's in Settings → *Share purchases with Diners*.
- **AI assistants:** connect Claude (including Claude Duet), or another assistant that supports MCP such as Meta's Muse, in Settings, then ask it to add groceries or tell you what's needed. It needs the connector in [`connector/`](connector/README.md); the option is hidden until its address is set.
- **Google Home:** "Hey Google, add milk to my shopping list" adds the item through Google Keep. It needs the bridge in [`keep-bridge/`](keep-bridge/README.md); its setting is hidden until the app is built with `VITE_KEEP_BRIDGE=true`.

## Run locally (Firebase Emulator Suite)
With no Firebase config set, the app talks to the local emulators, and "Sign in with Google" offers test accounts.
```bash
npm install
npm run emulators      # auth + firestore, in one terminal
npm run dev            # http://localhost:5173, in another
```

## Tests
```bash
npm test               # domain logic: parsing, catalog, suggestions, trips, spending
npm run test:emulator  # security rules + Firestore repository, against the emulator (needs Java)
```

The connector has its own tests: `npm install && npm test` in `connector/`.

## Use a real Firebase project
1. Create a Firebase project and add a **Web app**.
2. Enable **Authentication → Google**, and add your site's domain (e.g. `<user>.github.io`) under **Authentication → Settings → Authorized domains**.
3. Create a **Firestore** database and deploy the rules:
   ```bash
   firebase deploy --only firestore:rules --project <id>
   ```
4. Copy `.env.example` to `.env.local` and fill in the web app's config.
5. In Google Cloud console, restrict the browser API key to your site's domain.

The web config is not a secret — Firebase web apps ship it to every browser. Access control is enforced by `firestore.rules`.

## Deploy
The app is served from **Firebase Hosting**, on the same domain as Firebase sign-in (`<project>.firebaseapp.com`). Google sign-in finishes on that domain, and browsers that partition storage across sites (iPhone Safari, in-app browsers) break sign-in when the app runs anywhere else.
```bash
npm run deploy:firebase   # needs .env.production.local (see .env.example) and `firebase login`
```
Set `VITE_CANONICAL_ORIGIN` to the Hosting URL: copies served elsewhere (the `web.app` domain, GitHub Pages) forward there.

`.github/workflows/deploy.yml` runs the tests on every push and publishes a forwarding copy to GitHub Pages, so the old `horizonrl.github.io/supermarkit` link keeps working.

## Layout
- `src/model.ts`: data types
- `src/domain/`: pure logic (quick-add parser, catalog, suggestions, trip rules, spending analysis)
- `src/data/`: Firebase setup, the Firestore repository, React hooks, settings, picture search, voice inbox
- `src/ui/`: components and screens
- `firestore.rules`: access control. Only verified members of a list can read or write it, its items and its trips; ownership can't be changed. Stores and history are private to each user.
- `connector/`: the MCP server for AI assistants (Cloudflare Worker); it reuses `src/domain/`
- `keep-bridge/`: the Google Keep → SuperMarkIt bridge (Python)
