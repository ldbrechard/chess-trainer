import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { Chess } from 'chess.js'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'

import { Board } from '../../../components/Board'
import { computeDests } from '../../../chess/computeDests'
import { useI18n } from '../../../i18n'
import { uciToMoveKeys, type PuzzleDifficulty, type PuzzlePrepared } from '../../../lib/puzzleUtils'
import { useAppSync } from '../../../sync/useAppSync'
import { pvUciToSanLine, rejectBoardMove } from '../buildHelpers'
import { describeOpeningTags } from '../puzzleOpenings'
import { currentPuzzle, type PuzzleSession } from '../puzzleSession'
import type { RepertoireDay } from '../todayPlan'
import type { PuzzleProblem, Puzzles, PuzzleScope } from '../usePuzzles'

const NO_DESTS = new Map<Key, Key[]>()
const NO_SHAPES: DrawShape[] = []

type Props = {
  puzzles: Puzzles
  scope: PuzzleScope | null
  /** `null` while the database is being read. */
  repertoires: readonly RepertoireDay[] | null
  phone: boolean
  /** A whole repertoire. */
  onChooseRepertoire: (repertoireId: string) => void
  onShowRepertoires: () => void
}

export function PuzzlesScreen(props: Props) {
  const { puzzles, scope, repertoires, phone } = props
  const { t } = useI18n()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { load, difficulty } = puzzles

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  const levels: Record<PuzzleDifficulty, string> = {
    easy: t({ en: 'Easy', fr: 'Facile' }),
    medium: t({ en: 'Medium', fr: 'Moyen' }),
    hard: t({ en: 'Hard', fr: 'Difficile' }),
  }
  const title = repertoires?.find((r) => r.id === scope?.repertoireId)?.title ?? ''
  const session = load.status === 'ready' ? load.session : null
  const puzzle = session ? currentPuzzle(session) : null

  const settings = scope ? (
    <div className="puzzle-settings">
      <label htmlFor="puzzle-repertoire">{t({ en: 'Openings from', fr: 'Ouvertures de' })}</label>
      <div className="select">
        <select
          id="puzzle-repertoire"
          value={scope.from ? 'variation' : scope.repertoireId}
          onChange={(e) => {
            if (e.target.value !== 'variation') props.onChooseRepertoire(e.target.value)
          }}
        >
          {scope.from ? (
            <option value="variation">{t({ en: '{title}, from {move}', fr: '{title}, depuis {move}' }, { title, move: scope.from.label })}</option>
          ) : null}
          {repertoires
            ?.filter((r) => r.moveCount > 0)
            .map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
        </select>
        <ChevronDown size={18} aria-hidden />
      </div>
      <div className="chips" role="group" aria-label={t({ en: 'Difficulty', fr: 'Difficulté' })}>
        {(Object.keys(levels) as PuzzleDifficulty[]).map((level) => (
          <button key={level} type="button" aria-pressed={difficulty === level} onClick={() => puzzles.setDifficulty(level)}>
            {levels[level]}
          </button>
        ))}
      </div>
    </div>
  ) : null

  let content: ReactNode
  if (!scope) {
    content = repertoires ? (
      <Message
        title={t({ en: 'Puzzles come from your openings', fr: 'Les puzzles viennent de vos ouvertures' })}
        text={t({ en: 'Add moves to a repertoire first.', fr: "Ajoutez d'abord des coups à un répertoire." })}
        action={{ label: t({ en: 'See the repertoires', fr: 'Voir les répertoires' }), run: props.onShowRepertoires }}
      />
    ) : null
  } else if (load.status === 'loading') {
    content = <Message title={t({ en: 'Looking for puzzles…', fr: 'Recherche de puzzles…' })} />
  } else if (load.status === 'problem') {
    content = <Problem problem={load.problem} onRetry={puzzles.reload} />
  } else if (session && !puzzle) {
    content = (
      <Message
        title={t({ en: 'Series finished', fr: 'Série terminée' })}
        action={{ label: t({ en: 'New series', fr: 'Nouvelle série' }), run: puzzles.reload }}
      />
    )
  }

  return (
    <main className={phone ? 'session-screen puzzles-phone' : 'session-screen page puzzles'}>
      {phone ? (
        <>
          <header className="page-head">
            <h1>Puzzles</h1>
            {scope ? (
              <button type="button" className="session-btn" aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
                <span>{t({ en: '{title}, {level}', fr: '{title}, {level}' }, { title, level: levels[difficulty].toLowerCase() })}</span>
                <ChevronDown size={18} aria-hidden />
              </button>
            ) : null}
          </header>
          {settingsOpen ? settings : null}
        </>
      ) : (
        <h1 className="sr-only">Puzzles</h1>
      )}
      <PuzzleBoard session={session} puzzle={puzzle} side={scope?.side ?? 'white'} phone={phone} onMove={puzzles.play} />
      <div className="puzzle-side">
        {content ?? (session && puzzle ? <Question session={session} puzzle={puzzle} puzzles={puzzles} /> : null)}
        {session ? <Results session={session} onOpen={puzzles.goTo} /> : null}
        {phone ? null : settings}
      </div>
    </main>
  )
}

function PuzzleBoard({
  session,
  puzzle,
  side,
  phone,
  onMove,
}: {
  session: PuzzleSession | null
  puzzle: PuzzlePrepared | null
  side: 'white' | 'black'
  phone: boolean
  onMove: Puzzles['play']
}) {
  const fen = session?.fen ?? new Chess().fen()
  const canPlay = puzzle != null && session?.phase !== 'done'
  const dests = useMemo(() => (canPlay ? computeDests(new Chess(fen)) : NO_DESTS), [canPlay, fen])
  const solution = session?.phase === 'shown' ? puzzle?.solutionUci[session.step] : undefined
  const shapes = useMemo((): DrawShape[] => {
    const keys = solution ? uciToMoveKeys(solution) : null
    return keys ? [{ orig: keys.from, dest: keys.to, brush: 'sessionRight' }] : NO_SHAPES
  }, [solution])
  return (
    <div className={puzzle ? 'session-board' : 'session-board is-idle'}>
      <Board
        fen={fen}
        dests={dests}
        turnColor={fen.split(' ')[1] === 'b' ? 'black' : 'white'}
        orientation={side}
        lastMove={session?.lastMove}
        drawableVisible
        annotationAutoShapes={shapes}
        touchMoveMode={phone}
        onMove={(from, to) => {
          if (!onMove(from, to)) rejectBoardMove()
        }}
      />
    </div>
  )
}

function Question({ session, puzzle, puzzles }: { session: PuzzleSession; puzzle: PuzzlePrepared; puzzles: Puzzles }) {
  const { t, language } = useI18n()
  const { phase, step, fen, index } = session
  const missed = session.results[index] === 'fail'
  const opening = describeOpeningTags(puzzle.openingTags)
  const rating = puzzle.rating.toLocaleString(language)
  const context = [
    puzzle.playerTurn === 'w' ? t({ en: 'You play White.', fr: 'Vous jouez les Blancs.' }) : t({ en: 'You play Black.', fr: 'Vous jouez les Noirs.' }),
    opening
      ? t({ en: '{opening}, rated {rating}.', fr: '{opening}, Elo {rating}.' }, { opening, rating })
      : t({ en: 'Rated {rating}.', fr: 'Elo {rating}.' }, { rating }),
  ].join(' ')
  const expected = puzzle.solutionUci[step]
  const nextMove = expected ? pvUciToSanLine(fen, [expected]) : ''
  const solution = pvUciToSanLine(puzzle.presentedFen, puzzle.solutionUci)
  const firstMove = pvUciToSanLine(puzzle.presentedFen, puzzle.solutionUci, 1)

  let title: string
  let text: string
  if (phase === 'done') {
    title = missed ? t({ en: '{move} was the move', fr: "C'était {move}" }, { move: firstMove }) : t({ en: '{move}, well seen', fr: '{move}, bien vu' }, { move: firstMove })
    text =
      puzzle.solutionUci.length > 1
        ? t({ en: 'The whole line: {line}.', fr: 'La suite complète : {line}.' }, { line: solution })
        : context
  } else if (phase === 'shown') {
    title = t({ en: 'The solution is {move}', fr: 'La solution est {move}' }, { move: nextMove })
    text =
      step + 1 < puzzle.solutionUci.length
        ? t({ en: 'Play it to see what follows, or go to the next puzzle.', fr: 'Jouez-le pour voir la suite, ou passez au puzzle suivant.' })
        : t({ en: 'Play it on the board, or go to the next puzzle.', fr: "Jouez-le sur l'échiquier, ou passez au puzzle suivant." })
  } else if (phase === 'wrong') {
    title = t({ en: '{move} is not the best move', fr: "{move} n'est pas le meilleur coup" }, { move: session.wrongMove ?? '' })
    text = t({ en: 'Try something else, or show the move.', fr: 'Essayez autre chose, ou montrez le coup.' })
  } else {
    title = step === 0 ? t({ en: 'Find the best move', fr: 'Trouvez le meilleur coup' }) : t({ en: 'Good, and now?', fr: 'Bien vu, et maintenant ?' })
    text =
      step === 0
        ? context
        : t({ en: 'The opponent answered. Find the next move.', fr: "L'adversaire a répondu. Trouvez le coup suivant." })
  }

  const settled = phase === 'done' || phase === 'shown'
  return (
    <>
      <div className="session-prompt" aria-live="polite">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div className="session-actions">
        {settled ? null : (
          <button type="button" className="session-btn" onClick={puzzles.reveal}>
            {t({ en: 'Show the move', fr: 'Montrer le coup' })}
          </button>
        )}
        <button type="button" className={settled ? 'session-btn is-primary' : 'session-btn'} onClick={puzzles.next}>
          {t({ en: 'Next puzzle', fr: 'Puzzle suivant' })}
        </button>
      </div>
    </>
  )
}

function Results({ session, onOpen }: { session: PuzzleSession; onOpen: (index: number) => void }) {
  const { t } = useI18n()
  const results = Object.entries(session.results).map(([index, result]) => ({ index: Number(index), result }))
  if (results.length === 0) return null
  const passed = results.filter((r) => r.result === 'pass').length
  return (
    <section className="puzzle-results">
      <h2>
        {t(
          passed < 2
            ? { en: 'This session: {passed} solved out of {total}', fr: 'Cette session : {passed} réussi sur {total}' }
            : { en: 'This session: {passed} solved out of {total}', fr: 'Cette session : {passed} réussis sur {total}' },
          { passed, total: results.length },
        )}
      </h2>
      <ul>
        {results.map(({ index, result }) => (
          <li key={index}>
            <button
              type="button"
              className={result === 'pass' ? 'is-pass' : 'is-fail'}
              aria-current={index === session.index ? 'true' : undefined}
              aria-label={
                result === 'pass'
                  ? t({ en: 'Puzzle {n}, solved. See it again', fr: 'Puzzle {n}, réussi. Le revoir' }, { n: index + 1 })
                  : t({ en: 'Puzzle {n}, missed. See it again', fr: 'Puzzle {n}, raté. Le revoir' }, { n: index + 1 })
              }
              onClick={() => onOpen(index)}
            >
              {result === 'pass' ? <Check size={18} aria-hidden /> : <X size={18} aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Message({ title, text, action }: { title: string; text?: string; action?: { label: string; run: () => void } }) {
  return (
    <>
      <div className="session-prompt" role="status">
        <h2>{title}</h2>
        {text ? <p>{text}</p> : null}
      </div>
      {action ? (
        <div className="session-actions">
          <button type="button" className="session-btn is-primary" onClick={action.run}>
            {action.label}
          </button>
        </div>
      ) : null}
    </>
  )
}

function Problem({ problem, onRetry }: { problem: PuzzleProblem; onRetry: () => void }) {
  const { t } = useI18n()
  const { session, openAuthModal } = useAppSync()
  const retry = { label: t({ en: 'Try again', fr: 'Réessayer' }), run: onRetry }
  switch (problem) {
    case 'noMoves':
      return (
        <Message
          title={t({ en: 'This repertoire has no moves', fr: "Ce répertoire n'a pas de coups" })}
          text={t({ en: 'Choose another one, or add moves to it.', fr: 'Choisissez-en un autre, ou ajoutez-y des coups.' })}
        />
      )
    case 'noLichess':
      return (
        <Message
          title={t({ en: 'Lichess is not connected', fr: "Lichess n'est pas relié" })}
          text={t({
            en: 'The app asks Lichess for the names of your openings. It needs a token: VITE_LICHESS_TOKEN in the .env file.',
            fr: "L'app demande à Lichess le nom de vos ouvertures. Il lui faut un jeton : VITE_LICHESS_TOKEN dans le fichier .env.",
          })}
        />
      )
    case 'noCloud':
      return (
        <Message
          title={t({ en: 'Puzzles are not available', fr: 'Les puzzles ne sont pas disponibles' })}
          text={t({
            en: 'They are stored in the cloud, which is not set up in this version of the app.',
            fr: "Ils sont stockés dans le cloud, qui n'est pas configuré dans cette version de l'app.",
          })}
        />
      )
    case 'noOpening':
      return (
        <Message
          title={t({ en: 'No known opening here', fr: 'Aucune ouverture reconnue' })}
          text={t({
            en: 'Lichess has no name for these moves. Choose another repertoire.',
            fr: 'Lichess ne donne pas de nom à ces coups. Choisissez un autre répertoire.',
          })}
        />
      )
    case 'noPuzzle':
      return session === null ? (
        <Message
          title={t({ en: 'No puzzle found', fr: 'Aucun puzzle trouvé' })}
          text={t({ en: 'Puzzles are in the cloud: sign in to get them.', fr: 'Les puzzles sont dans le cloud : connectez-vous pour les obtenir.' })}
          action={{ label: t({ en: 'Sign in', fr: 'Se connecter' }), run: openAuthModal }}
        />
      ) : (
        <Message
          title={t({ en: 'No puzzle found', fr: 'Aucun puzzle trouvé' })}
          text={t({ en: 'Choose another difficulty or another repertoire.', fr: 'Choisissez une autre difficulté ou un autre répertoire.' })}
        />
      )
    case 'lichessFailed':
      return (
        <Message
          title={t({ en: 'Lichess does not answer', fr: 'Lichess ne répond pas' })}
          text={t({
            en: 'The app needs it to recognise your openings. Try again in a minute.',
            fr: "L'app en a besoin pour reconnaître vos ouvertures. Réessayez dans une minute.",
          })}
          action={retry}
        />
      )
    case 'cloudFailed':
      return (
        <Message
          title={t({ en: 'The puzzles did not load', fr: "Les puzzles n'ont pas pu être chargés" })}
          text={t({ en: 'Check your connection, then try again.', fr: 'Vérifiez votre connexion, puis réessayez.' })}
          action={retry}
        />
      )
  }
}
