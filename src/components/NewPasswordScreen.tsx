import { useState } from 'react'
import { isAuthError } from '@supabase/supabase-js'
import { getSupabaseClient } from '../lib/supabaseClient'
import { useI18n } from '../i18n'

type Props = {
  /** Account the reset link was sent to. */
  email: string
  onDone: () => void
}

/** Shown when the app is opened from a password reset link: the link has already signed the user in. */
export function NewPasswordScreen({ email, onDone }: Props) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  const errorMessage = (err: unknown): string => {
    const code = isAuthError(err) ? err.code : undefined
    if (code === 'same_password')
      return t({
        en: 'This is already the password of this account: it can be kept as is.',
        fr: 'C’est déjà le mot de passe de ce compte : il peut être gardé tel quel.',
      })
    if (code === 'weak_password')
      return t({
        en: 'This password is too short or too easy to guess.',
        fr: 'Ce mot de passe est trop court ou trop facile à deviner.',
      })
    return err instanceof Error
      ? err.message
      : t({ en: 'The password could not be saved.', fr: 'Le mot de passe n’a pas pu être enregistré.' })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    if (!password) {
      setMessage(t({ en: 'A new password is required.', fr: 'Nouveau mot de passe requis.' }))
      return
    }
    if (password !== confirmation) {
      setMessage(t({ en: 'The two passwords are different.', fr: 'Les deux mots de passe sont différents.' }))
      return
    }
    setBusy(true)
    try {
      const { error } = await getSupabaseClient().auth.updateUser({ password })
      if (error) throw error
      setSaved(true)
    } catch (err) {
      setMessage(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-16 text-left text-[var(--text-h)]">
      <div>
        <h1 className="text-2xl font-semibold">
          {saved
            ? t({ en: 'Password saved', fr: 'Mot de passe enregistré' })
            : t({ en: 'New password', fr: 'Nouveau mot de passe' })}
        </h1>
        <p className="mt-2 text-sm opacity-80" role={saved ? 'status' : undefined}>
          {saved
            ? t(
                { en: 'You are signed in with {email}.', fr: 'La connexion est faite avec {email}.' },
                { email },
              )
            : t({ en: 'For the account {email}.', fr: 'Pour le compte {email}.' }, { email })}
        </p>
      </div>

      {saved ? (
        <button type="button" className="counter w-full" onClick={onDone}>
          {t({ en: 'Continue', fr: 'Continuer' })}
        </button>
      ) : (
        <form
          className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--social-bg)] p-4 shadow-[var(--shadow)]"
          onSubmit={submit}
        >
          {/* Lets password managers save the new password under the right account. */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <label className="block text-sm font-medium" htmlFor="new-password">
            {t({ en: 'New password', fr: 'Nouveau mot de passe' })}
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
          <label className="block text-sm font-medium" htmlFor="new-password-confirmation">
            {t({ en: 'Same password again', fr: 'Le même, une seconde fois' })}
          </label>
          <input
            id="new-password-confirmation"
            type="password"
            autoComplete="new-password"
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            disabled={busy}
          />
          {message ? (
            <p className="text-sm opacity-90" role="alert">
              {message}
            </p>
          ) : null}
          <button type="submit" className="counter w-full" disabled={busy}>
            {t({ en: 'Save', fr: 'Enregistrer' })}
          </button>
        </form>
      )}
    </div>
  )
}
