import type { MasterySummary } from '../../db/fsrsRepo'
import { useI18n } from '../../i18n'
import { daysUntil } from './trainReport'

export type Translate = ReturnType<typeof useI18n>['t']

/** « demain », « mercredi », « le 12 janvier »: used after « Prochaine révision » and « retour ». */
export function useDayLabel() {
  const { t, language } = useI18n()
  return (at: number): string => {
    const date = new Date(at)
    const days = daysUntil(at, new Date())
    if (days <= 1) return t({ en: 'tomorrow', fr: 'demain' })
    if (days < 7) return t({ en: 'on {day}', fr: '{day}' }, { day: date.toLocaleDateString(language, { weekday: 'long' }) })
    return t({ en: 'on {day}', fr: 'le {day}' }, { day: date.toLocaleDateString(language, { day: 'numeric', month: 'long' }) })
  }
}

/** « 14 acquises, 9 en cours, 10 à découvrir » */
export function describeMastery(
  t: Translate,
  { acquired, learning, unseen }: Pick<MasterySummary, 'acquired' | 'learning' | 'unseen'>,
): string {
  return [
    t({ en: '{count} acquired', fr: acquired < 2 ? '{count} acquise' : '{count} acquises' }, { count: acquired }),
    t({ en: '{count} in progress', fr: '{count} en cours' }, { count: learning }),
    t({ en: '{count} to discover', fr: '{count} à découvrir' }, { count: unseen }),
  ].join(', ')
}

/** « 1 coup », « 65 coups » */
export function describeMoveCount(t: Translate, count: number): string {
  return count === 1 ? t({ en: '1 move', fr: '1 coup' }) : t({ en: '{count} moves', fr: '{count} coups' }, { count })
}
