// Starts the Firebase emulator with the project's real rules, then runs e2e.mjs against it. Needs Java 21+.
import { copyFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
copyFileSync('../firestore.rules', 'test/firestore.rules')
const r = spawnSync('npx -y firebase-tools@15 emulators:exec --only auth,firestore --project demo-supermarkit --config test/firebase.json "node test/e2e.mjs"', { shell: true, stdio: 'inherit' })
rmSync('test/firestore.rules', { force: true })
process.exit(r.status ?? 1)
