# SuperMarkIt

A grocery-shopping app for Android: shared lists, live shopping trips, and store-ordered aisles.
It's built with Kotlin, Jetpack Compose (Material 3) and Navigation 3. Firebase Auth (Google sign-in) and Cloud Firestore handle real-time sync.

## Features
- **Fast list building.** The quick-add bar understands `2 milk`, `1.5 kg tomatoes`, `500g cheese` and `חלב 2`. You can paste a whole list (one item per line or comma-separated) to add it in one go. Suggestions come from your own history (remembering the type, unit and picture you used before) and from a built-in bilingual catalog. Each item's type is detected automatically. Adding something that's already on the list increases its amount instead of creating a duplicate.
- **Items** have a type, name, amount (with a unit) and a picture. You can upload a photo (it's compressed and stored inline), paste an image URL, or pick from automatic web suggestions (Wikimedia Commons and Open Food Facts, no API key needed).
- **Sharing:** invite people by their Google account email. Members can edit the list. Only the owner can delete it; other members can leave it.
- **Shopping trips** (sessions) move through three states: prepare → shopping → finished. Items can be *not picked*, *picked* or *didn't find*. Everyone on the list sees the trip update live.
- **Stores** set the order of grocery types (aisle order), and a trip lists its items in that order.
- **Trip tools:** search by name, filter by type, and hide picked items.
- **Finish & log:** record the total price. A per-list history shows each trip and the total spent.
- **Bottom tabs: Lists · Trips · Stores · Spending.**
  - **Trips:** every past trip from all your lists, newest first, filterable by list.
  - **Stores:** your stores, with the number of trips and the amount spent at each.
  - **Spending → Payments:** every paid trip grouped by month, with month totals, this month and all time.
  - **Spending → Analysis:** pick 3 / 6 / 12 months or all time to see total spent, change against last month, paid trips, average per trip, average shopping time, a monthly bar chart (tap a bar for details), and breakdowns by store, list and shopper.
- **Settings:** theme (light / dark / system), language (English / עברית, full RTL), *hide picked items*, the trip *stopwatch*, and the Google Home *voice list*.
- **Duplicate list:** copy a list and its items into a new private list.
- **Shopping stopwatch:** runs while you're shopping, is shared live, and is logged in the history.
- **Google Home:** "Hey Google, add milk to my shopping list" adds the item to SuperMarkIt through Google Keep. It needs the bridge in [`keep-bridge/`](keep-bridge/README.md).

## Run locally (Firebase Emulator Suite, the default)
```bash
firebase emulators:start --only auth,firestore --project demo-supermarkit
```
```bash
./gradlew :app:installDebug
```
The Android emulator reaches the host at `10.0.2.2`. In emulator mode, "Sign in with Google" asks for any test name and email. The Firebase Auth emulator accepts those as Google accounts.

## Tests
```bash
./gradlew :app:testDebugUnitTest
```
```bash
./gradlew :app:connectedDebugAndroidTest
```
- JVM unit tests (63): parsing, catalog and type detection, suggestions, session logic, view models (including a two-user sharing and live-trip scenario), and image-search response parsing.
- Instrumented tests (9): Compose UI flows (swipe-to-delete guards and undo, sign in → create list → quick add → edit item and picture → trip → filter, search and hide → finish with price → history), stores and sharing with live updates from a second user, settings, and launching the real `MainActivity`. A Firestore integration test runs against the emulator with three users and covers the security rules, real-time propagation, history, leaving a list and deleting it. It needs the emulators running.

## Use a real Firebase project
1. Create a Firebase project and add an Android app with package name `com.supermarkit.app`. Register your debug and release SHA-1 fingerprints.
2. Enable **Authentication → Google**, and create a **Firestore** database.
3. Deploy the rules:
   ```bash
   firebase deploy --only firestore:rules --project <id>
   ```
4. Copy `firebase.properties.example` to `firebase.properties` and fill in `projectId`, `appId`, `apiKey`, and `webClientId` (the OAuth *Web client* ID). Set `useEmulator=false`.

## Layout
- `model/`: data types
- `domain/`: pure logic (quick-add parser, catalog, suggestions, session rules, spending analysis)
- `data/`: repository interfaces, the Firestore implementation, an in-memory implementation (used by tests), settings, and image search
- `ui/`: Compose screens: sign-in, main tabs, home, list editor and item sheet, session and history, trips, stores, spending, settings
- `firestore.rules`: access control. Only members of a list can read or write it, its items and its trips. Stores and history are private to each user.
