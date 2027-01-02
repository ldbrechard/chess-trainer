import { useEffect, useState } from 'react'
import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { continueWithEmail } from '../lib/emailSignIn'
import { fetchGoogleOn, knownGoogleOn, signInWithGoogle } from '../lib/googleSignIn'
import { getSupabaseClient } from '../lib/supabaseClient'
import { useI18n } from '../i18n'
import { useAppSync } from '../sync/useAppSync'
import { GoogleLogo } from './GoogleLogo'
import { PrivacyLink } from './PrivacyLink'

type Props = {
  /** The app was opened from an email link that has expired or was already used. */
  linkFailed?: boolean
  /** Back from Google without being signed in. `detail` is null when the user gave up there. */
  googleFailure?: { detail: string | null }
  onAuthenticated: () => void
}

/** One way in for everyone: an account that does not exist yet is created on the way. */
export function AuthScreen({ linkFailed = false, googleFailure, onAuthenticated }: Props) {
  const { t } = useI18n()
  const { session } = useAppSync()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [forgot, setForgot] = useState(linkFailed)
  const [message, setMessage] = useState<string | null>(() =>
    linkFailed
      ? t({
          en: 'This link has expired or was already used. A new one can be sent.',
          fr: 'Ce lien a expiré ou a déjà servi. Un nouveau peut être envoyé.',
        })
      : null,
  )
  /** Shown next to the Google button. */
  const [googleMessage, setGoogleMessage] = useState<string | null>(() => {
    if (!googleFailure) return null
    if (googleFailure.detail == null)
      return t({ en: 'Sign-in with Google cancelled.', fr: 'Connexion avec Google annulée.' })
    return t(
      {
        en: 'Sign-in with Google did not work. Details: {detail}',
        fr: 'La connexion avec Google n’a pas abouti. Détail : {detail}',
      },
      { detail: googleFailure.detail },
    )
  })
  const [busy, setBusy] = useState(false)
  /** Address a link was just sent to, by the form shown. */
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [googleOn, setGoogleOn] = useState(knownGoogleOn)

  useEffect(() => {
    let cancelled = false
    fetchGoogleOn()
      .then((on) => {
        if (!cancelled) setGoogleOn(on)
      })
      .catch(() => {
        // Email and password still work, and say what is wrong if Supabase cannot be reached.
      })
    return () => {
      cancelled = true
    }
  }, [])

  // The link opens another tab, which signs this one in too.
  const confirmed = !forgot && sentTo != null && session != null
  useEffect(() => {
    if (confirmed) onAuthenticated()
  }, [confirmed, onAuthenticated])

  const showForm = (next: { forgot: boolean }) => {
    setForgot(next.forgot)
    setMessage(null)
    setGoogleMessage(null)
    setSentTo(null)
  }

  const describeError = (err: unknown): string => {
    if (isAuthRetryableFetchError(err))
      return t({
        en: 'The server cannot be reached. Check the internet connection.',
        fr: 'Le serveur ne répond pas. Vérifiez la connexion internet.',
      })
    switch (isAuthError(err) ? err.code : undefined) {
      case 'weak_password':
        return t({
          en: 'This password is too short or too easy to guess.',
          fr: 'Ce mot de passe est trop court ou trop facile à deviner.',
        })
      case 'validation_failed':
      case 'email_address_invalid':
        return t({ en: 'This email address is not valid.', fr: 'Cette adresse email n’est pas valide.' })
      case 'over_request_rate_limit':
        return t({ en: 'Too many attempts. Try again in a few minutes.', fr: 'Trop d’essais. Réessayez dans quelques minutes.' })
      case 'over_email_send_rate_limit':
        return t({
          en: 'Too many emails were requested. Try again a little later.',
          fr: 'Trop d’emails demandés. Réessayez un peu plus tard.',
        })
      case 'email_address_not_authorized':
        return googleOn
          ? t({
              en: 'No email can be sent to this address for now. Use Google instead.',
              fr: 'Aucun email ne peut être envoyé à cette adresse pour l’instant. Utilisez plutôt Google.',
            })
          : t({
              en: 'No email can be sent to this address for now.',
              fr: 'Aucun email ne peut être envoyé à cette adresse pour l’instant.',
            })
    }
    return err instanceof Error ? err.message : t({ en: 'Something went wrong.', fr: 'Une erreur est survenue.' })
  }

  /** Runs what a form asks for, and shows why when it fails. */
  const run = async (action: () => Promise<void>) => {
    setMessage(null)
    setGoogleMessage(null)
    setBusy(true)
    try {
      await action()
    } catch (err) {
      setMessage(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  const sendResetLink = (e: React.FormEvent) => {
    e.preventDefault()
    const address = email.trim()
    if (!address) {
      setMessage(t({ en: 'Email is required.', fr: 'Email requis.' }))
      return
    }
    void run(async () => {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/`,
      })
      if (error) throw error
      setSentTo(address)
    })
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const address = email.trim()
    if (!address || !password) {
      setMessage(t({ en: 'Email and password are required.', fr: 'Email et mot de passe requis.' }))
      return
    }
    void run(async () => {
      const result = await continueWithEmail(getSupabaseClient().auth, address, password, `${window.location.origin}/`)
      if (result === 'signedIn') onAuthenticated()
      else if (result === 'confirmEmail') setSentTo(address)
      else
        setMessage(
          googleOn
            ? t({
                en: 'This address already has an account, but not with this password. If it was created with Google, use the Google button.',
                fr: 'Cette adresse a déjà un compte, mais pas avec ce mot de passe. S’il a été créé avec Google, utilisez le bouton Google.',
              })
            : t({
                en: 'This address already has an account, but not with this password.',
                fr: 'Cette adresse a déjà un compte, mais pas avec ce mot de passe.',
              }),
        )
    })
  }

  const continueWithGoogle = async () => {
    setMessage(null)
    setGoogleMessage(null)
    if (!navigator.onLine) {
      setGoogleMessage(t({ en: 'No internet connection.', fr: 'Pas de connexion internet.' }))
      return
    }
    try {
      await signInWithGoogle()
    } catch (err) {
      setGoogleMessage(describeError(err))
    }
  }

  const alert = message ? (
    <p className="text-sm opacity-90" role="alert">
      {message}
    </p>
  ) : null

  if (forgot) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1>{t({ en: 'Forgotten password', fr: 'Mot de passe oublié' })}</h1>
          <p className="mt-2 text-sm opacity-80" role={sentTo ? 'status' : undefined}>
            {sentTo
              ? t(
                  {
                    en: 'If an account exists for {email}, a link has just been sent to it. The link opens the app to choose a new password. If nothing arrives, check the spam folder.',
                    fr: 'Si un compte existe pour {email}, un lien vient d’y être envoyé. Il ouvre l’app pour choisir un nouveau mot de passe. Si rien n’arrive, regardez dans les spams.',
                  },
                  { email: sentTo },
                )
              : t({
                  en: 'A link to choose a new password will be sent to the email of the account.',
                  fr: 'Un lien pour choisir un nouveau mot de passe sera envoyé à l’email du compte.',
                })}
          </p>
        </div>

        {sentTo ? null : (
          <form className="flex flex-col gap-3" onSubmit={sendResetLink}>
            <label className="block text-sm font-medium" htmlFor="auth-reset-email">
              Email
            </label>
            <input
              id="auth-reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
            />
            {alert}
            <button type="submit" className="session-btn is-primary w-full" disabled={busy}>
              {t({ en: 'Send the link', fr: 'Envoyer le lien' })}
            </button>
          </form>
        )}

        <button type="button" className="self-start text-sm underline" onClick={() => showForm({ forgot: false })}>
          {t({ en: 'Back to sign in', fr: 'Retour à la connexion' })}
        </button>
      </div>
    )
  }

  if (sentTo) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1>{t({ en: 'One click left', fr: 'Plus qu’un clic' })}</h1>
          <p className="mt-2 text-sm opacity-80" role="status">
            {t(
              {
                en: 'Open the link just sent to {email}: it creates your account and signs you in. If nothing arrives, check the spam folder.',
                fr: 'Ouvrez le lien qui vient d’être envoyé à {email} : il crée votre compte et vous connecte. Si rien n’arrive, regardez dans les spams.',
              },
              { email: sentTo },
            )}
          </p>
        </div>
        <button type="button" className="self-start text-sm underline" onClick={() => showForm({ forgot: false })}>
          {t({ en: 'Use another address', fr: 'Utiliser une autre adresse' })}
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1>{t({ en: 'Sign in or sign up', fr: 'Connexion ou inscription' })}</h1>
        <p className="mt-2 text-sm opacity-80">
          {t({
            en: 'Your repertoires on all your devices. No account yet? It is created automatically.',
            fr: 'Vos répertoires sur tous vos appareils. Pas encore de compte\u00a0? Il est créé automatiquement.',
          })}
        </p>
      </div>

      {googleMessage ? (
        <p className="auth-alert" role="alert">
          {googleMessage}
        </p>
      ) : null}

      {googleOn ? (
        <div className="auth-google">
          <button type="button" onClick={() => void continueWithGoogle()} disabled={busy}>
            <GoogleLogo />
            {t({ en: 'Continue with Google', fr: 'Continuer avec Google' })}
          </button>
          <p className="auth-or">{t({ en: 'or by email', fr: 'ou par email' })}</p>
        </div>
      ) : null}

      <form className="flex flex-col gap-3" onSubmit={submit}>
        <label className="block text-sm font-medium" htmlFor="auth-email">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          autoComplete="email"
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
        />
        {alert}
        <button type="submit" className="session-btn is-primary w-full" disabled={busy}>
          {t({ en: 'Continue', fr: 'Continuer' })}
        </button>
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
          <button type="button" className="text-sm underline" onClick={() => showForm({ forgot: true })} disabled={busy}>
            {t({ en: 'Forgotten password?', fr: 'Mot de passe oublié\u00a0?' })}
          </button>
          <PrivacyLink />
        </div>
      </form>
    </div>
  )
}
