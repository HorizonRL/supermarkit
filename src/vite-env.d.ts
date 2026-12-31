/// <reference types="vite/client" />
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_USE_EMULATOR?: string
  readonly VITE_EMULATOR_HOST?: string
  /** Where the app is served from, e.g. https://<project>.firebaseapp.com; other hosts forward there. */
  readonly VITE_CANONICAL_ORIGIN?: string
  /** The assistant connector's address (connector/); the feature is hidden while unset. */
  readonly VITE_CONNECTOR_URL?: string
  /** "true" when the Google Home bridge (keep-bridge/) is running; its setting is hidden otherwise. */
  readonly VITE_KEEP_BRIDGE?: string
  /** Where the daily price index is published (defaults to the GitHub Pages copy). */
  readonly VITE_PRICES_URL?: string
}
