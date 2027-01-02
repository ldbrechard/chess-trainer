import { describe, expect, it } from 'vitest'

import { readAuthLink, withoutAuthError } from './authLink'
import { isGoogleOn } from './googleSignIn'

describe('readAuthLink', () => {
  it('recognises a password reset link', () => {
    expect(
      readAuthLink('#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery', false),
    ).toEqual({ kind: 'recovery' })
  })

  it('recognises an expired or already used link', () => {
    expect(
      readAuthLink(
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=',
        false,
      ),
    ).toEqual({ kind: 'linkFailed' })
  })

  it('ignores successful sign-ins and ordinary addresses', () => {
    expect(readAuthLink('#access_token=a.b.c&refresh_token=r&type=signup', false)).toBeNull()
    expect(readAuthLink('#access_token=a.b.c&refresh_token=r&provider_token=p', true)).toBeNull()
    expect(readAuthLink('#type=recovery', false)).toBeNull()
    expect(readAuthLink('', true)).toBeNull()
  })

  it('tells a cancelled Google sign-in from a failed one', () => {
    expect(readAuthLink('#error=access_denied&error_description=', true)).toEqual({
      kind: 'googleFailed',
      detail: null,
    })
    expect(
      readAuthLink(
        '#error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code',
        true,
      ),
    ).toEqual({ kind: 'googleFailed', detail: 'Unable to exchange external code' })
    expect(readAuthLink('#error=access_denied&error_code=signup_disabled&error_description=No', true)).toEqual({
      kind: 'googleFailed',
      detail: 'No',
    })
  })
})

describe('withoutAuthError', () => {
  it('keeps the page and the other parameters', () => {
    expect(
      withoutAuthError('https://app.test/share/r/1?a=b&error=access_denied&error_code=x&error_description=y#error=z'),
    ).toBe('/share/r/1?a=b')
    expect(withoutAuthError('https://app.test/#error=z')).toBe('/')
  })
})

describe('isGoogleOn', () => {
  it('reads the settings of Supabase', () => {
    expect(isGoogleOn({ external: { email: true, google: true } })).toBe(true)
    expect(isGoogleOn({ external: { email: true, google: false } })).toBe(false)
    expect(isGoogleOn({})).toBe(false)
    expect(isGoogleOn(null)).toBe(false)
  })
})
