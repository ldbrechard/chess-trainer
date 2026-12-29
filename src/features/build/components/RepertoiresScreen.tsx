import { useEffect } from 'react'
import { Plus, Upload } from 'lucide-react'

import { UserProfileChrome } from '../../../components/UserProfileChrome'
import { useI18n } from '../../../i18n'
import { describeMastery, describeMoveCount, useDayLabel } from '../labels'
import type { RepertoireDay, TodayPlan } from '../todayPlan'
import { useRepertoireActions, type RepertoireActionHandlers } from '../useRepertoireActions'
import { ActionMenu } from './ActionMenu'
import { MasteryBar } from './MasteryBar'
import { RepertoirePreviewBoard } from './RepertoirePreviewBoard'

type Props = RepertoireActionHandlers & {
  /** `null` while the database is being read. */
  plan: TodayPlan | null
  /** Repertoire whose session is paused. */
  pausedId: string | null
  /** A session is opening. */
  busy: boolean
  phone: boolean
  onReview: (repertoireId: string) => void
  onResume: () => void
  onOpen: (repertoireId: string) => void
  onCreate: () => void
  onImport: () => void
}

export function RepertoiresScreen(props: Props) {
  const { plan, phone } = props
  const { t } = useI18n()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const importButton = (
    <button type="button" className="session-btn" onClick={props.onImport}>
      <Upload size={18} aria-hidden />
      {t({ en: 'Import a PGN', fr: 'Importer un PGN' })}
    </button>
  )
  const createButton = (
    <button type="button" className="session-btn" onClick={props.onCreate}>
      <Plus size={18} aria-hidden />
      {t({ en: 'Create a repertoire', fr: 'Créer un répertoire' })}
    </button>
  )
  const sections = [
    { title: t({ en: 'With White', fr: 'Avec les Blancs' }), days: plan?.repertoires.filter((r) => r.side === 'white') ?? [] },
    { title: t({ en: 'With Black', fr: 'Avec les Noirs' }), days: plan?.repertoires.filter((r) => r.side === 'black') ?? [] },
  ].filter(({ days }) => days.length > 0)

  return (
    <main className="session-screen page" aria-busy={plan == null}>
      <header className="page-head">
        <h1>{t({ en: 'Repertoires', fr: 'Répertoires' })}</h1>
        {phone ? (
          <UserProfileChrome placement="inline" />
        ) : (
          <>
            {importButton}
            {createButton}
          </>
        )}
      </header>

      {plan && sections.length === 0 ? (
        <p className="page-text">
          {t({
            en: 'No repertoire yet. Create one on the board, or import a PGN file or a Lichess study.',
            fr: "Pas encore de répertoire. Créez-en un sur l'échiquier, ou importez un fichier PGN ou une étude Lichess.",
          })}
        </p>
      ) : null}

      {sections.map(({ title, days }) => (
        <section key={title} className="rep-section">
          <h2>{title}</h2>
          <ul>
            {days.map((day) => (
              <li key={day.id}>{phone ? <PhoneRow day={day} {...props} /> : <Row day={day} {...props} />}</li>
            ))}
          </ul>
        </section>
      ))}

      {phone && plan ? (
        <div className="rep-add">
          {createButton}
          {importButton}
        </div>
      ) : null}
    </main>
  )
}

/** What there is to do today, in a few words. */
function useStatus() {
  const { t } = useI18n()
  const dayLabel = useDayLabel()
  return (day: RepertoireDay, short: boolean): string => {
    const count = day.reviews + day.discoveries
    if (count > 0) return t({ en: '{count} to review', fr: '{count} à revoir' }, { count })
    if (day.nextReview == null) return t({ en: 'Nothing to review', fr: 'Rien à revoir' })
    if (short) return t({ en: 'Up to date', fr: 'À jour' })
    return t({ en: 'Up to date, back {day}', fr: 'À jour, retour {day}' }, { day: dayLabel(day.nextReview) })
  }
}

