import type { TrainRunRecord } from '../../db/schema'
import { aggregateRuns, movesPerDay, type DayMoveCount } from '../../db/trainStatsRepo'
import { computeTrainPositionsForRepertoire } from './buildHelpers'
import type { RepertoireInput, TodayPlan } from './todayPlan'
import { summarizeSchedule, type UpcomingDay } from './trainReport'

export const HISTORY_DAYS = 21
const UPCOMING_DAYS = 5

export type ProgressSummary = {
  positions: number
  acquired: number
  learning: number
  unseen: number
  /** Average share of positions known on the first attempt, per session; `null` before the first one. */
  firstTry: number | null
  /** Oldest day first, today last. */
  history: DayMoveCount[]
  /** Today (new positions included), then the reviews already planned for the next days. */
  upcoming: UpcomingDay[]
}

export function summarizeProgress({
  plan,
  repertoires,
  runs,
  now,
}: {
  plan: TodayPlan
  repertoires: readonly RepertoireInput[]
  runs: readonly TrainRunRecord[]
  now: Date
}): ProgressSummary {
  const sum = (of: (day: TodayPlan['repertoires'][number]) => number) =>
    plan.repertoires.reduce((total, day) => total + of(day), 0)
  const upcoming: UpcomingDay[] = [{ date: now, count: plan.reviews + plan.discoveries }]
  for (const rep of repertoires) {
    const trainPositions = computeTrainPositionsForRepertoire(rep.side, rep.moves)
    const schedule = summarizeSchedule({ cards: rep.cards, trainPositions, streak: 0, now, days: UPCOMING_DAYS })
    schedule.upcoming.forEach(({ date, count }, i) => {
      upcoming[i + 1] = { date, count: count + (upcoming[i + 1]?.count ?? 0) }
    })
  }
  return {
    positions: sum((day) => day.positions),
    acquired: sum((day) => day.mastery.acquired),
    learning: sum((day) => day.mastery.learning),
    unseen: sum((day) => day.mastery.unseen),
    firstTry: aggregateRuns(runs).avgSuccessRatePerRun,
    history: movesPerDay(runs, HISTORY_DAYS, now),
    upcoming,
  }
}

/** Step of a scale with two steps (0, step, 2 × step) that holds `max`: 1, 2, 5, 10, 20… */
export function scaleStep(max: number): number {
  for (let power = 1; ; power *= 10) {
    for (const digit of [1, 2, 5]) if (2 * digit * power >= max) return digit * power
  }
}
