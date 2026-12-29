import { describe, expect, it } from 'vitest'

import { formatEval, parseEngineLines, verdict, whiteShare } from './engineEval'

const output = [
  'info string NNUE evaluation using nn',
  'info depth 11 seldepth 14 multipv 1 score cp 20 nodes 10 pv e7e5 g1f3',
  'info depth 12 seldepth 15 multipv 1 score cp -31 nodes 20 pv c7c5 g1f3 d7d6',
  'info depth 12 seldepth 15 multipv 2 score cp -35 nodes 20 pv e7e5 g1f3',
  'info depth 13 currmove e7e6 currmovenumber 3',
  'bestmove c7c5 ponder g1f3',
].join('\n')

describe('engine output', () => {
  it('keeps the last score of each line, seen from the White side', () => {
    expect(parseEngineLines(output, 'b')).toEqual([
      { cp: 31, depth: 12, pvUci: ['c7c5', 'g1f3', 'd7d6'] },
      { cp: 35, depth: 12, pvUci: ['e7e5', 'g1f3'] },
    ])
    expect(parseEngineLines(output, 'w')[0]!.cp).toBe(-31)
  })

  it('reads a mate, and a position without any move', () => {
    expect(parseEngineLines('info depth 5 score mate 2 pv h5f7', 'b')[0]).toMatchObject({ mate: -2 })
    expect(parseEngineLines('info depth 0 score cp 0\nbestmove (none)', 'b')).toEqual([{ cp: 0, depth: 0 }])
    expect(parseEngineLines('bestmove (none)', 'w')).toEqual([])
  })
})

describe('evaluation', () => {
  it('is written with a sign and the decimal mark of the language', () => {
    expect(formatEval({ cp: 24 }, 'fr')).toBe('+0,2')
    expect(formatEval({ cp: -310 }, 'en')).toBe('-3.1')
    expect(formatEval({ mate: -3 }, 'fr')).toBe('#-3')
    expect(formatEval(null, 'fr')).toBe('—')
  })

  it('tells who is better', () => {
    expect(verdict({ cp: -20 })).toMatchObject({ kind: 'equal' })
    expect(verdict({ cp: 90 })).toEqual({ kind: 'slight', side: 'white' })
    expect(verdict({ cp: -900 })).toEqual({ kind: 'winning', side: 'black' })
    expect(verdict({ mate: -2 })).toEqual({ kind: 'mate', side: 'black' })
    expect(whiteShare({ cp: 0 })).toBe(50)
    expect(whiteShare({ mate: -2 })).toBe(5)
  })
})
