import { useEffect } from 'react'

import { UserProfileChrome } from '../../../components/UserProfileChrome'
import type { DayMoveCount } from '../../../db/trainStatsRepo'
import { useI18n } from '../../../i18n'
import { useDayLabel } from '../labels'
import { scaleStep, type ProgressSummary } from '../progress'
import type { TodayPlan } from '../todayPlan'
import type { UpcomingDay } from '../trainReport'
import { MasteryBar } from './MasteryBar'

type Props = {
  /** `null` while the database is being read. */
  data: { plan: TodayPlan; progress: ProgressSummary } | null
  phone: boolean
  onShowRepertoires: () => void
}

export function ProgressScreen({ data, phone, onShowRepertoires }: Props) {
  const { t } = useI18n()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const phoneHead = phone ? (
    <header className="page-head">
      <h1>{t({ en: 'Progress', fr: 'Progrès' })}</h1>
      <UserProfileChrome placement="inline" />
    </header>
  ) : null
  const Title = phone ? 'h2' : 'h1'

  if (!data || data.progress.positions === 0) {
    return (
      <main className="session-screen page progress" aria-busy={data == null}>
        {phoneHead}
        {data ? (
          <section className="progress-main">
            <Title>{t({ en: 'Nothing to measure yet', fr: "Rien à mesurer pour l'instant" })}</Title>
            <p className="page-text">
              {t({
                en: 'Add moves to a repertoire, then review its positions: your progress will show up here.',
                fr: 'Ajoutez des coups à un répertoire, puis révisez ses positions : vos progrès apparaîtront ici.',
              })}
            </p>
            <button type="button" className="session-btn is-primary" onClick={onShowRepertoires}>
              {t({ en: 'See the repertoires', fr: 'Voir les répertoires' })}
            </button>
          </section>
        ) : null}
      </main>
    )
  }

  const { plan, progress } = data
  const { acquired, learning, unseen } = progress
  const legend = [
    { className: 'is-acquired', count: acquired, label: t({ en: 'acquired', fr: acquired < 2 ? 'acquise' : 'acquises' }) },
    { className: 'is-learning', count: learning, label: t({ en: 'in progress', fr: 'en cours' }) },
    { className: '', count: unseen, label: t({ en: 'to discover', fr: 'à découvrir' }) },
  ]

  return (
    <main className="session-screen page progress">
      {phoneHead}
      <div className="progress-split">
        <section className="progress-main">
          <Title>
            {t(
              acquired < 2
                ? { en: '{acquired} of {total} positions acquired', fr: '{acquired} position acquise sur {total}' }
                : { en: '{acquired} of {total} positions acquired', fr: '{acquired} positions acquises sur {total}' },
              { acquired, total: progress.positions },
            )}
          </Title>
          <MasteryBar mastery={progress} />
          <ul className="progress-legend">
            {legend.map(({ className, count, label }) => (
              <li key={label}>
                <span className={className} aria-hidden />
                <strong>{count}</strong> {label}
              </li>
            ))}
          </ul>
          <p>
            {t({
              en: 'A position is acquired when its next review is three weeks away or more.',
              fr: 'Une position est acquise quand sa prochaine révision est à trois semaines ou plus.',
            })}
          </p>
        </section>
        <section className="progress-figures" aria-label={t({ en: 'In short', fr: 'En bref' })}>
          <div>
            <strong>
              {plan.streak === 1 ? t({ en: '1 day', fr: '1 jour' }) : t({ en: '{count} days', fr: plan.streak === 0 ? '0 jour' : '{count} jours' }, { count: plan.streak })}
            </strong>
            <span>{t({ en: 'in a row with a review', fr: 'de suite avec une révision' })}</span>
          </div>
          <div>
            <strong>
              {progress.firstTry == null
                ? '—'
                : t({ en: '{percent}%', fr: '{percent} %' }, { percent: Math.round(progress.firstTry * 100) })}
            </strong>
            <span>{t({ en: 'right first time, on average per session', fr: 'du premier coup, en moyenne par session' })}</span>
          </div>
        </section>
      </div>

      <div className="progress-split is-separated">
        <section className="progress-main">
          <h2>{t({ en: 'Moves played per day', fr: 'Coups joués par jour' })}</h2>
          <History days={progress.history} />
        </section>
        <section className="progress-upcoming">
          <h2>{t({ en: 'Reviews in the next days', fr: 'À revoir ces prochains jours' })}</h2>
          <Upcoming days={progress.upcoming} />
          {progress.unseen > plan.discoveries ? (
            <p>
              {t({
                en: 'New positions will be added to the reviews of the next days.',
                fr: "De nouvelles positions s'ajouteront aux révisions des prochains jours.",
              })}
            </p>
          ) : null}
        </section>
      </div>

      {phone ? null : <ByRepertoire plan={plan} />}
    </main>
  )
}

