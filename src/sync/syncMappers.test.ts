import { describe, expect, it } from 'vitest'

import type { StoredMove } from '../db/schema'
import {
  mergeRemoteMoves,
  remoteToStoredMove,
  remoteToStoredRep,
  shouldPullRemoteOverLocal,
  sortMovesForUpsert,
  syncErrorMessage,
  ts,
} from './syncMappers'

describe('ts', () => {
  it('prefers updated_at over created_at', () => {
    expect(
      ts({
        created_at: '2020-01-01T00:00:00.000Z',
        updated_at: '2020-01-02T00:00:00.000Z',
      }),
    ).toBe(Date.parse('2020-01-02T00:00:00.000Z'))
  })
})

describe('remote mappers', () => {
  it('preserves local-only repertoire fields on pull', () => {
    const mapped = remoteToStoredRep(
      {
        id: 'r1',
        user_id: 'u1',
        title: 'Sicilian',
        side: 'black',
        created_at: '2020-01-01T00:00:00.000Z',
        updated_at: '2020-01-02T00:00:00.000Z',
      },
      {
        id: 'r1',
        title: 'old',
        side: 'black',
        createdAt: 1,
        updatedAt: 1,
        dirty: false,
        description: 'local note',
        trainStreak: 3,
        lastTrainDayKey: '2024-01-01',
        notificationsEnabled: true,
      },
    )
    expect(mapped.description).toBe('local note')
    expect(mapped.trainStreak).toBe(3)
    expect(mapped.dirty).toBe(false)
    expect(mapped.title).toBe('Sicilian')
  })

  it('maps move rows including main line flag', () => {
    const m = remoteToStoredMove({
      id: 'm1',
      repertoire_id: 'r1',
      parent_id: null,
      fen: 'fen',
      notation: 'e4',
      nag: '!',
      comment: null,
      eval: null,
      is_main_line: true,
      created_at: '2020-01-01T00:00:00.000Z',
    })
    expect(m.isMainLine).toBe(true)
    expect(m.comment).toBe('')
    expect(m.nag).toBe('!')
  })
})

describe('shouldPullRemoteOverLocal', () => {
  it('skips dirty locals and pulls when remote is newer', () => {
    expect(shouldPullRemoteOverLocal(undefined, 10)).toBe(true)
    expect(shouldPullRemoteOverLocal({ dirty: true, updatedAt: 1 }, 99)).toBe(false)
    expect(shouldPullRemoteOverLocal({ dirty: false, updatedAt: 5 }, 5)).toBe(true)
    expect(shouldPullRemoteOverLocal({ dirty: false, updatedAt: 10 }, 5)).toBe(false)
  })
})

describe('mergeRemoteMoves', () => {
  const move = (id: string, parentId: string | null, extra: Partial<StoredMove> = {}): StoredMove => ({
    id,
    repertoireId: 'r1',
    parentId,
    fen: `fen-${id}`,
    notation: id,
    comment: '',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: 1,
    dirty: false,
    ...extra,
  })
  const none = new Set<string>()
  const ids = (moves: StoredMove[]) => moves.map((m) => m.id)

  it('changes nothing when both sides are the same', () => {
    const moves = [move('e4', null), move('e5', 'e4')]
    const remote = moves.map((m) => ({ ...m, updatedAt: 99 }))
    expect(mergeRemoteMoves(moves, remote, none)).toEqual({ put: [], deleteIds: [] })
  })

  it('takes new, changed and deleted moves from the cloud', () => {
    const local = [move('e4', null), move('e5', 'e4'), move('c5', 'e4')]
    const remote = [move('e4', null), move('e5', 'e4', { comment: 'cloud' }), move('Nf3', 'e5')]
    const { put, deleteIds } = mergeRemoteMoves(local, remote, none)
    expect(ids(put)).toEqual(['e5', 'Nf3'])
    expect(put[0]!.comment).toBe('cloud')
    expect(deleteIds).toEqual(['c5'])
  })

  it('keeps unsent moves when the cloud copy is empty', () => {
    const local = [move('e4', null, { dirty: true }), move('e5', 'e4', { dirty: true })]
    expect(mergeRemoteMoves(local, [], none)).toEqual({ put: [], deleteIds: [] })
  })

  it('keeps an unsent edit over the cloud version', () => {
    const local = [move('e4', null, { comment: 'mine', dirty: true })]
    const remote = [move('e4', null, { comment: 'cloud' })]
    expect(mergeRemoteMoves(local, remote, none)).toEqual({ put: [], deleteIds: [] })
  })

  it('sends again the moves leading to an unsent move when the cloud no longer has them', () => {
    const local = [move('e4', null), move('e5', 'e4'), move('Nf3', 'e5', { dirty: true }), move('d4', null)]
    const { put, deleteIds } = mergeRemoteMoves(local, [], none)
    expect(put.map((m) => [m.id, m.dirty])).toEqual([
      ['e4', true],
      ['e5', true],
    ])
    expect(deleteIds).toEqual(['d4'])
  })

  it('does not bring back moves deleted here but not in the cloud yet', () => {
    const remote = [move('e4', null), move('e5', 'e4'), move('Nf3', 'e5'), move('c5', 'e4')]
    const { put, deleteIds } = mergeRemoteMoves([move('e4', null)], remote, new Set(['e5']))
    expect(ids(put)).toEqual(['c5'])
    expect(deleteIds).toEqual([])
  })
})

describe('syncErrorMessage', () => {
  it('reads the message of Supabase errors and of exceptions', () => {
    expect(syncErrorMessage({ code: 'PGRST204', message: "Could not find the 'is_main_line' column" })).toBe(
      "Could not find the 'is_main_line' column",
    )
    expect(syncErrorMessage(new Error('Failed to fetch'))).toBe('Failed to fetch')
    expect(syncErrorMessage('oops')).toBe('oops')
  })
})

describe('sortMovesForUpsert', () => {
  it('orders parents before children among dirty set', () => {
    const ordered = sortMovesForUpsert([
      { id: 'child', parentId: 'parent' },
      { id: 'parent', parentId: null },
      { id: 'grand', parentId: 'child' },
    ])
    expect(ordered.map((m) => m.id)).toEqual(['parent', 'child', 'grand'])
  })
})
