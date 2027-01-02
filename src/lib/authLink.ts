/** What the address says when the app is opened by Supabase, from an email or back from Google. */
export type AuthLink =
  /** Password reset link. */
  | { kind: 'recovery' }
  /** Email link that has expired or was already used. */
  | { kind: 'linkFailed' }
  /** `detail`: why it failed, or null when the user gave up on Google's page. */
  | { kind: 'googleFailed'; detail: string | null }

/** `fromGoogle`: this tab was sent to Google's page. */
export function readAuthLink(hash: string, fromGoogle: boolean): AuthLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (params.has('error') || params.has('error_code') || params.has('error_description')) {
    if (!fromGoogle) return { kind: 'linkFailed' }
    // Supabase adds a code to its own errors, not to the ones that come from Google.
    const error = params.get('error')
    if (error === 'access_denied' && !params.has('error_code')) return { kind: 'googleFailed', detail: null }
    return {
      kind: 'googleFailed',
      detail: params.get('error_description') || params.get('error_code') || error || '',
    }
  }
  if (params.has('access_token') && params.get('type') === 'recovery') return { kind: 'recovery' }
  return null
}

/** The address without what a failed link left in it. Supabase writes the error in the query too. */
export function withoutAuthError(href: string): string {
  const url = new URL(href)
  for (const key of ['error', 'error_code', 'error_description', 'sb']) url.searchParams.delete(key)
  return url.pathname + url.search
}
