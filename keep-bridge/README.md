# Keep bridge: "Hey Google, add milk to my shopping list" → SuperMarkIt

Google Home speakers can only add shopping-list items to **Google Keep**. Google turned off third-party list apps in June 2023.
This small Python program connects the two. It checks your Keep shopping list every minute and moves new items into the SuperMarkIt list you picked in the app.

```
"Hey Google, add 2 milk to my shopping list"
   → Google Keep "Shopping list"
   → keep-bridge (this folder, running on your PC or a Raspberry Pi)
   → Firestore lists/{id}/inbox
   → SuperMarkIt app (any member's phone with the app open) → item "Milk × 2" in Dairy
```

- Items are parsed by the app, the same way as the quick-add bar. Amounts, units, Hebrew and English, and the type are all detected, and anything already on the list has its amount increased instead of being added twice.
- Each item is imported once. It's removed from Keep after import (set `"after_import": "check"` to tick it off instead).
- If nobody has the app open, items wait in the inbox and appear the moment someone opens it.

> ⚠️ This uses the **unofficial** [gkeepapi](https://github.com/kiwiz/gkeepapi) library. Personal Google accounts have no official Keep API. It works, but Google may change Keep and break it, and it relies on a "master token" for your Google account. Keep that token private.

## Setup (one time, about 10 minutes)

1. **Deploy the Firestore rules.** They add `voiceSettings` and `inbox`. From the project root:
   ```bash
   firebase deploy --only firestore:rules --project supermarkit-b698b
   ```
2. **Pick the list in the app:** build it with `VITE_KEEP_BRIDGE=true` (see `.env.example`), then Settings → Google Home → Voice list.
3. **Create a service-account key:** Firebase console → Project settings → Service accounts → *Generate new private key*. Save it as `keep-bridge/service-account.json`. It's gitignored, so it won't be committed. Don't share it.
4. **Install:**
   ```bash
   cd keep-bridge
   python -m venv .venv
   .venv/Scripts/pip install -r requirements.txt     # macOS/Linux: .venv/bin/pip
   ```
5. **Get the Keep master token.** You do this yourself, because it signs in to your Google account:
   ```bash
   .venv/Scripts/python get_token.py
   ```
   Follow the on-screen steps: open `https://accounts.google.com/EmbeddedSetup`, sign in, copy the `oauth_token` cookie, and paste it. The token is saved to `config.json` (gitignored).
6. **Say it once:** "Hey Google, add milk to my shopping list". This makes sure the Keep list exists. If your Assistant is in Hebrew, the list is called "רשימת קניות", which is already in `keep_list_titles`.
7. **Run:**
   ```bash
   .venv/Scripts/python bridge.py --once   # try a single pass
   .venv/Scripts/python bridge.py          # keep running (checks every 60 s)
   ```

### Keep it running
- **Windows:** in Task Scheduler, create a task *At log on* that runs `E:\...\keep-bridge\.venv\Scripts\pythonw.exe bridge.py`, with "Start in" set to the `keep-bridge` folder.
- **Raspberry Pi / Linux:** use a systemd service or `@reboot` cron entry that runs `.venv/bin/python bridge.py`.

## Config (`config.json`)
| key | meaning |
|---|---|
| `keep_email` | the Google account your speaker uses |
| `master_token` | written by `get_token.py` |
| `app_user_email` | the SuperMarkIt account whose voice list to use (usually the same) |
| `service_account` | path to the Firebase key |
| `keep_list_titles` | Keep list names to read |
| `after_import` | `delete` (default) or `check` |
| `poll_seconds` | how often to check (minimum 15) |

## Tests
```bash
firebase emulators:start --only auth,firestore --project demo-supermarkit
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 .venv/Scripts/python -m unittest test_bridge -v
```
They use a fake Keep and the Firestore emulator. They cover: no list chosen (Keep is left alone), moving items, no duplicates after a failed Keep update, and skipping a list you're not a member of or one that was deleted.
