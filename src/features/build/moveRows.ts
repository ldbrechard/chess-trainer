import type { MoveForest, MoveNode } from '../../chess/moveTree'
import type { Move } from '../../db/schema'

export type MoveRow =
  | { kind: 'moves'; number: number; white: Move | null; black: Move | null }
  | {
      kind: 'variation'
      node: MoveNode
      /** Moves played before the variation starts. */
      depth: number
      /** Another variation of the same move is listed before this one. */
      canMoveUp: boolean
    }

/** A line move by move, White and Black on the same row, with the variations under the move they replace. */
export function buildMoveRows(forest: MoveForest, depth = 0): MoveRow[] {
  const rows: MoveRow[] = []
  let open: Extract<MoveRow, { kind: 'moves' }> | null = null
  for (let siblings = forest; siblings.length > 0; siblings = siblings[0]!.children, depth += 1) {
    const [main, ...others] = siblings
    if (depth % 2 === 1 && open) {
      open.black = main!.move
    } else {
      const white = depth % 2 === 0
      open = {
        kind: 'moves',
        number: Math.floor(depth / 2) + 1,
        white: white ? main!.move : null,
        black: white ? null : main!.move,
      }
      rows.push(open)
    }
    others.forEach((node, i) => rows.push({ kind: 'variation', node, depth, canMoveUp: i > 0 }))
    if (depth % 2 === 1 || others.length > 0) open = null
  }
  return rows
}

export function countMoves(node: MoveNode): number {
  return node.children.reduce((sum, child) => sum + countMoves(child), 1)
}

/** What follows the first move of a variation, along its main line. */
export function continuation(node: MoveNode, length: number): Move[] {
  const out: Move[] = []
  for (let next = node.children[0]; next && out.length < length; next = next.children[0]) out.push(next.move)
  return out
}

/** Positions met from a move on; all of them from the start (`null`). */
export function positionsFrom(
  rootId: string | null,
  moves: ReadonlyMap<string, Move>,
  positions: readonly (string | null)[],
): (string | null)[] {
  if (rootId == null) return [...positions]
  return positions.filter((position) => {
    for (let id = position; id != null; id = moves.get(id)?.parentId ?? null) if (id === rootId) return true
    return false
  })
}

/**
 * Where « review this variation » starts: the selected move, or the start of its variation when nothing is left to
 * know after it.
 */
export function reviewStart(
  selectedId: string | null,
  moves: ReadonlyMap<string, Move>,
  positions: readonly (string | null)[],
): string | null {
  const siblingCounts = new Map<string | null, number>()
  for (const { parentId } of moves.values()) siblingCounts.set(parentId ?? null, (siblingCounts.get(parentId ?? null) ?? 0) + 1)
  let id = selectedId
  let climbed = false
  while (id != null) {
    const parentId = moves.get(id)?.parentId ?? null
    const startsVariation = parentId == null || siblingCounts.get(parentId)! > 1
    if ((!climbed || startsVariation) && positionsFrom(id, moves, positions).length > 0) return id
    id = parentId
    climbed = true
  }
  return null
}
