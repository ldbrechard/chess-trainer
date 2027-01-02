import { isAuthError, type SupabaseClient } from '@supabase/supabase-js'

type Auth = Pick<SupabaseClient['auth'], 'signInWithPassword' | 'signUp' | 'resend'>

/** `confirmEmail`: the account exists once the link sent to the address has been opened. */
export type EmailSignInResult = 'signedIn' | 'confirmEmail' | 'wrongPassword'

/**
 * One form for everyone: signs in, or creates the account when the address has none.
 * Supabase answers the same thing to an unknown address and to a wrong password: only `signUp` tells them apart.
 */
export async function continueWithEmail(
  auth: Auth,
  email: string,
  password: string,
  emailRedirectTo: string,
): Promise<EmailSignInResult> {
  const { error: signInError } = await auth.signInWithPassword({ email, password })
  if (!signInError) return 'signedIn'

  const code = isAuthError(signInError) ? signInError.code : undefined
  if (code === 'email_not_confirmed') {
    const { error } = await auth.resend({ type: 'signup', email, options: { emailRedirectTo } })
    if (error) throw error
    return 'confirmEmail'
  }
  if (code !== 'invalid_credentials') throw signInError

  const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo } })
  if (error) {
    // Answer for an existing account when Supabase does not ask to confirm the address.
    if (isAuthError(error) && error.code === 'user_already_exists') return 'wrongPassword'
    throw error
  }
  if (data.session) return 'signedIn'
  // Answer for an existing account when it does: a made-up user, without identities.
  return data.user?.identities?.length ? 'confirmEmail' : 'wrongPassword'
}
