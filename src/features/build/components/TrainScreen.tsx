import { useEffect, type ReactNode } from 'react'
import { Flame, Lightbulb, Pause, RotateCcw, Settings, X } from 'lucide-react'

import type { Move, Side } from '../../../db/schema'
import { useI18n } from '../../../i18n'
import { formatMoveWithNag, moveNumberPrefix } from '../MoveTreeView'
import { isPending, remainingCount, type TrainSession } from '../trainSession'

/** Result of the move just played, shown until the next question. */
export type TrainOutcome = { move: Move; depth: number; helped: boolean; comesBack: boolean }

type Target = { move: Move; from: string; to: string }

type Props = {
  title: string
  side: Side
  session: TrainSession
  board: ReactNode
  shaking: boolean
  path: Move[]
  /** The user has to play now. */
  isAsking: boolean
  /** Next answer to find; `null` when nothing is asked. */
  target: Target | null
  /** Last wrong move (SAN), once the right one is shown. */
  wrongMove: string | null
  hintStep: 0 | 1 | 2
  /** Several answers can be expected on the same position. */
  answersLeft: number
  answersFound: number
  combo: number
  outcome: TrainOutcome | null
  /** Comment of the last move, when annotations are shown. */
  positionNote: string
  busy: boolean
  onHint: () => void
  onReplay: () => void
  onSuspend: () => void
  onQuit: () => void
  onOpenSettings: () => void
}

function moveLabel(move: Move, depth: number): string {
  return `${moveNumberPrefix(depth, true)}${formatMoveWithNag(move)}`
}

export function TrainScreen(props: Props) {
  const { t } = useI18n()
  const { session, path, side } = props
  const total = session.positions.length
  const remaining = remainingCount(session)
  const done = total - remaining
  /** The result of a move still belongs to the position it was played on. */
  const current = total - session.fresh.length + (props.isAsking || !props.outcome ? 1 : 0)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const correcting = props.isAsking && props.wrongMove != null && props.target != null

  return (
    <div className="session-screen">
      <header className="session-bar">
        <button
          type="button"
          className="session-icon-btn"
          aria-label={t({ en: 'Leave the session', fr: 'Quitter la session' })}
          title={t({ en: 'Leave the session', fr: 'Quitter la session' })}
          onClick={props.onQuit}
        >
          <X size={20} aria-hidden />
        </button>
        <div
          className="session-progress"
          role="progressbar"
          aria-label={t({ en: 'Session progress', fr: 'Progression de la session' })}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <div style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
        </div>
        <span className="session-count">
          {current <= total
            ? t({ en: '{n} of {total}', fr: '{n} sur {total}' }, { n: current, total })
            : t({ en: '{count} to replay', fr: '{count} à reprendre' }, { count: remaining })}
        </span>
        <button
          type="button"
          className="session-icon-btn"
          aria-label={t({ en: 'Board settings', fr: "Paramètres de l'échiquier" })}
          title={t({ en: 'Settings', fr: 'Paramètres' })}
          onClick={props.onOpenSettings}
        >
          <Settings size={20} aria-hidden />
        </button>
      </header>

      <main className="session-main">
        <div className={['session-board', props.shaking ? 'train-miss-shake' : ''].join(' ')}>{props.board}</div>

        <section className="session-side">
          <div className="session-who">
            <span>
              {side === 'white'
                ? t({ en: '{title}, you play White', fr: '{title}, vous jouez les Blancs' }, { title: props.title })
                : t({ en: '{title}, you play Black', fr: '{title}, vous jouez les Noirs' }, { title: props.title })}
            </span>
            {props.combo >= 3 ? (
              <span className="session-combo">
                <Flame size={16} aria-hidden />
                {t({ en: '{count} in a row', fr: "{count} d'affilée" }, { count: props.combo })}
              </span>
            ) : null}
          </div>

          <div className="session-prompt" aria-live="polite">
            <Prompt {...props} correcting={correcting} />
          </div>

          <div className="session-actions">
            {props.isAsking && props.target && !correcting && props.hintStep < 2 ? (
              <button type="button" className="session-btn" onClick={props.onHint}>
                <Lightbulb size={18} aria-hidden />
                {props.hintStep === 0
                  ? t({ en: 'Hint', fr: 'Indice' })
                  : t({ en: 'Another hint', fr: 'Autre indice' })}
              </button>
            ) : null}
            <button type="button" className="session-btn" disabled={props.busy} onClick={props.onSuspend}>
              <Pause size={18} aria-hidden />
              {t({ en: 'Suspend', fr: 'Suspendre' })}
            </button>
          </div>

          {path.length > 0 ? (
            <div className="session-path">
              <div className="session-path-head">
                <h2>{t({ en: 'How you get here', fr: 'Comment on arrive ici' })}</h2>
                <button type="button" className="session-link-btn" disabled={props.busy} onClick={props.onReplay}>
                  <RotateCcw size={16} aria-hidden />
                  {t({ en: 'Replay moves', fr: 'Rejouer les coups' })}
                </button>
              </div>
              <ol>
                {path.map((move, depth) => (
                  <li key={move.id}>
                    {moveNumberPrefix(depth, depth === 0)}
                    {formatMoveWithNag(move)}
                  </li>
                ))}
              </ol>
              {props.positionNote ? <p className="session-position-note">{props.positionNote}</p> : null}
            </div>
          ) : null}
        </section>
      </main>
    </div>
  )
}

