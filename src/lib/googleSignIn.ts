import { getSupabaseClient } from './supabaseClient'

const PENDING_KEY = 'auth_google_pending'

/** Public settings of Supabase Auth: `external` says which sign-in methods are on. */
export function isGoogleOn(settings: unknown): boolean {
  return (settings as { external?: Record<string, unknown> } | null)?.external?.google === true
}

let cached: boolean | null = null

/** What the last answer was, false before the first one. */
export function knownGoogleOn(): boolean {
  return cached ?? false
}

/** Asked to Supabase, so that the button shows up as soon as Google is switched on there. */
export async function fetchGoogleOn(): Promise<boolean> {
  if (cached != null) return cached
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  cached = isGoogleOn(await res.json())
  return cached
}

/** Leaves the app for Google's page, which comes back to the page shown now. */
export async function signInWithGoogle(): Promise<void> {
  try {
    sessionStorage.setItem(PENDING_KEY, '1')
  } catch {
    // Only used to explain a failure.
  }
  const { error } = await getSupabaseClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname,
      // Without this, Google signs in with the last account without asking.
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) throw error
}

/** This tab was sent to Google's page. */
export function isGooglePending(): boolean {
  try {
    return sessionStorage.getItem(PENDING_KEY) != null
  } catch {
    return false
  }
}

export function clearGooglePending(): void {
  try {
    sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // Nothing was stored.
  }
}
