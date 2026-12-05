// Builds the app for Firebase Hosting (served at the site root) and deploys it.
// Needs the Firebase web config in .env.production.local (see .env.example) and `firebase login`.
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync('.env.production.local', 'utf8').split(/\r?\n/).filter(l => /^\w+=/.test(l)).map(l => l.split(/=(.*)/s).slice(0, 2)),
)
const project = env.VITE_FIREBASE_PROJECT_ID
if (!project) throw new Error('VITE_FIREBASE_PROJECT_ID missing in .env.production.local')
const run = cmd => execSync(cmd, { stdio: 'inherit', env: { ...process.env, BASE_PATH: '/' } })
run('npm run build')
run(`firebase deploy --only hosting --project ${project}`)