function Prompt({
  session,
  side,
  path,
  isAsking,
  target,
  wrongMove,
  hintStep,
  answersLeft,
  answersFound,
  outcome,
  correcting,
}: Props & { correcting: boolean }) {
  const { t } = useI18n()
  const pieceNames: Record<string, string> = {
    N: t({ en: 'the knight', fr: 'le cavalier' }),
    B: t({ en: 'the bishop', fr: 'le fou' }),
    R: t({ en: 'the rook', fr: 'la tour' }),
    Q: t({ en: 'the queen', fr: 'la dame' }),
    K: t({ en: 'the king', fr: 'le roi' }),
    O: t({ en: 'the king', fr: 'le roi' }),
  }

  const comesBack = t({
    en: 'This position will come back at the end of the session.',
    fr: 'Cette position reviendra à la fin de la session.',
  })

  if (correcting && target) {
    const note = target.move.comment.trim()
    return (
      <>
        <h1>{t({ en: 'The right move is {move}', fr: 'Le bon coup est {move}' }, { move: moveLabel(target.move, path.length) })}</h1>
        <p>
          <strong className="session-wrong">
            {t(
              { en: 'You played {move}.', fr: 'Vous avez joué {move}.' },
              { move: `${moveNumberPrefix(path.length, true)}${wrongMove}` },
            )}
          </strong>{' '}
          {t(
            { en: 'Play {move} on the board to continue.', fr: "Jouez {move} sur l'échiquier pour continuer." },
            { move: target.move.notation },
          )}
          {isPending(session, path.at(-1)?.id ?? null) ? ` ${comesBack}` : ''}
        </p>
        {note ? (
          <div className="session-note">
            <strong>{t({ en: 'Your note', fr: 'Votre note' })}</strong>
            {note}
          </div>
        ) : null}
      </>
    )
  }

  if (isAsking) {
    const previous = path.at(-1)
    const position = previous?.id ?? null
    const opponentMove = previous ? moveLabel(previous, path.length - 1) : null
    const piece = target ? (pieceNames[target.move.notation[0]!] ?? t({ en: 'the pawn', fr: 'le pion' })) : ''
    return (
      <>
        <h1>{t({ en: 'Your move', fr: 'À vous de jouer' })}</h1>
        <p>
          {hintStep > 0 && target
            ? hintStep === 1
              ? t(
                  { en: 'Hint: {piece} on {from} moves.', fr: "Indice : c'est {piece} {from} qui bouge." },
                  { piece, from: target.from },
                )
              : t(
                  { en: 'Hint: {piece} on {from} goes to {to}.', fr: 'Indice : {piece} {from} va en {to}.' },
                  { piece, from: target.from, to: target.to },
                )
            : opponentMove == null
              ? t({ en: 'Play your first move on the board.', fr: "Jouez votre premier coup sur l'échiquier." })
              : side === 'white'
                ? t(
                    { en: 'Black has just played {move}. Play your move on the board.', fr: "Les Noirs viennent de jouer {move}. Jouez votre coup sur l'échiquier." },
                    { move: opponentMove },
                  )
                : t(
                    { en: 'White has just played {move}. Play your move on the board.', fr: "Les Blancs viennent de jouer {move}. Jouez votre coup sur l'échiquier." },
                    { move: opponentMove },
                  )}
          {hintStep > 0 && isPending(session, position)
            ? ` ${comesBack}`
            : ''}
        </p>
        {answersFound > 0 ? (
          <p>{t({ en: 'Well done, {count} more to find here.', fr: 'Bien vu, encore {count} à trouver ici.' }, { count: answersLeft })}</p>
        ) : answersLeft > 1 ? (
          <p>{t({ en: '{count} moves to find here.', fr: '{count} coups à trouver ici.' }, { count: answersLeft })}</p>
        ) : null}
      </>
    )
  }

  if (outcome) {
    const move = moveLabel(outcome.move, outcome.depth)
    return (
      <>
        <h1>
          {outcome.helped
            ? t({ en: '{move}, noted', fr: "{move}, c'est noté" }, { move })
            : t({ en: '{move} is the right move', fr: "{move}, c'est le bon coup" }, { move })}
        </h1>
        {outcome.comesBack ? (
          <p>
            {t({
              en: 'This position will come back at the end of the session, until you play it without help.',
              fr: "Cette position reviendra à la fin de la session, jusqu'à ce que vous la jouiez sans aide.",
            })}
          </p>
        ) : null}
      </>
    )
  }

  return <h1>{t({ en: 'Setting up the position', fr: 'La position se met en place' })}</h1>
}
