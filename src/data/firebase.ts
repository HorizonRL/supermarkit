import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
} from 'firebase/firestore'

const env = import.meta.env
const configured = !!(env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_APP_ID)

/** True when talking to the local Firebase Emulator Suite (no real project configured, or forced). */
export const isEmulatorMode = env.VITE_USE_EMULATOR === 'true' || !configured

const app = initializeApp(
  isEmulatorMode
    ? { projectId: 'demo-supermarkit', apiKey: 'demo-key', authDomain: 'localhost', appId: 'demo' }
    : {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      },
)

export const auth = getAuth(app)
// Offline-first: reads come from the local cache and writes queue until the network is back.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (isEmulatorMode) {
  const host = env.VITE_EMULATOR_HOST || location.hostname
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true })
  connectFirestoreEmulator(db, host, 8080)
}
