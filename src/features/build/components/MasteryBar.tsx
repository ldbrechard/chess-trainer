import type { MasterySummary } from '../../../db/fsrsRepo'

/** Always next to the same counts in words. */
export function MasteryBar({ mastery: { acquired, learning, unseen } }: {
  mastery: Pick<MasterySummary, 'acquired' | 'learning' | 'unseen'>
}) {
  return (
    <div className="mastery-bar" aria-hidden>
      {acquired > 0 ? <div className="is-acquired" style={{ flexGrow: acquired }} /> : null}
      {learning > 0 ? <div className="is-learning" style={{ flexGrow: learning }} /> : null}
      {unseen > 0 || acquired + learning === 0 ? <div style={{ flexGrow: Math.max(1, unseen) }} /> : null}
    </div>
  )
}