function useSizeLabel() {
  const { t } = useI18n()
  return ({ moveCount, positions }: RepertoireDay): string => {
    if (moveCount === 0) return t({ en: 'No moves yet', fr: "Aucun coup pour l'instant" })
    const known =
      positions === 1
        ? t({ en: '1 position to know', fr: '1 position à connaître' })
        : t({ en: '{count} positions to know', fr: '{count} positions à connaître' }, { count: positions })
    return `${describeMoveCount(t, moveCount)}, ${known}`
  }
}

function Row({ day, busy, pausedId, onReview, onResume, onOpen, ...handlers }: Props & { day: RepertoireDay }) {
  const { t } = useI18n()
  const status = useStatus()
  const size = useSizeLabel()
  const actions = useRepertoireActions(handlers)
  const paused = pausedId === day.id
  return (
    <div className="rep-row">
      <div className="rep-board" aria-hidden>
        <RepertoirePreviewBoard fen={day.fen} orientation={day.side} sizeClassName="w-full" />
      </div>
      <div className="rep-name">
        <h3>{day.title}</h3>
        {day.description ? <span>{day.description}</span> : null}
        {day.firstMoves ? <span className="rep-moves">{day.firstMoves}</span> : null}
        <span>{size(day)}</span>
      </div>
      <div className="rep-progress">
        {day.positions > 0 ? (
          <>
            <strong>{status(day, false)}</strong>
            <MasteryBar mastery={day.mastery} />
            <span>{describeMastery(t, day.mastery)}</span>
          </>
        ) : null}
      </div>
      <div className="rep-actions">
        {paused || day.first ? (
          <button
            type="button"
            className="session-btn is-primary"
            disabled={busy}
            aria-label={
              paused
                ? t({ en: 'Resume {title}', fr: 'Reprendre {title}' }, { title: day.title })
                : t({ en: 'Review {title}', fr: 'Réviser {title}' }, { title: day.title })
            }
            onClick={paused ? onResume : () => onReview(day.id)}
          >
            {paused ? t({ en: 'Resume', fr: 'Reprendre' }) : t({ en: 'Review', fr: 'Réviser' })}
          </button>
        ) : null}
        <button
          type="button"
          className="session-btn"
          aria-label={t({ en: 'Open {title}', fr: 'Ouvrir {title}' }, { title: day.title })}
          onClick={() => onOpen(day.id)}
        >
          {t({ en: 'Open', fr: 'Ouvrir' })}
        </button>
        <ActionMenu
          label={t({ en: 'More actions on {title}', fr: 'Autres actions sur {title}' }, { title: day.title })}
          actions={actions(day.id)}
        />
      </div>
    </div>
  )
}

/** The whole row opens the repertoire: renaming, exporting… are in its menu there. */
function PhoneRow({ day, onOpen }: Props & { day: RepertoireDay }) {
  const { t } = useI18n()
  const status = useStatus()
  const size = useSizeLabel()
  const side = day.side === 'white' ? t({ en: 'White', fr: 'Blancs' }) : t({ en: 'Black', fr: 'Noirs' })
  return (
    <button type="button" className="rep-row" onClick={() => onOpen(day.id)}>
      <span className="rep-board" aria-hidden>
        <RepertoirePreviewBoard fen={day.fen} orientation={day.side} sizeClassName="w-full" />
      </span>
      <span className="rep-progress">
        <span className="rep-title">
          <strong>{day.title}</strong>
          {day.positions > 0 ? <span className={day.first ? 'is-due' : undefined}>{status(day, true)}</span> : null}
        </span>
        {day.positions > 0 ? <MasteryBar mastery={day.mastery} /> : null}
        <span>
          {day.positions > 0
            ? t(
                day.mastery.acquired < 2
                  ? { en: '{side}, {acquired} of {total} acquired', fr: '{side}, {acquired} acquise sur {total}' }
                  : { en: '{side}, {acquired} of {total} acquired', fr: '{side}, {acquired} acquises sur {total}' },
                { side, acquired: day.mastery.acquired, total: day.positions },
              )
            : `${side}. ${size(day)}`}
        </span>
      </span>
    </button>
  )
}
