import { useEffect, type ReactNode } from 'react'
import { Upload } from 'lucide-react'
import { Chess } from 'chess.js'

import { UserProfileChrome } from '../../../components/UserProfileChrome'
import type { Side } from '../../../db/schema'
import { useI18n } from '../../../i18n'
import { useAppSync } from '../../../sync/useAppSync'
import { formatMoveWithNag, moveNumberPrefix } from '../MoveTreeView'
import type { RepertoireDay, StubbornPosition, TodayPlan } from '../todayPlan'
import { daysUntil } from '../trainReport'
import { Streak } from './AppNav'
import { RepertoirePreviewBoard } from './RepertoirePreviewBoard'

export type PausedSession = { repertoireId: string; title: string; remaining: number; total: number }

type Props = {
  /** `null` while the database is being read. */
  plan: TodayPlan | null
  paused: PausedSession | null
  /** A session is opening. */
  busy: boolean
  /** On a phone the screen has its own top bar, in the colour of the block below it. */
  phone: boolean
  onReview: (repertoireId: string) => void
  onResume: () => void
  onOpen: (repertoireId: string) => void
  onShowRepertoires: () => void
  onCreate: (side: Side) => void
  onImport: () => void
}

/** « demain », « mercredi », « le 12 janvier »: used after « Prochaine révision » and « retour ». */
function useDayLabel() {
  const { t, language } = useI18n()
  return (at: number): string => {
    const date = new Date(at)
    const days = daysUntil(at, new Date())
    if (days <= 1) return t({ en: 'tomorrow', fr: 'demain' })
    if (days < 7) return t({ en: 'on {day}', fr: '{day}' }, { day: date.toLocaleDateString(language, { weekday: 'long' }) })
    return t({ en: 'on {day}', fr: 'le {day}' }, { day: date.toLocaleDateString(language, { day: 'numeric', month: 'long' }) })
  }
}

export function TodayScreen(props: Props) {
  const { plan, paused, busy, phone, onReview, onResume, onOpen, onShowRepertoires } = props
  const { t } = useI18n()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  // Outside the screen below: the profile menu opens from here and must not take its text styles.
  const bar = phone ? (
    <header className="today-bar">
      <span className="app-brand">Opening Grinder</span>
      <Streak days={plan?.streak ?? 0} short />
      <UserProfileChrome placement="inline" />
    </header>
  ) : null

  if (plan?.repertoireCount === 0) {
    return (
      <>
        {bar}
        <main className="session-screen">
          <FirstVisit onCreate={props.onCreate} onImport={props.onImport} />
        </main>
      </>
    )
  }

  const listed = plan == null ? [] : plan.ready.length > 0 ? plan.ready : plan.rest
  return (
    <>
      {bar}
      <main className="session-screen" aria-busy={plan == null}>
        <div className="session-hero today-hero">
          {plan ? <Hero {...props} plan={plan} /> : <div className="today-loading" />}
        </div>
        {plan ? (
          <div className="today-body">
            {listed.length > 0 ? (
              <section>
                <div className="today-list-head">
                  <h2>
                    {plan.ready.length > 0
                      ? t({ en: 'To review today', fr: "À revoir aujourd'hui" })
                      : t({ en: 'Your repertoires', fr: 'Vos répertoires' })}
                  </h2>
                  {phone ? null : (
                    <button type="button" className="session-btn" onClick={onShowRepertoires}>
                      {t({ en: 'All repertoires', fr: 'Tous les répertoires' })}
                    </button>
                  )}
                </div>
                <ul className="today-list">
                  {listed.map((day) => (
                    <RepertoireRow
                      key={day.id}
                      day={day}
                      busy={busy}
                      paused={paused?.repertoireId === day.id}
                      onReview={() => onReview(day.id)}
                      onResume={onResume}
                      onOpen={() => onOpen(day.id)}
                    />
                  ))}
                </ul>
              </section>
            ) : null}
            {plan.stubborn.length > 0 ? <Stubborn positions={plan.stubborn} /> : null}
          </div>
        ) : null}
      </main>
    </>
  )
}

