/**
 * What the address says when the app is opened from an email sent by Supabase:
 * a password reset link, or a link that has expired or was already used.
 */
export function readAuthLink(hash: string): 'recovery' | 'failed' | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  if (params.has('error_code') || params.has('error_description')) return 'failed'
  if (params.has('access_token') && params.get('type') === 'recovery') return 'recovery'
  return null
}
