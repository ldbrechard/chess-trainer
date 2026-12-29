import type { ReactNode } from 'react'
import { CloudAlert } from 'lucide-react'
import { useAppSync } from '../sync/useAppSync'
import { useI18n } from '../i18n'

/** Icône nuage discret : hors ligne / sync / OK. Une erreur s’affiche en toutes lettres et ouvre le détail. */
export function SyncCloudIndicator({ onShowDetails }: { onShowDetails: () => void }) {
  const { t } = useI18n()
  const s = useAppSync()

  if (s.session && s.online && s.lastSyncError) {
    return (
      <button
        type="button"
        className="inline-flex min-h-8 flex-shrink-0 items-center gap-1.5 rounded-full border border-red-700/40 bg-white px-2.5 text-xs font-semibold text-red-700"
        title={t({ en: 'Show the details', fr: 'Voir le détail' })}
        onClick={onShowDetails}
      >
        <CloudAlert size={15} aria-hidden />
        {t({ en: 'Not synced', fr: 'Non synchronisé' })}
      </button>
    )
  }

  let title = t({ en: 'Local storage', fr: 'Stockage local' })
  let icon: ReactNode = (
    <span className="text-[14px] leading-none opacity-40" aria-hidden>
      ☁
    </span>
  )
  let tone = 'text-[var(--text-h)] opacity-50'

  if (s.supabaseConfigured) {
    if (!s.online) {
      title = t({
        en: 'Offline — sync will resume when network returns',
        fr: 'Hors ligne — synchronisation au retour du réseau',
      })
      icon = (
        <span className="text-[14px] leading-none opacity-45" aria-hidden>
          ☁
        </span>
      )
      tone = 'text-amber-800/70 dark:text-amber-200/70'
    } else if (s.syncRunning) {
      title = t({ en: 'Sync in progress…', fr: 'Synchronisation en cours…' })
      icon = (
        <span className="inline-block animate-spin text-[13px] leading-none opacity-70" aria-hidden>
          ⟳
        </span>
      )
      tone = 'text-[var(--accent)] opacity-80'
    } else if (s.session) {
      title = s.lastSyncedAt ? t({ en: 'Synced', fr: 'Synchronisé' }) : t({ en: 'Cloud ready', fr: 'Cloud prêt' })
      icon = (
        <span className="text-[14px] leading-none opacity-45" aria-hidden>
          ☁
        </span>
      )
      tone = 'text-emerald-800/65 dark:text-emerald-200/65'
    } else {
      title = t({
        en: 'Online — sign in to cloud to sync',
        fr: 'En ligne — connecte-toi au cloud pour synchroniser',
      })
      icon = (
        <span className="text-[14px] leading-none opacity-38" aria-hidden>
          ☁
        </span>
      )
    }
  }

  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center px-0.5 py-0.5 ${tone}`}
      title={title}
      role="img"
      aria-label={title}
    >
      {icon}
    </span>
  )
}

/** Pour les écrans sans menu de profil. */
export function SyncErrorNotice() {
  const { t } = useI18n()
  const s = useAppSync()
  if (!s.session || !s.online || !s.lastSyncError) return null
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700" role="status">
      <CloudAlert size={15} className="shrink-0" aria-hidden />
      {t({
        en: 'Not synced: the changes stay on this device.',
        fr: 'Non synchronisé : les modifications restent sur cet appareil.',
      })}
    </p>
  )
}

/** Heure de la dernière synchronisation réussie depuis l’ouverture de l’app ; rien si aucune. */
export function LastSyncLabel({ className }: { className: string }) {
  const { language, t } = useI18n()
  const { session, lastSyncedAt } = useAppSync()
  if (!session || lastSyncedAt == null) return null
  const time = new Date(lastSyncedAt).toLocaleTimeString(language === 'fr' ? 'fr-FR' : 'en-US', { timeStyle: 'short' })
  return <div className={className}>{t({ en: 'Last sync {time}', fr: 'Dernière synchro {time}' }, { time })}</div>
}
