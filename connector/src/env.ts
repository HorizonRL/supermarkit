export interface Env {
  SITE_URL: string
  FIREBASE_PROJECT_ID: string
  FIREBASE_API_KEY: string
  TOKEN_SECRET: string
  /** Only for tests against the Firebase emulator. */
  FIRESTORE_URL?: string
  SECURETOKEN_URL?: string
}

/** Who a request acts as. Firestore's own rules decide what that person may touch. */
export interface Session { idToken: string; uid: string; grantId: string; email: string; name: string }
