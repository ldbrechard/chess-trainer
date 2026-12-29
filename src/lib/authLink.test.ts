import { describe, expect, it } from 'vitest'

import { readAuthLink } from './authLink'

describe('readAuthLink', () => {
  it('recognises a password reset link', () => {
    expect(readAuthLink('#access_token=a.b.c&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery')).toBe(
      'recovery',
    )
  })

  it('recognises an expired or already used link', () => {
    expect(
      readAuthLink(
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=',
      ),
    ).toBe('failed')
  })

  it('ignores sign-up confirmations and ordinary addresses', () => {
    expect(readAuthLink('#access_token=a.b.c&refresh_token=r&type=signup')).toBeNull()
    expect(readAuthLink('#type=recovery')).toBeNull()
    expect(readAuthLink('')).toBeNull()
  })
})
