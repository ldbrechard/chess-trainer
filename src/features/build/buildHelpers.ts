import { Chess } from 'chess.js'
import type { Key } from 'chessground/types'
import { pickMainLineChild } from '../../chess/moveTree'
import type { Move, Side } from '../../db/schema'

export function sideToTurn(side: Side): 'w' | 'b' {
  return side === 'white' ? 'w' : 'b'
}

export function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

/** Chessground must revert the drag if the move is not applied (see Board `after`). */
export function rejectBoardMove(): never {
  const e = new Error('BOARD_MOVE_REJECTED')
  e.name = 'BoardMoveRejected'
  throw e
}

export function isBoardMoveRejected(e: unknown): boolean {
  return e instanceof Error && e.name === 'BoardMoveRejected'
}

/** Coups attendus pour la couleur répertoire à ce nœud (toutes les réponses ou ligne principale seule). */
export function expectedTrainReplies(children: Move[], mainLineOnly: boolean): Move[] {
  if (children.length === 0) return []
  if (mainLineOnly) {
    const main = pickMainLineChild(children)
    return main ? [main] : []
  }
  return children
}

/** Squares of a move written in SAN, or `null` when it cannot be played in this position. */
export function sanToMoveKeys(fen: string, san: string): { from: Key; to: Key } | null {
  const c = new Chess()
  try {
    c.load(fen)
    const move = c.move(san)
    return { from: move.from as Key, to: move.to as Key }
  } catch {
    return null
  }
}

export function computeTrainPositionsForRepertoire(side: Side, moves: Move[]): Array<string | null> {
  const byId = new Map<string, Move>()
  for (const m of moves) byId.set(m.id, m)

  const childrenByParent = new Map<string | null, Move[]>()
  for (const m of moves) {
    const key = m.parentId ?? null
    const list = childrenByParent.get(key)
    if (list) list.push(m)
    else childrenByParent.set(key, [m])
  }

  const out: Array<string | null> = []
  for (const parentId of childrenByParent.keys()) {
    const kids = childrenByParent.get(parentId) ?? []
    if (kids.length === 0) continue
    const fen = parentId == null ? new Chess().fen() : byId.get(parentId)?.fen
    if (!fen) continue
    const c = new Chess()
    try {
      c.load(fen)
    } catch {
      continue
    }
    if (c.turn() === sideToTurn(side)) out.push(parentId)
  }
  return out
}

/** The preferred move at each step, from the start. */
export function computeMainLine(moves: Move[]): Move[] {
  const childrenByParent = new Map<string | null, Move[]>()
  for (const m of moves) {
    const key = m.parentId ?? null
    const list = childrenByParent.get(key)
    if (list) list.push(m)
    else childrenByParent.set(key, [m])
  }
  const line: Move[] = []
  for (;;) {
    const main = pickMainLineChild(childrenByParent.get(line.at(-1)?.id ?? null) ?? [])
    if (!main) return line
    line.push(main)
  }
}

/** Most recent `lastTrainDayKey` first; repertoires without a train date sort last. */
export function compareRepertoiresByLastTrainDesc(
  a: { lastTrainDayKey?: string },
  b: { lastTrainDayKey?: string },
): number {
  const ak = a.lastTrainDayKey ?? ''
  const bk = b.lastTrainDayKey ?? ''
  if (!ak && !bk) return 0
  if (!ak) return 1
  if (!bk) return -1
  return bk.localeCompare(ak)
}

/** « 5... d6 6. O-O a6 »; stops at the first move that cannot be played from this position. */
export function pvUciToSanLine(fen: string, pvUci: readonly string[], maxMoves = Infinity): string {
  const c = new Chess()
  const out: string[] = []
  try {
    c.load(fen)
    for (const uci of pvUci.slice(0, maxMoves)) {
      const white = c.turn() === 'w'
      const number = c.moveNumber()
      const { san } = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
      out.push(white ? `${number}. ${san}` : out.length === 0 ? `${number}... ${san}` : san)
    }
  } catch {
    // chess.js throws on an illegal move: the line belongs to another position.
  }
  return out.join(' ')
}

export function lineToPgnMoves(moves: Move[]): string {
  if (moves.length === 0) return '*'
  const tokens: string[] = []
  for (let ply = 0; ply < moves.length; ply += 1) {
    const m = moves[ply]!
    if (ply % 2 === 0) tokens.push(`${Math.floor(ply / 2) + 1}.`)
    tokens.push(m.notation)
  }
  tokens.push('*')
  return tokens.join(' ')
}
