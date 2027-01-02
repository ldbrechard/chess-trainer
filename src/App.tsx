import './App.css'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { AuthScreen } from './components/AuthScreen'
import { NewPasswordScreen } from './components/NewPasswordScreen'
import { SharedRepertoirePage } from './components/SharedRepertoirePage'
import { BuildMode } from './features/build/BuildMode'
import { useI18n } from './i18n'
import { readAuthLink, withoutAuthError } from './lib/authLink'
import { clearGooglePending, fetchGoogleOn, isGooglePending } from './lib/googleSignIn'
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabaseClient'
import { AppSyncProvider } from './sync/AppSyncProvider'
import { runRepertoireSync, subscribeRepertoireSync } from './sync/repertoireSync'

/** Not drawn again each time a sync starts or ends. */
const BuildModePage = memo(BuildMode)

type AuthView = 'signin' | 'linkFailed' | 'googleFailed' | 'newPassword'

function AppShell() {
  const { t } = useI18n()
  const configured = isSupabaseConfigured()
  const [session, setSession] = useState<Session | null | undefined>(() => (configured ? undefined : null))
  const [online, setOnline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine)
  const [syncRunning, setSyncRunning] = useState(false)
  const [lastSyncError, setLastSyncError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [authLink] = useState(() => readAuthLink(window.location.hash, isGooglePending()))
  const [authView, setAuthView] = useState<AuthView | null>(() =>
    authLink == null || authLink.kind === 'recovery' ? null : authLink.kind,
  )
  const authModalOpen = authView != null
  const [pathname, setPathname] = useState(() => window.location.pathname)
  const sharedMatch = pathname.match(/^\/share\/r\/([0-9a-fA-F-]{36})$/)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  /** A failed link stays in the address: without this, the message would come back on every reload. */
  const clearAuthLink = useCallback(() => {
    history.replaceState(history.state, '', withoutAuthError(window.location.href))
  }, [])

  useEffect(() => {
    clearGooglePending()
    if (authLink != null && authLink.kind !== 'recovery') clearAuthLink()
  }, [authLink, clearAuthLink])

  useEffect(() => {
    if (!configured) return
    const supabase = getSupabaseClient()
    void supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null))
    if (authLink?.kind === 'recovery') {
      void supabase.auth.initialize().then(({ error }) => {
        if (!error) return
        setAuthView('linkFailed')
        clearAuthLink()
      })
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next)
      // Every open tab gets this event: only the one opened by the link asks for the new password.
      if (event === 'PASSWORD_RECOVERY') setAuthView(authLink?.kind === 'recovery' ? 'newPassword' : null)
    })
    return () => subscription.unsubscribe()
  }, [configured, authLink, clearAuthLink])

  useEffect(
    () =>
      subscribeRepertoireSync((event) => {
        setSyncRunning(event.state === 'running')
        if (event.state !== 'done') return
        setLastSyncError(event.error)
        if (event.error == null) setLastSyncedAt(Date.now())
      }),
    [],
  )

  const syncNow = useCallback(() => runRepertoireSync(), [])

  useEffect(() => {
    if (!configured || !online) return
    if (!session?.user) return
    void syncNow()
  }, [configured, online, session, syncNow])

  /** Asked before the sign-in screen opens, so that the Google button does not appear late and move the form. */
  const signedOut = configured && session === null
  useEffect(() => {
    if (signedOut && online) fetchGoogleOn().catch(() => {})
  }, [signedOut, online])

  const closeAuth = useCallback(() => setAuthView(null), [])

  const signOutCloud = useCallback(async () => {
    if (!configured) return
    await getSupabaseClient().auth.signOut()
  }, [configured])

  const ctx = useMemo(
    () => ({
      supabaseConfigured: configured,
      session,
      online,
      syncRunning,
      lastSyncError,
      lastSyncedAt,
      openAuthModal: () => setAuthView('signin'),
      closeAuthModal: closeAuth,
      authModalOpen,
      syncNow,
      signOutCloud,
    }),
    [configured, session, online, syncRunning, lastSyncError, lastSyncedAt, closeAuth, authModalOpen, syncNow, signOutCloud],
  )

  return (
    <AppSyncProvider value={ctx}>
      {configured && authModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:pt-12">
          <div
            className="web-shell auth-card"
            role="dialog"
            aria-modal="true"
            aria-label={t({ en: 'Cloud account', fr: 'Compte cloud' })}
          >
            <button
              type="button"
              className="absolute right-2 top-2 size-11 rounded-lg text-base hover:bg-[var(--accent-bg)]"
              onClick={closeAuth}
              aria-label={t({ en: 'Close', fr: 'Fermer' })}
            >
              ✕
            </button>
            {authView === 'newPassword' ? (
              <NewPasswordScreen email={session?.user.email ?? ''} onDone={closeAuth} />
            ) : (
              <AuthScreen
                key={authView}
                linkFailed={authView === 'linkFailed'}
                googleFailure={authView === 'googleFailed' && authLink?.kind === 'googleFailed' ? authLink : undefined}
                onAuthenticated={closeAuth}
              />
            )}
          </div>
        </div>
      ) : null}
      {sharedMatch ? (
        <SharedRepertoirePage
          shareId={sharedMatch[1]!}
          onOpenApp={() => {
            history.replaceState({}, '', '/')
            setPathname('/')
          }}
        />
      ) : (
        <BuildModePage />
      )}
    </AppSyncProvider>
  )
}

function App() {
  return <AppShell />
}

export default App