function Hero({ plan, paused, busy, onReview, onResume, onShowRepertoires }: Props & { plan: TodayPlan }) {
  const { t } = useI18n()
  const dayLabel = useDayLabel()
  const first = plan.ready[0]
  const total = plan.reviews + plan.discoveries

  let title: ReactNode
  let text: string
  let main: ReactNode = null
  let other = t({ en: 'Choose a variation', fr: 'Choisir une variante' })
  let board: ReactNode = null

  if (paused) {
    title = t({ en: 'Session paused', fr: 'Session en pause' })
    text = t(
      paused.remaining === 1
        ? { en: '{title}: 1 of {total} positions left.', fr: '{title} : il reste 1 position sur {total}.' }
        : { en: '{title}: {remaining} of {total} positions left.', fr: '{title} : il reste {remaining} positions sur {total}.' },
      { title: paused.title, remaining: paused.remaining, total: paused.total },
    )
    main = (
      <button type="button" className="session-btn" disabled={busy} onClick={onResume}>
        {t({ en: 'Resume the session', fr: 'Reprendre la session' })}
      </button>
    )
  } else if (first) {
    title = (
      <>
        {total === 1
          ? t({ en: '1 position to review', fr: '1 position à revoir' })
          : t({ en: '{count} positions to review', fr: '{count} positions à revoir' }, { count: total })}
        <span className="today-wide-only">{t({ en: ' today', fr: " aujourd'hui" })}</span>
      </>
    )
    text = [describeCounts(t, plan.reviews, plan.discoveries), describeOrder(t, plan.ready)].filter(Boolean).join(' ')
    main = (
      <button type="button" className="session-btn" disabled={busy} onClick={() => onReview(first.id)}>
        {t({ en: 'Start reviewing', fr: 'Commencer la révision' })}
      </button>
    )
    if (first.first) {
      board = (
        <div
          className="today-hero-board"
          role="img"
          aria-label={
            first.side === 'white'
              ? t({ en: 'First position: {title}, White to play', fr: 'Première position : {title}, trait aux Blancs' }, { title: first.title })
              : t({ en: 'First position: {title}, Black to play', fr: 'Première position : {title}, trait aux Noirs' }, { title: first.title })
          }
        >
          <RepertoirePreviewBoard
            fen={first.first.fen}
            lastMove={first.first.lastMove}
            orientation={first.side}
            sizeClassName="w-full"
          />
        </div>
      )
    }
  } else if (plan.rest.length > 0) {
    const next = Math.min(...plan.rest.map((day) => day.nextReview ?? Infinity))
    title = t({ en: 'All done for today', fr: "Tout est à jour pour aujourd'hui" })
    text = t({ en: 'Next review {day}.', fr: 'Prochaine révision {day}.' }, { day: dayLabel(next) })
  } else {
    title = t({ en: 'Nothing to review yet', fr: "Rien à revoir pour l'instant" })
    text = t({
      en: 'Add moves to a repertoire: its positions will show up here.',
      fr: 'Ajoutez des coups à un répertoire : ses positions apparaîtront ici.',
    })
    other = t({ en: 'See the repertoires', fr: 'Voir les répertoires' })
  }

  return (
    <div className="today-hero-grid">
      <h1>{title}</h1>
      {board}
      <p>{text}</p>
      <div className="today-hero-actions">
        {main}
        <button type="button" className={main ? 'session-btn is-outline' : 'session-btn'} onClick={onShowRepertoires}>
          {other}
        </button>
      </div>
    </div>
  )
}

type Translate = ReturnType<typeof useI18n>['t']

function describeCounts(t: Translate, reviews: number, discoveries: number): string {
  const seen =
    reviews === 1
      ? t({ en: '1 review', fr: '1 révision' })
      : t({ en: '{count} reviews', fr: '{count} révisions' }, { count: reviews })
  const fresh =
    discoveries === 1
      ? t({ en: '1 new position', fr: '1 nouvelle position' })
      : t({ en: '{count} new positions', fr: '{count} nouvelles positions' }, { count: discoveries })
  if (discoveries === 0) return `${seen}.`
  if (reviews === 0) return `${fresh}.`
  return t({ en: '{seen} and {fresh}.', fr: '{seen} et {fresh}.' }, { seen, fresh })
}

