import { useCallback, useEffect, useRef, useState } from 'react'
import type { Key } from 'chessground/types'

import { listAllMoves } from '../../db/repertoireRepo'
import type { Side } from '../../db/schema'
import { fetchOpeningName, LICHESS_TOKEN } from '../../lib/lichessExplorer'
import { normalizeToUsefulPuzzleTag } from '../../lib/puzzleOpeningTags'
import { doesAnyPuzzleExistForOpeningTag, fetchPuzzlesByOpeningTags } from '../../lib/puzzleRepo'
import { preparePuzzle, type PuzzleDifficulty, type PuzzlePrepared } from '../../lib/puzzleUtils'
import { isSupabaseConfigured } from '../../lib/supabaseClient'
import { sideToTurn } from './buildHelpers'
import { persistPlayedPuzzleIds, readPlayedPuzzleIds } from './playbackSettings'
import { findOpeningTags, repertoireLines } from './puzzleOpenings'
import {
  createPuzzleSession,
  currentPuzzle,
  goToPuzzle,
  nextPuzzle,
  playPuzzleMove,
  revealPuzzleMove,
  type PuzzleSession,
} from './puzzleSession'

/** Openings the puzzles are taken from: a whole repertoire, or only what follows one of its moves. */
export type PuzzleScope = { repertoireId: string; side: Side; from: { moveId: string; label: string } | null }

export type PuzzleProblem =
  /** No Lichess token: the openings cannot be named. */
  | 'noLichess'
  | 'noCloud'
  | 'noMoves'
  | 'noOpening'
  | 'noPuzzle'
  | 'lichessFailed'
  | 'cloudFailed'

type PuzzleLoad =
  | { status: 'loading' }
  | { status: 'problem'; problem: PuzzleProblem }
  | { status: 'ready'; session: PuzzleSession }

const DIFFICULTY_STORAGE_KEY = 'chess-trainer:puzzle-difficulty:v1'
const SERIES_LENGTH = 32

function readDifficulty(): PuzzleDifficulty {
  try {
    const stored = window.localStorage.getItem(DIFFICULTY_STORAGE_KEY)
    return stored === 'easy' || stored === 'hard' ? stored : 'medium'
  } catch {
    return 'medium'
  }
}

const tagHasPuzzles = new Map<string, boolean>()

/** Nearest tag with puzzles: the known list first, then the database, one level up at a time. */
async function resolvePuzzleTag(tag: string): Promise<string | null> {
  const known = normalizeToUsefulPuzzleTag(tag)
  if (known) return known
  for (let current = tag; current; current = current.slice(0, Math.max(0, current.lastIndexOf('_')))) {
    let exists = tagHasPuzzles.get(current)
    if (exists === undefined) {
      exists = await doesAnyPuzzleExistForOpeningTag(current)
      tagHasPuzzles.set(current, exists)
    }
    if (exists) return current
  }
  return null
}

async function loadSeries(
  scope: PuzzleScope,
  difficulty: PuzzleDifficulty,
  playedIds: ReadonlySet<string>,
  signal: AbortSignal,
): Promise<PuzzlePrepared[] | PuzzleProblem> {
  const lines = repertoireLines(await listAllMoves(scope.repertoireId), scope.from?.moveId ?? null)
  if (lines.length === 0) return 'noMoves'
  if (!LICHESS_TOKEN) return 'noLichess'
  if (!isSupabaseConfigured()) return 'noCloud'

  let openingTags: string[]
  let cloudFailed = false
  try {
    openingTags = await findOpeningTags({
      lines,
      nameOf: (line) => fetchOpeningName(line, signal),
      toPuzzleTag: (tag) =>
        resolvePuzzleTag(tag).catch((e) => {
          cloudFailed = true
          throw e
        }),
    })
  } catch {
    return cloudFailed ? 'cloudFailed' : 'lichessFailed'
  }
  if (openingTags.length === 0) return 'noOpening'
  if (signal.aborted) return []

  try {
    const rows = await fetchPuzzlesByOpeningTags({ openingTags, difficulty, perTagLimit: 50, totalLimit: SERIES_LENGTH })
    const turn = sideToTurn(scope.side)
    const playable = rows.map(preparePuzzle).filter((p): p is PuzzlePrepared => p?.playerTurn === turn)
    const unseen = playable.filter((p) => !playedIds.has(p.id))
    if (playable.length === 0) return 'noPuzzle'
    return unseen.length > 0 ? unseen : playable
  } catch {
    return 'cloudFailed'
  }
}

/** The series stays open while other pages are shown; it is loaded the first time the page is opened. */
export function usePuzzles({ active, scope }: { active: boolean; scope: PuzzleScope | null }) {
  const [difficulty, setDifficultyState] = useState<PuzzleDifficulty>(readDifficulty)
  const [attempt, setAttempt] = useState(0)
  const [load, setLoad] = useState<PuzzleLoad>({ status: 'loading' })
  const loadedKeyRef = useRef<string | null>(null)
  const playedIdsRef = useRef<Set<string> | null>(null)

  const key = scope ? [scope.repertoireId, scope.from?.moveId ?? '', difficulty, attempt].join('|') : null

  useEffect(() => {
    if (!active || !scope || key == null || loadedKeyRef.current === key) return
    const controller = new AbortController()
    void (async () => {
      setLoad({ status: 'loading' })
      playedIdsRef.current ??= readPlayedPuzzleIds()
      const result = await loadSeries(scope, difficulty, playedIdsRef.current, controller.signal)
      if (controller.signal.aborted) return
      // A problem may be solved in the meantime (moves added, network back): it is checked again at the next visit.
      if (typeof result !== 'string') loadedKeyRef.current = key
      setLoad(
        typeof result === 'string'
          ? { status: 'problem', problem: result }
          : { status: 'ready', session: createPuzzleSession(result) },
      )
    })()
    return () => controller.abort()
    // `scope` is described by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key])

  const session = load.status === 'ready' ? load.session : null

  const update = useCallback(
    (next: PuzzleSession) => {
      if (!session) return
      const puzzle = currentPuzzle(session)
      if (puzzle && next.results[session.index] && playedIdsRef.current && !playedIdsRef.current.has(puzzle.id)) {
        playedIdsRef.current.add(puzzle.id)
        persistPlayedPuzzleIds(playedIdsRef.current)
      }
      setLoad({ status: 'ready', session: next })
    },
    [session],
  )

  const setDifficulty = (next: PuzzleDifficulty) => {
    setDifficultyState(next)
    try {
      window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }

  return {
    load,
    difficulty,
    setDifficulty,
    /** New series with the same settings. */
    reload: () => setAttempt((n) => n + 1),
    /** False for a wrong move. */
    play: (from: Key, to: Key): boolean => {
      if (!session) return false
      const { session: next, accepted } = playPuzzleMove(session, from, to)
      update(next)
      return accepted
    },
    reveal: () => session && update(revealPuzzleMove(session)),
    next: () => session && update(nextPuzzle(session)),
    goTo: (index: number) => session && update(goToPuzzle(session, index)),
  }
}

export type Puzzles = ReturnType<typeof usePuzzles>
