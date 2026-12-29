import { useState } from 'react'
import { isAuthError } from '@supabase/supabase-js'
import { getSupabaseClient } from '../lib/supabaseClient'
import { useI18n } from '../i18n'

type Mode = 'signin' | 'signup' | 'forgot'

type Props = {
  /** When true, tighter copy for modal overlay */
  embedded?: boolean
  /** The app was opened from an email link that has expired or was already used. */
  linkFailed?: boolean
  onAuthenticated?: () => void
}

export function AuthScreen({ embedded, linkFailed = false, onAuthenticated }: Props) {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<Mode>(linkFailed ? 'forgot' : 'signin')
  const [message, setMessage] = useState<string | null>(() =>
    linkFailed
      ? t({
          en: 'This link has expired or was already used. A new one can be sent.',
          fr: 'Ce lien a expiré ou a déjà servi. Un nouveau peut être envoyé.',
        })
      : null,
  )
  const [busy, setBusy] = useState(false)
  const [resetSentTo, setResetSentTo] = useState<string | null>(null)

  const switchMode = (next: Mode) => {
    setMode(next)
    setMessage(null)
    setResetSentTo(null)
  }

  const resetErrorMessage = (err: unknown): string => {
    const code = isAuthError(err) ? err.code : undefined
    if (code === 'over_email_send_rate_limit')
      return t({
        en: 'Too many emails were requested. Another one can be sent in an hour.',
        fr: 'Trop d’emails demandés. Un autre pourra être envoyé dans une heure.',
      })
    if (code === 'email_address_not_authorized')
      return t({
        en: 'Supabase refuses to send emails to this address: it is not a member of the project team.',
        fr: 'Supabase refuse d’écrire à cette adresse : elle ne fait pas partie de l’équipe du projet.',
      })
    return err instanceof Error
      ? err.message
      : t({ en: 'The email could not be sent.', fr: 'L’email n’a pas pu être envoyé.' })
  }

  const sendResetLink = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    const em = email.trim()
    if (!em) {
      setMessage(t({ en: 'Email is required.', fr: 'Email requis.' }))
      return
    }
    setBusy(true)
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(em, {
        redirectTo: `${window.location.origin}/`,
      })
      if (error) throw error
      setResetSentTo(em)
    } catch (err) {
      setMessage(resetErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    const em = email.trim()
    if (!em || !password) {
      setMessage(t({ en: 'Email and password are required.', fr: 'Email et mot de passe requis.' }))
      return
    }
    setBusy(true)
    try {
      const supabase = getSupabaseClient()
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email: em, password })
        if (error) throw error
        setMessage(
          t({
            en: 'Account created. If email confirmation is enabled, check your inbox.',
            fr: 'Compte créé. Si la confirmation email est activée, vérifie ta boîte.',
          }),
        )
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: em, password })
        if (error) throw error
        onAuthenticated?.()
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : t({ en: 'Sign-in error.', fr: 'Erreur de connexion.' }))
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'forgot') {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-16 text-left text-[var(--text-h)]">
        <div>
          <h1 className="text-2xl font-semibold">{t({ en: 'Forgotten password', fr: 'Mot de passe oublié' })}</h1>
          <p className="mt-2 text-sm opacity-80" role={resetSentTo ? 'status' : undefined}>
            {resetSentTo
              ? t(
                  {
                    en: 'If an account exists for {email}, a link has just been sent to it. The link opens the app to choose a new password. If nothing arrives, check the spam folder.',
                    fr: 'Si un compte existe pour {email}, un lien vient d’y être envoyé. Il ouvre l’app pour choisir un nouveau mot de passe. Si rien n’arrive, regarder dans les spams.',
                  },
                  { email: resetSentTo },
                )
              : t({
                  en: 'A link to choose a new password will be sent to the email of the account.',
                  fr: 'Un lien pour choisir un nouveau mot de passe sera envoyé à l’email du compte.',
                })}
          </p>
        </div>

        {resetSentTo ? null : (
          <form
            className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--social-bg)] p-4 shadow-[var(--shadow)]"
            onSubmit={sendResetLink}
          >
            <label className="block text-sm font-medium" htmlFor="auth-reset-email">
              Email
            </label>
            <input
              id="auth-reset-email"
              type="email"
              autoComplete="email"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
            />
            {message ? (
              <p className="text-sm opacity-90" role="alert">
                {message}
              </p>
            ) : null}
            <button type="submit" className="counter w-full" disabled={busy}>
              {t({ en: 'Send the link', fr: 'Envoyer le lien' })}
            </button>
          </form>
        )}

        <button type="button" className="self-start text-sm underline" onClick={() => switchMode('signin')}>
          {t({ en: 'Back to sign in', fr: 'Retour à la connexion' })}
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-16 text-left text-[var(--text-h)]">
      <div>
        <h1 className="text-2xl font-semibold">Chess Trainer</h1>
        <p className="mt-2 text-sm opacity-80">
          {embedded
            ? t({
                en: 'Sign in to sync your repertoires with the cloud.',
                fr: 'Connecte-toi pour synchroniser tes répertoires avec le cloud.',
              })
            : t({
                en: 'Sign in to sync your repertoires (Supabase).',
                fr: 'Connecte-toi pour synchroniser tes répertoires (Supabase).',
              })}
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          className={`counter ${mode === 'signin' ? 'ring-2 ring-[var(--accent)]' : ''}`}
          onClick={() => switchMode('signin')}
        >
          {t({ en: 'Sign in', fr: 'Connexion' })}
        </button>
        <button
          type="button"
          className={`counter ${mode === 'signup' ? 'ring-2 ring-[var(--accent)]' : ''}`}
          onClick={() => switchMode('signup')}
        >
          {t({ en: 'Sign up', fr: 'Inscription' })}
        </button>
      </div>

      <form className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--social-bg)] p-4 shadow-[var(--shadow)]" onSubmit={submit}>
        <label className="block text-sm font-medium" htmlFor="auth-email">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          autoComplete="email"
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
        />
        <label className="block text-sm font-medium" htmlFor="auth-password">
          {t({ en: 'Password', fr: 'Mot de passe' })}
        </label>
        <input
          id="auth-password"
          type="password"
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
        />
        {message ? <p className="text-sm opacity-90">{message}</p> : null}
        <button type="submit" className="counter w-full" disabled={busy}>
          {mode === 'signup' ? t({ en: 'Create account', fr: "S'inscrire" }) : t({ en: 'Sign in', fr: 'Se connecter' })}
        </button>
        {mode === 'signin' ? (
          <button type="button" className="text-sm underline" onClick={() => switchMode('forgot')} disabled={busy}>
            {t({ en: 'Forgotten password?', fr: 'Mot de passe oublié ?' })}
          </button>
        ) : null}
      </form>
    </div>
  )
}