function describeOrder(t: Translate, ready: readonly RepertoireDay[]): string {
  const [first, second] = ready
  if (!first || !second) return ''
  if (ready.length === 2) {
    return t(
      {
        en: 'One session per repertoire: first {a}, then {b}.',
        fr: "Une session par répertoire : d'abord {a}, puis {b}.",
      },
      { a: first.title, b: second.title },
    )
  }
  return t(
    {
      en: 'One session per repertoire: first {a}, then {count} others.',
      fr: "Une session par répertoire : d'abord {a}, puis {count} autres.",
    },
    { a: first.title, count: ready.length - 1 },
  )
}

function RepertoireRow({
  day,
  busy,
  paused,
  onReview,
  onResume,
  onOpen,
}: {
  day: RepertoireDay
  busy: boolean
  paused: boolean
  onReview: () => void
  onResume: () => void
  onOpen: () => void
}) {
  const { t } = useI18n()
  const dayLabel = useDayLabel()
  const { acquired, learning, unseen } = day.mastery
  const count = day.reviews + day.discoveries
  const side = day.side === 'white' ? t({ en: 'White', fr: 'Blancs' }) : t({ en: 'Black', fr: 'Noirs' })
  const progress = [
    t({ en: '{count} acquired', fr: acquired < 2 ? '{count} acquise' : '{count} acquises' }, { count: acquired }),
    t({ en: '{count} in progress', fr: '{count} en cours' }, { count: learning }),
    t({ en: '{count} to discover', fr: '{count} à découvrir' }, { count: unseen }),
  ].join(', ')

  return (
    <li>
      <div className="today-thumb" aria-hidden>
        <RepertoirePreviewBoard fen={day.fen} orientation={day.side} sizeClassName="w-full" />
      </div>
      <div className="today-row-text">
        <div className="today-row-title">
          <h3>{day.title}</h3>
          <span>
            {day.positions === 1
              ? t({ en: '{side}, 1 position to know', fr: '{side}, 1 position à connaître' }, { side })
              : t({ en: '{side}, {count} positions to know', fr: '{side}, {count} positions à connaître' }, { side, count: day.positions })}
          </span>
        </div>
        <div className="today-mastery" aria-hidden>
          {acquired > 0 ? <div className="is-acquired" style={{ flexGrow: acquired }} /> : null}
          {learning > 0 ? <div className="is-learning" style={{ flexGrow: learning }} /> : null}
          {unseen > 0 ? <div style={{ flexGrow: unseen }} /> : null}
        </div>
        <span>{progress}</span>
        {day.nextReview != null ? (
          <strong>{t({ en: 'Up to date, back {day}', fr: 'À jour, retour {day}' }, { day: dayLabel(day.nextReview) })}</strong>
        ) : null}
      </div>
      <div className="today-row-actions">
        {paused ? (
          <button type="button" className="session-btn" disabled={busy} onClick={onResume}>
            {t({ en: 'Resume', fr: 'Reprendre' })}
          </button>
        ) : count > 0 ? (
          <button
            type="button"
            className="session-btn"
            disabled={busy}
            aria-label={t({ en: 'Review {title}: {count}', fr: 'Réviser {title} : {count}' }, { title: day.title, count })}
            onClick={onReview}
          >
            {t({ en: 'Review ({count})', fr: 'Réviser ({count})' }, { count })}
          </button>
        ) : null}
        <button
          type="button"
          className="session-btn"
          aria-label={t({ en: 'Open {title}', fr: 'Ouvrir {title}' }, { title: day.title })}
          onClick={onOpen}
        >
          {t({ en: 'Open', fr: 'Ouvrir' })}
        </button>
      </div>
    </li>
  )
}

