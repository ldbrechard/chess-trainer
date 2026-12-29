import { useEffect } from 'react'
import { Flame } from 'lucide-react'
import type { DrawShape } from 'chessground/draw'

import { useI18n } from '../../../i18n'
import { sanToMoveKeys } from '../buildHelpers'
import { formatMoveWithNag, moveNumberPrefix } from '../MoveTreeView'
import { daysUntil, type ReportedMiss, type TrainReport, type UpcomingDay } from '../trainReport'
import { RepertoirePreviewBoard } from './RepertoirePreviewBoard'

const COLUMN_HEIGHT_PX = 96

export function TrainSummaryScreen({ report, onDone }: { report: TrainReport; onDone: () => void }) {
  const { t } = useI18n()
  const { total, passed, misses, schedule } = report

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <div className="session-screen">
      <div className="session-hero">
        <div>
          <div className="session-hero-text">
            {schedule && schedule.streak > 1 ? (
              <span className="session-streak">
                <Flame size={18} aria-hidden />
                {t({ en: '{count} days in a row', fr: '{count} jours de suite' }, { count: schedule.streak })}
              </span>
            ) : null}
            <h1>
              {t({ en: '{passed} of {total} on the first try', fr: '{passed} sur {total} du premier coup' }, { passed, total })}
            </h1>
            <p>
              {misses.length === 0
                ? t({ en: 'No mistake, no hint.', fr: 'Aucune erreur, aucun indice.' })
                : misses.length === 1
                  ? t({
                      en: 'You played the missed position without help before the end.',
                      fr: 'La position manquée a été rejouée sans aide avant la fin.',
                    })
                  : t(
                      {
                        en: 'You played the {count} missed positions without help before the end.',
                        fr: 'Les {count} positions manquées ont été rejouées sans aide avant la fin.',
                      },
                      { count: misses.length },
                    )}
            </p>
          </div>
          <button type="button" className="session-btn" onClick={onDone}>
            {t({ en: 'Finish', fr: 'Terminer' })}
          </button>
        </div>
      </div>

      <main className="session-report">
        {misses.length > 0 ? (
          <section>
            <h2>{t({ en: 'Missed positions', fr: 'Positions manquées' })}</h2>
            <ul className="session-misses">
              {misses.map((miss) => (
                <Miss key={miss.position ?? 'root'} miss={miss} side={report.side} dueAt={schedule?.dueAt.get(miss.position)} />
              ))}
            </ul>
          </section>
        ) : null}
        {schedule?.upcoming.some((day) => day.count > 0) ? (
          <section>
            <h2>
              {t(
                { en: '{title}: positions to review in the coming days', fr: '{title} : positions à revoir ces prochains jours' },
                { title: report.title },
              )}
            </h2>
            <Upcoming days={schedule.upcoming} />
          </section>
        ) : null}
      </main>
    </div>
  )
}

function Miss({ miss, side, dueAt }: { miss: ReportedMiss; side: 'white' | 'black'; dueAt: number | undefined }) {
  const { t, language } = useI18n()
  const prefix = moveNumberPrefix(miss.depth, true)
  const arrow = (san: string, brush: string): DrawShape[] => {
    const keys = sanToMoveKeys(miss.fen, san)
    return keys ? [{ orig: keys.from, dest: keys.to, brush }] : []
  }

  let back: string | null = null
  if (dueAt !== undefined) {
    const due = new Date(dueAt)
    const days = daysUntil(dueAt, new Date())
    const weekday = due.toLocaleDateString(language, { weekday: 'long' })
    if (days === 0) back = t({ en: 'To review today', fr: "À revoir aujourd'hui" })
    else if (days === 1) back = t({ en: 'Back tomorrow, {day}', fr: 'Revient demain, {day}' }, { day: weekday })
    else if (days < 7) back = t({ en: 'Back on {day}', fr: 'Revient {day}' }, { day: weekday })
    else {
      const day = due.toLocaleDateString(language, { day: 'numeric', month: 'long' })
      back = t({ en: 'Back on {day}', fr: 'Revient le {day}' }, { day })
    }
  }

  return (
    <li>
      <div aria-hidden>
        <RepertoirePreviewBoard
          fen={miss.fen}
          orientation={side}
          sizeClassName="h-[112px] w-[112px] lg:h-[148px] lg:w-[148px]"
          arrows={[
            ...(miss.playedMove ? arrow(miss.playedMove, 'sessionWrong') : []),
            ...miss.expected.flatMap((m) => arrow(m.notation, 'sessionRight')),
          ]}
        />
      </div>
      <div>
        <span>
          {miss.previousMove
            ? t(
                { en: 'After {move}', fr: 'Après {move}' },
                { move: `${moveNumberPrefix(miss.depth - 1, true)}${formatMoveWithNag(miss.previousMove)}` },
              )
            : t({ en: 'Starting position', fr: 'Position de départ' })}
        </span>
        <strong>{miss.expected.map((m) => `${prefix}${formatMoveWithNag(m)}`).join(', ')}</strong>
        <span className={miss.playedMove ? 'session-wrong' : undefined}>
          {miss.playedMove
            ? t({ en: 'Played: {move}', fr: 'Joué : {move}' }, { move: `${prefix}${miss.playedMove}` })
            : t({ en: 'Hint used', fr: 'Indice utilisé' })}
        </span>
        {back ? <span>{back}</span> : null}
      </div>
    </li>
  )
}

function Upcoming({ days }: { days: UpcomingDay[] }) {
  const { language } = useI18n()
  const max = Math.max(...days.map((d) => d.count))
  return (
    <ul className="session-upcoming">
      {days.map(({ date, count }) => (
        <li key={date.getTime()}>
          <strong>{count}</strong>
          <div style={{ height: count === 0 ? 0 : Math.max(4, Math.round((count / max) * COLUMN_HEIGHT_PX)) }} />
          <span>{date.toLocaleDateString(language, { weekday: 'long' })}</span>
        </li>
      ))}
    </ul>
  )
}
