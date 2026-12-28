import { describe, expect, it } from 'vitest'

import { firstTryRate } from './trainStatsRepo'

describe('firstTryRate', () => {
  it('counts the positions known on the first attempt', () => {
    expect(firstTryRate({ totalPositions: 4, failed: 1 })).toBe(0.75)
    expect(firstTryRate({ totalPositions: 3, failed: 3 })).toBe(0)
  })

  it('ignores empty runs', () => {
    expect(firstTryRate({ totalPositions: 0, failed: 0 })).toBeNull()
  })
})
