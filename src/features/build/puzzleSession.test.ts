import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'

import type { Move } from '../../db/schema'
import { preparePuzzle, type PuzzlePrepared } from '../../lib/puzzleUtils'
import { describeOpeningTags, findOpeningTags, repertoireLines } from './puzzleOpenings'
import { createPuzzleSession, currentPuzzle, goToPuzzle, nextPuzzle, playPuzzleMove, revealPuzzleMove } from './puzzleSession'

/** Légal's mate: after 5... Bh5, White plays 6. Nxe5 Bxd1 7. Bxf7+ Ke7 8. Nd5#. */
function legal(id: string): PuzzlePrepared {
  const c = new Chess()
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'd6', 'Nc3', 'Bg4', 'h3']) c.move(san)
  return preparePuzzle({ PuzzleId: id, FEN: c.fen(), Moves: 'g4h5 f3e5 h5d1 c4f7 e8e7 c3d5', Rating: 1620 })!
}

const start = () => createPuzzleSession([legal('a'), legal('b')])

describe('puzzle session', () => {
  it('starts after the move of the opponent', () => {
    expect(start()).toMatchObject({ phase: 'ask', lastMove: ['g4', 'h5'], results: {} })
    expect(currentPuzzle(start())).toMatchObject({ playerTurn: 'w', rating: 1620 })
  })

  it('plays the replies of the solution, then waits on the solved position', () => {
    const first = playPuzzleMove(start(), 'f3', 'e5')
    expect(first.accepted).toBe(true)
    let session = first.session
    expect(session).toMatchObject({ phase: 'ask', step: 2, lastMove: ['h5', 'd1'], results: {} })
    session = playPuzzleMove(session, 'c4', 'f7').session
    session = playPuzzleMove(session, 'c3', 'd5').session
    expect(session).toMatchObject({ phase: 'done', index: 0, results: { 0: 'pass' } })
    session = nextPuzzle(session)
    expect(session).toMatchObject({ phase: 'ask', index: 1, results: { 0: 'pass' } })
  })

  it('keeps a missed puzzle missed, even once solved', () => {
    const wrong = playPuzzleMove(start(), 'd2', 'd3')
    expect(wrong).toMatchObject({ accepted: false, session: { phase: 'wrong', wrongMove: 'd3', step: 0, results: { 0: 'fail' } } })
    const solved = [['f3', 'e5'], ['c4', 'f7'], ['c3', 'd5']] as const
    const end = solved.reduce((s, [from, to]) => playPuzzleMove(s, from, to).session, wrong.session)
    expect(end).toMatchObject({ phase: 'done', results: { 0: 'fail' } })
  })

  it('counts a solution shown, or a puzzle left, as missed', () => {
    expect(revealPuzzleMove(start())).toMatchObject({ phase: 'shown', results: { 0: 'fail' } })
    expect(nextPuzzle(start())).toMatchObject({ index: 1, results: { 0: 'fail' } })
  })

  it('goes back to the first puzzle never seen after an old one, without changing its result', () => {
    const solved = { ...start(), results: { 0: 'pass' as const }, index: 1, frontier: 1 }
    const again = goToPuzzle(solved, 0)
    expect(again).toMatchObject({ index: 0, phase: 'ask' })
    expect(nextPuzzle(again)).toMatchObject({ index: 1, results: { 0: 'pass' } })
  })

  it('ends after the last puzzle', () => {
    const end = nextPuzzle(nextPuzzle(start()))
    expect(end.index).toBe(2)
    expect(currentPuzzle(end)).toBeNull()
  })

  it('accepts another mate, and a promotion to the piece of the solution', () => {
    const mate = preparePuzzle({ PuzzleId: 'm', FEN: '6k1/5ppp/8/8/8/8/8/KQ1R3r b - - 0 1', Moves: 'h1h6 d1d8', Rating: 600 })!
    expect(playPuzzleMove(createPuzzleSession([mate]), 'b1', 'b8').session).toMatchObject({ phase: 'done', results: { 0: 'pass' } })
    const knight = preparePuzzle({ PuzzleId: 'k', FEN: '8/1P5k/8/8/8/8/K7/7r b - - 0 1', Moves: 'h7g7 b7b8n', Rating: 600 })!
    expect(playPuzzleMove(createPuzzleSession([knight]), 'b7', 'b8').session.fen).toMatch(/^1N/)
  })
})

describe('openings of a repertoire', () => {
  const move = (id: string, parentId: string | null): Move => ({ id, parentId, repertoireId: 'r', fen: '', notation: id, comment: '' })
  const moves = [move('e4', null), move('e5', 'e4'), move('Nf3', 'e5'), move('c5', 'e4'), move('c3', 'c5'), move('d4', null)]

  it('follows every line, or only those of a variation', () => {
    const ids = (from: string | null) => repertoireLines(moves, from).map((line) => line.map((m) => m.id).join(' '))
    expect(ids(null).sort()).toEqual(['d4', 'e4 c5 c3', 'e4 e5 Nf3'])
    expect(ids('c5')).toEqual(['e4 c5 c3'])
  })

  it('asks for one name per line and puts the most frequent opening first', async () => {
    const asked: string[] = []
    const tags = await findOpeningTags({
      lines: repertoireLines(moves, null),
      nameOf: async (uci) => {
        asked.push(uci.join(' '))
        return uci[0] === 'e2e4' ? "King's Pawn Game" : uci[0] === 'd2d4' ? "Queen's Pawn Game" : null
      },
      toPuzzleTag: async (tag) => tag,
    })
    expect(asked.sort()).toEqual(['d2d4', 'e2e4 c7c5 c2c3', 'e2e4 e7e5 g1f3'])
    expect(tags).toEqual(['Kings_Pawn_Game', 'Queens_Pawn_Game'])
  })

  it('writes the tags of a puzzle in plain words', () => {
    expect(describeOpeningTags('Italian_Game Italian_Game_Classical_Variation')).toBe('Italian Game, Classical Variation')
    expect(describeOpeningTags('Caro-Kann_Defense')).toBe('Caro-Kann Defense')
    expect(describeOpeningTags('')).toBe('')
  })
})
