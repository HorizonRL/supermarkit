import {
  getRedirectResult, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut as fbSignOut, type User,
} from 'firebase/auth'
import type { AppUser } from '../model'
import { auth } from './firebase'

export function toAppUser(u: User): AppUser {
  const email = u.email ?? u.providerData.find(p => p.email)?.email ?? ''
  const name = u.displayName?.trim() || u.providerData.find(p => p.displayName?.trim())?.displayName || email.split('@')[0]
  return { uid: u.uid, email, displayName: name, photoUrl: u.photoURL }
}

export function watchUser(cb: (u: AppUser | null) => void) {
  return onAuthStateChanged(auth, u => cb(u ? toAppUser(u) : null))
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  // Served from the sign-in domain itself, a full-page redirect is first-party and works everywhere
  // (iPhone Safari and in-app browsers partition storage across sites and break the cross-site flow).
  if (location.hostname === auth.config.authDomain) {
    await signInWithRedirect(auth, provider)
    return
  }
  try {
    await signInWithPopup(auth, provider)
  } catch (e) {
    // Popups are often blocked in installed (home screen) apps; fall back to a full-page redirect.
    const code = (e as { code?: string }).code
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider)
    } else throw e
  }
}

export const signOut = () => fbSignOut(auth)

/** Finishes a redirect sign-in started by [signInWithGoogle]; rejects with its error, if any. */
export const finishRedirectSignIn = () => getRedirectResult(auth)