function Stubborn({ positions }: { positions: readonly StubbornPosition[] }) {
  const { t } = useI18n()
  return (
    <section className="today-stubborn">
      <h2>{t({ en: 'Stubborn positions', fr: 'Positions qui résistent' })}</h2>
      <ul>
        {positions.map(({ repertoireTitle, missCount, miss }) => {
          const answer = miss.expected
            .map((m) => `${moveNumberPrefix(miss.depth, true)}${formatMoveWithNag(m)}`)
            .join(', ')
          return (
            <li key={`${repertoireTitle}:${miss.position ?? 'root'}`}>
              <strong>
                {miss.previousMove
                  ? t(
                      { en: '{move}, then {answer}', fr: '{move}, puis {answer}' },
                      { move: `${moveNumberPrefix(miss.depth - 1, true)}${formatMoveWithNag(miss.previousMove)}`, answer },
                    )
                  : t({ en: 'First move: {answer}', fr: 'Premier coup : {answer}' }, { answer })}
              </strong>
              <span>
                {t(
                  { en: '{title}, missed {count} times in 30 days', fr: '{title}, ratée {count} fois en 30 jours' },
                  { title: repertoireTitle, count: missCount },
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const START_FEN = new Chess().fen()

function FirstVisit({ onCreate, onImport }: { onCreate: (side: Side) => void; onImport: () => void }) {
  const { t } = useI18n()
  const s = useAppSync()
  const signedOut = s.supabaseConfigured && s.session === null
  const fetching = s.session != null && s.online && s.lastSyncedAt == null && s.lastSyncError == null

  if (fetching) {
    return (
      <div className="session-hero today-hero">
        <div className="today-hero-grid">
          <h1 role="status">{t({ en: 'Looking for your repertoires…', fr: 'Recherche de vos répertoires…' })}</h1>
        </div>
      </div>
    )
  }

  const choices: Array<{ side: Side; label: string }> = [
    { side: 'white', label: t({ en: 'With White', fr: 'Avec les Blancs' }) },
    { side: 'black', label: t({ en: 'With Black', fr: 'Avec les Noirs' }) },
  ]
  return (
    <>
      <div className="session-hero today-hero">
        <div className="today-first">
          <div className="session-hero-text">
            <h1>{t({ en: 'Create your first repertoire', fr: 'Créez votre premier répertoire' })}</h1>
            <p>
              {t({
                en: 'Play on the board the moves you want to know. The app asks you to play them again each day, at the right time.',
                fr: "Entrez sur l'échiquier les coups que vous voulez connaître. L'app vous les fait rejouer chaque jour, au bon moment.",
              })}
            </p>
          </div>
          <div className="today-sides">
            {choices.map(({ side, label }) => (
              <button key={side} type="button" onClick={() => onCreate(side)}>
                <RepertoirePreviewBoard fen={START_FEN} orientation={side} sizeClassName="w-full" />
                <span className="session-btn">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="session-report today-start">
        {signedOut ? (
          <section>
            <div>
              <h2>{t({ en: 'Already have an account?', fr: 'Vous avez déjà un compte ?' })}</h2>
              <p>{t({ en: 'Sign in to get your repertoires back.', fr: 'Connectez-vous pour retrouver vos répertoires.' })}</p>
            </div>
            <button type="button" className="session-btn" onClick={s.openAuthModal}>
              {t({ en: 'Sign in', fr: 'Se connecter' })}
            </button>
          </section>
        ) : null}
        <section>
          <div>
            <h2>{t({ en: 'Already have your variations?', fr: 'Vous avez déjà vos variantes ?' })}</h2>
            <p>
              {t({
                en: 'Import a PGN file, paste its text, or give the link of a public Lichess study.',
                fr: "Importez un fichier PGN, collez son texte, ou donnez le lien d'une étude Lichess publique.",
              })}
            </p>
          </div>
          <button type="button" className="session-btn" onClick={onImport}>
            <Upload size={18} aria-hidden />
            {t({ en: 'Import a repertoire', fr: 'Importer un répertoire' })}
          </button>
        </section>
      </div>
    </>
  )
}
