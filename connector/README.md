# SuperMarkIt connector for AI assistants

A small remote MCP server (Cloudflare Worker) that lets an assistant read a person's grocery lists, add groceries, change amounts and mark what isn't needed.

- **Acts as the signed-in person.** There is no service account: every call uses that person's Firebase token, so `firestore.rules` apply as in the app.
- **Same behavior as the app.** Merging, item types and storage come from `src/domain/`.
- **Not possible, on purpose:** deleting anything, creating lists, inviting people.
- **Two ways to connect,** both listed in the app under Settings → AI assistants. Each is recorded in `connections/{uid}/apps`, and *Disconnect* there ends access at once.
  - **Claude (including Claude Duet):** OAuth with PKCE. Claude opens the app's `/connect` page and the person presses Allow.
  - **Any other MCP client, such as Meta's Muse:** a personal key, sent as `Authorization: Bearer smk_…`. It has no expiry; it stops working when disconnected.
- When no list is named, the *voice list* from Settings is used, or else the shared list used most recently.

`src/oauth.ts` sign-in and keys, `src/firebase.ts` data access, `src/tools.ts` what an assistant can do.

## Put it online

In this folder, after `npm install`:

1. `npx wrangler login` (free Cloudflare account), then `npx wrangler deploy`, and note the address it prints.
2. `npx wrangler secret put FIREBASE_API_KEY` with an API key made for the connector: Google Cloud console → APIs & Services → Credentials → Create API key, restricted to the *Token Service API* only, with no website restriction. The site's own key won't work, because it only accepts calls from the site.
3. `npx wrangler secret put TOKEN_SECRET` with a long random value (32+ characters). Changing it later disconnects everyone.
4. In the project root, set `VITE_CONNECTOR_URL` to that address in `.env.production.local`, then deploy the rules and the site:
   `firebase deploy --only firestore:rules --project <id>` and `npm run deploy:firebase`

## Test

`npm test` runs the connector against the Firebase emulator with the real rules and a real MCP client (needs Java 21+).