function History({ days }: { days: readonly DayMoveCount[] }) {
  const { t } = useI18n()
  if (days.every((day) => day.moves === 0)) {
    return <p>{t({ en: 'No move played in the last three weeks.', fr: 'Aucun coup joué ces trois dernières semaines.' })}</p>
  }
  const step = scaleStep(Math.max(...days.map((day) => day.moves)))
  const top = 2 * step
  const when = (ago: number) =>
    ago === 0
      ? t({ en: 'today', fr: "aujourd'hui" })
      : ago === 1
        ? t({ en: 'yesterday', fr: 'hier' })
        : t({ en: '{count} days ago', fr: 'il y a {count} jours' }, { count: ago })
  return (
    <div>
      <div className="chart">
        {[0, step, top].map((value) => (
          <div key={value} className="chart-line" style={{ bottom: `${(100 * value) / top}%` }} aria-hidden>
            <span>{value}</span>
          </div>
        ))}
        <ol>
          {days.map(({ dayKey, moves }, i) => {
            const text = t(
              moves < 2 ? { en: moves === 1 ? '{moves} move, {when}' : '{moves} moves, {when}', fr: '{moves} coup, {when}' } : { en: '{moves} moves, {when}', fr: '{moves} coups, {when}' },
              { moves, when: when(days.length - 1 - i) },
            )
            return (
              <li key={dayKey}>
                <div style={{ height: `${(100 * moves) / top}%` }} aria-hidden />
                <span className="chart-tip">{text}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <div className="chart-ends" aria-hidden>
        <span>{t({ en: '3 weeks ago', fr: 'Il y a 3 semaines' })}</span>
        <span>{t({ en: 'Today', fr: "Aujourd'hui" })}</span>
      </div>
    </div>
  )
}

function Upcoming({ days }: { days: readonly UpcomingDay[] }) {
  const { t, language } = useI18n()
  const max = Math.max(1, ...days.map((day) => day.count))
  return (
    <ol className="upcoming">
      {days.map(({ date, count }, i) => (
        <li key={date.getTime()}>
          <strong>{count}</strong>
          {/* 52px: the number above and the day below. */}
          <div style={{ height: `calc((100% - 52px) * ${count / max})` }} aria-hidden />
          <span>{i === 0 ? t({ en: 'Today', fr: 'Auj.' }) : date.toLocaleDateString(language, { weekday: 'short' })}</span>
        </li>
      ))}
    </ol>
  )
}

function ByRepertoire({ plan }: { plan: TodayPlan }) {
  const { t } = useI18n()
  const dayLabel = useDayLabel()
  return (
    <section className="progress-table">
      <h2>{t({ en: 'By repertoire', fr: 'Par répertoire' })}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">{t({ en: 'Repertoire', fr: 'Répertoire' })}</th>
            <th scope="col">{t({ en: 'Acquired', fr: 'Acquises' })}</th>
            <th scope="col">{t({ en: 'In progress', fr: 'En cours' })}</th>
            <th scope="col">{t({ en: 'To discover', fr: 'À découvrir' })}</th>
            <th scope="col">{t({ en: 'To review', fr: 'À revoir' })}</th>
          </tr>
        </thead>
        <tbody>
          {[...plan.ready, ...plan.rest].map((day) => (
            <tr key={day.id}>
              <th scope="row">{day.title}</th>
              <td>{day.mastery.acquired}</td>
              <td>{day.mastery.learning}</td>
              <td>{day.mastery.unseen}</td>
              <td className="progress-next">
                {day.nextReview == null
                  ? t({ en: '{count} today', fr: "{count} aujourd'hui" }, { count: day.reviews + day.discoveries })
                  : dayLabel(day.nextReview)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
