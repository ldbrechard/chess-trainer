import { useCallback, useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'

import type { Move } from '../../../db/schema'
import { useI18n } from '../../../i18n'
import { formatMoveWithNag, moveNumberPrefix, nagSigns } from '../notation'

export type MoveNoteDraft = { nag: string; comment: string }

type Props = {
  move: Move
  /** Moves played before this one. */
  depth: number
  /** Rejects when the note could not be written. */
  onSave: (moveId: string, note: MoveNoteDraft) => Promise<void>
  onDelete: (move: Move) => void
}

const SAVE_DELAY_MS = 400

/** Signs some PGN files write differently. */
const SAME_SIGN: Record<string, string> = { '+=': '+/=', '=+': '=/+' }

/** Sign and comment of a move, saved while typing. Give it the id of the move as `key`. */
export function MoveNote({ move, depth, onSave, onDelete }: Props) {
  const { t } = useI18n()
  const [note, setNote] = useState<MoveNoteDraft>({ nag: move.nag ?? '', comment: move.comment })
  const [state, setState] = useState<'saved' | 'saving' | 'failed'>('saved')
  const [othersOpen, setOthersOpen] = useState(false)
  const pendingRef = useRef<MoveNoteDraft | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const saveRef = useRef(onSave)
  useEffect(() => {
    saveRef.current = onSave
  }, [onSave])

  const moveId = move.id
  const flush = useCallback(async () => {
    window.clearTimeout(timerRef.current)
    const pending = pendingRef.current
    if (!pending) return
    pendingRef.current = null
    try {
      await saveRef.current(moveId, pending)
      if (!pendingRef.current) setState('saved')
    } catch {
      setState('failed')
    }
  }, [moveId])

  // Another move or another page is opened: what was just typed is saved first.
  useEffect(() => () => void flush(), [flush])

  const change = (next: MoveNoteDraft) => {
    setNote(next)
    setState('saving')
    pendingRef.current = next
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
  }

  const main = [
    { sign: '!', label: t({ en: 'Good', fr: 'Bon' }) },
    { sign: '?', label: t({ en: 'Mistake', fr: 'Erreur' }) },
    { sign: '!?', label: t({ en: 'Interesting', fr: 'Intéressant' }) },
  ]
  const others = [
    { sign: '!!', label: t({ en: 'Brilliant', fr: 'Excellent' }) },
    { sign: '??', label: t({ en: 'Blunder', fr: 'Gaffe' }) },
    { sign: '?!', label: t({ en: 'Dubious', fr: 'Douteux' }) },
    { sign: '=', label: t({ en: 'Equal', fr: 'Égal' }) },
    { sign: '+/=', label: t({ en: 'White slightly better', fr: 'Blancs un peu mieux' }) },
    { sign: '=/+', label: t({ en: 'Black slightly better', fr: 'Noirs un peu mieux' }) },
    { sign: '+-', label: t({ en: 'White winning', fr: 'Blancs gagnants' }) },
    { sign: '-+', label: t({ en: 'Black winning', fr: 'Noirs gagnants' }) },
    { sign: '∞', label: t({ en: 'Unclear', fr: 'Peu clair' }) },
  ]
  const signs = nagSigns(note.nag)
  const current = SAME_SIGN[signs] ?? signs
  const showOthers = othersOpen || others.some(({ sign }) => sign === current)
  const name = `${moveNumberPrefix(depth, true)}${formatMoveWithNag({ notation: move.notation, nag: note.nag })}`

  return (
    <section className="note">
      <div className="note-head">
        <h2>{t({ en: 'Your note on {move}', fr: 'Votre note sur {move}' }, { move: name })}</h2>
        <button
          type="button"
          className="session-icon-btn"
          aria-label={t({ en: 'Delete {move} and what follows', fr: 'Supprimer {move} et la suite' }, { move: name })}
          title={t({ en: 'Delete this move and what follows', fr: 'Supprimer ce coup et la suite' })}
          onClick={() => onDelete(move)}
        >
          <Trash2 size={18} aria-hidden />
        </button>
      </div>
      <div className="chips" role="group" aria-label={t({ en: 'Your opinion on the move', fr: 'Votre avis sur le coup' })}>
        {(showOthers ? [...main, ...others] : main).map(({ sign, label }) => (
          <button
            key={sign}
            type="button"
            aria-pressed={current === sign}
            onClick={() => change({ ...note, nag: current === sign ? '' : sign })}
          >
            {sign} {label}
          </button>
        ))}
        {showOthers ? null : (
          <button type="button" aria-expanded={false} onClick={() => setOthersOpen(true)}>
            {t({ en: 'Other…', fr: 'Autre…' })}
          </button>
        )}
      </div>
      <label htmlFor="move-comment">{t({ en: 'Comment', fr: 'Commentaire' })}</label>
      <textarea
        id="move-comment"
        rows={3}
        value={note.comment}
        onChange={(e) => change({ ...note, comment: e.target.value })}
        onBlur={() => void flush()}
      />
      <span className={state === 'failed' ? 'note-state is-failed' : 'note-state'} role="status">
        {state === 'failed'
          ? t({ en: 'Not saved. Edit the note to try again.', fr: 'Pas enregistré. Modifiez la note pour réessayer.' })
          : state === 'saving'
            ? t({ en: 'Saving…', fr: 'Enregistrement…' })
            : note.nag || note.comment
              ? t({ en: 'Saved', fr: 'Enregistré' })
              : ''}
      </span>
    </section>
  )
}
