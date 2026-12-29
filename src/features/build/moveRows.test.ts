import { describe, expect, it } from 'vitest'

import { buildMoveForest } from '../../chess/moveTree'
import type { Move } from '../../db/schema'
import { buildMoveRows, continuation, countMoves, reviewStart, type MoveRow } from './moveRows'
import { formatMoveWithNag, numberedLine } from './notation'

/** « e4 > e5 » : e5 is played after e4. The first child given is the main line. */
function tree(...links: string[]): Move[] {
  return links.map((link, i) => {
    const [parentId, id] = link.includes('>') ? link.split('>') : [null, link]
    return {
      id: id!,
      repertoireId: 'r',
      parentId: parentId ?? null,
      fen: '',
      notation: id!,
      comment: '',
      createdAt: new Date(2026, 0, 1, 0, 0, i).toISOString(),
    }
  })
}

const show = (rows: MoveRow[]) =>
  rows.map((row) =>
    row.kind === 'moves'
      ? `${row.number}. ${row.white?.notation ?? '…'} ${row.black?.notation ?? ''}`.trim()
      : `${'-'.repeat(row.depth)}(${row.node.move.notation}${row.canMoveUp ? ' ↑' : ''})`,
  )

describe('buildMoveRows', () => {
  it('puts both players on one row, and the variations under the move they replace', () => {
    const moves = tree('e4', 'e4>e5', 'e4>c5', 'e4>e6', 'e5>Nf3', 'Nf3>Nc6', 'c5>c3')
    expect(show(buildMoveRows(buildMoveForest(moves)))).toEqual(['1. e4 e5', '-(c5)', '-(e6 ↑)', '2. Nf3 Nc6'])
  })

  it('starts a new row for Black after variations of the White move', () => {
    const moves = tree('e4', 'd4', 'e4>e5', 'e5>Nf3')
    expect(show(buildMoveRows(buildMoveForest(moves)))).toEqual(['1. e4', '(d4)', '1. … e5', '2. Nf3'])
  })

  it('numbers a variation that starts with a Black move', () => {
    const [root] = buildMoveForest(tree('e4', 'e4>e5', 'e4>c5', 'c5>Nf3', 'Nf3>d6'))
    const sicilian = root!.children[1]!
    expect(show(buildMoveRows([sicilian], 1))).toEqual(['1. … c5', '2. Nf3 d6'])
    expect(numberedLine(continuation(sicilian, 2), 2)).toBe('2. Nf3 d6')
    expect(countMoves(sicilian)).toBe(3)
  })

  it('has no row for an empty repertoire', () => {
    expect(buildMoveRows([])).toEqual([])
  })
})

describe('reviewStart', () => {
  // White plays e4, Nf3 and Bc4 on the main line, c3 against the Sicilian.
  const moves = tree('e4', 'e4>e5', 'e4>c5', 'e5>Nf3', 'Nf3>Nc6', 'Nc6>Bc4', 'c5>c3')
  const byId = new Map(moves.map((m) => [m.id, m]))
  const positions = [null, 'e5', 'Nc6', 'c5']

  it('is the selected move while something is left to know after it', () => {
    expect(reviewStart(null, byId, positions)).toBeNull()
    expect(reviewStart('e4', byId, positions)).toBe('e4')
    expect(reviewStart('Nf3', byId, positions)).toBe('Nf3')
  })

  it('is the start of the variation at the end of a line', () => {
    expect(reviewStart('Bc4', byId, positions)).toBe('e5')
    expect(reviewStart('c3', byId, positions)).toBe('c5')
  })
})

describe('formatMoveWithNag', () => {
  it('writes the signs of an imported PGN', () => {
    expect(formatMoveWithNag({ notation: 'Nf3', nag: '$1' })).toBe('Nf3!')
    expect(formatMoveWithNag({ notation: 'Nf3', nag: '$5 $14' })).toBe('Nf3 !?+=')
    expect(formatMoveWithNag({ notation: 'Nf3', nag: '' })).toBe('Nf3')
  })
})
