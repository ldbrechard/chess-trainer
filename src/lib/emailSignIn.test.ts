import { AuthApiError } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'

import { continueWithEmail } from './emailSignIn'

const REDIRECT = 'https://app.test/'
const refused = (code: string) => ({ data: { user: null, session: null }, error: new AuthApiError(code, 400, code) })
const accepted = (data: object) => ({ data, error: null })

function run(answers: { signIn: object; signUp?: object; resend?: object }) {
  const auth = {
    signInWithPassword: vi.fn(async () => answers.signIn),
    signUp: vi.fn(async () => answers.signUp),
    resend: vi.fn(async () => answers.resend),
  }
  const result = continueWithEmail(auth as unknown as Parameters<typeof continueWithEmail>[0], 'a@b.fr', 'secret1', REDIRECT)
  return { auth, result }
}

describe('continueWithEmail', () => {
  it('signs in to an existing account without trying to create one', async () => {
    const { auth, result } = run({ signIn: accepted({ session: {} }) })
    expect(await result).toBe('signedIn')
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('creates the account of an unknown address, which then has to be confirmed', async () => {
    const { auth, result } = run({
      signIn: refused('invalid_credentials'),
      signUp: accepted({ user: { identities: [{ provider: 'email' }] }, session: null }),
    })
    expect(await result).toBe('confirmEmail')
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'a@b.fr',
      password: 'secret1',
      options: { emailRedirectTo: REDIRECT },
    })
  })

  it('signs in right after the creation when no confirmation is asked', async () => {
    const { result } = run({
      signIn: refused('invalid_credentials'),
      signUp: accepted({ user: { identities: [{ provider: 'email' }] }, session: {} }),
    })
    expect(await result).toBe('signedIn')
  })

  it('reports a wrong password, with or without confirmation of the addresses', async () => {
    const signIn = refused('invalid_credentials')
    expect(await run({ signIn, signUp: accepted({ user: { identities: [] }, session: null }) }).result).toBe('wrongPassword')
    expect(await run({ signIn, signUp: refused('user_already_exists') }).result).toBe('wrongPassword')
  })

  it('sends the link again when the address was never confirmed', async () => {
    const { auth, result } = run({ signIn: refused('email_not_confirmed'), resend: accepted({}) })
    expect(await result).toBe('confirmEmail')
    expect(auth.resend).toHaveBeenCalledOnce()
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('does not create an account when the sign-in failed for another reason', async () => {
    const { auth, result } = run({ signIn: refused('over_request_rate_limit') })
    await expect(result).rejects.toMatchObject({ code: 'over_request_rate_limit' })
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('passes on why the account could not be created', async () => {
    const { result } = run({ signIn: refused('invalid_credentials'), signUp: refused('weak_password') })
    await expect(result).rejects.toMatchObject({ code: 'weak_password' })
  })
})
