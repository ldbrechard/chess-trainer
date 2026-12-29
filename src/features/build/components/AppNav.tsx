import { ChartColumn, Flame, GitBranch, Sun, Zap } from 'lucide-react'

import appIcon from '../../../assets/icon.png'
import { LastSyncLabel } from '../../../components/SyncCloudIndicator'
import { UserProfileChrome } from '../../../components/UserProfileChrome'
import { useI18n } from '../../../i18n'
import type { ListView } from '../buildTypes'

type NavProps = { page: ListView; onNavigate: (page: ListView) => void }

function useNavItems() {
  const { t } = useI18n()
  return [
    { page: 'home', label: t({ en: 'Today', fr: "Aujourd'hui" }), Icon: Sun },
    { page: 'repertoires', label: t({ en: 'Repertoires', fr: 'Répertoires' }), Icon: GitBranch },
    { page: 'puzzles', label: 'Puzzles', Icon: Zap },
    { page: 'progress', label: t({ en: 'Progress', fr: 'Progrès' }), Icon: ChartColumn },
  ] as const
}

export function Streak({ days, short = false }: { days: number; short?: boolean }) {
  const { t } = useI18n()
  if (days < 2) return null
  return (
    <span className="session-streak">
      <Flame size={18} aria-hidden />
      {short
        ? t({ en: '{count} days', fr: '{count} jours' }, { count: days })
        : t({ en: '{count} days in a row', fr: '{count} jours de suite' }, { count: days })}
    </span>
  )
}

/** Top bar of every desktop page, except during a training session. */
export function AppHeader({ page, onNavigate, streak }: NavProps & { streak: number }) {
  const { t } = useI18n()
  const items = useNavItems()
  return (
    <header className="app-header">
      <span className="app-brand">
        <img src={appIcon} alt="" />
        Opening Grinder
      </span>
      <nav aria-label={t({ en: 'Main navigation', fr: 'Navigation principale' })}>
        {items.map((item) => (
          <button
            key={item.page}
            type="button"
            aria-current={item.page === page ? 'page' : undefined}
            onClick={() => onNavigate(item.page)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <LastSyncLabel className="app-last-sync" />
      <Streak days={streak} />
      <UserProfileChrome placement="inline" />
    </header>
  )
}

/** Bottom bar of the phone pages. */
export function AppTabBar({ page, onNavigate }: NavProps) {
  const { t } = useI18n()
  const items = useNavItems()
  return (
    <nav className="app-tabs" aria-label={t({ en: 'Main navigation', fr: 'Navigation principale' })}>
      {items.map(({ page: target, label, Icon }) => (
        <button
          key={target}
          type="button"
          aria-current={target === page ? 'page' : undefined}
          onClick={() => onNavigate(target)}
        >
          <Icon size={22} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  )
}
