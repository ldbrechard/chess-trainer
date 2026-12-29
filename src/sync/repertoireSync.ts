import type { Table } from 'dexie'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/schema'
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient'
import {
  mergeRemoteMoves,
  remoteToStoredMove,
  remoteToStoredRep,
  shouldPullRemoteOverLocal,
  sortMovesForUpsert,
  syncErrorMessage,
  ts,
  type MoveRow,
  type RepRow,
} from './syncMappers'

/** `pulledIds`: repertoires that this sync changed on this device, even when it failed afterwards. */
export type SyncEvent = { state: 'running' } | { state: 'done'; error: string | null; pulledIds: string[] }

const listeners = new Set<(event: SyncEvent) => void>()

/** Reports every sync, including the ones started by an edit. Nothing is reported when signed out or offline. */
export function subscribeRepertoireSync(listener: (event: SyncEvent) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify(event: SyncEvent): void {
  for (const listener of listeners) listener(event)
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null

export function scheduleRepertoireSync(): void {
  if (!isSupabaseConfigured()) return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void runRepertoireSync()
  }, 900)
}

/** All the moves of a repertoire: Supabase caps the number of rows per request. */
async function fetchRemoteMoves(supabase: SupabaseClient, repertoireId: string): Promise<MoveRow[]> {
  const rows: MoveRow[] = []
  for (;;) {
    const { data, error, count } = await supabase
      .from('moves')
      .select('*', { count: 'exact' })
      .eq('repertoire_id', repertoireId)
      .order('id', { ascending: true })
      .range(rows.length, rows.length + 999)
    if (error) throw error
    rows.push(...((data ?? []) as MoveRow[]))
    if (!data?.length || rows.length >= (count ?? 0)) return rows
  }
}

async function pullRemoteIntoDexie(supabase: SupabaseClient, pulledIds: string[]): Promise<void> {
  const { data, error } = await supabase.from('repertoires').select('*').order('created_at', { ascending: false })
  if (error) throw error

  for (const row of (data ?? []) as RepRow[]) {
    const before = await db.repertoires.get(row.id)
    if (!shouldPullRemoteOverLocal(before, ts(row))) continue
    const remoteMoves = (await fetchRemoteMoves(supabase, row.id)).map(remoteToStoredMove)

    const changed = await db.transaction('rw', db.repertoires, db.moves, db.pendingDeleteSubtrees, async () => {
      // Read again: the repertoire may have been edited or deleted here while its moves were loading.
      const local = await db.repertoires.get(row.id)
      if ((before && !local) || !shouldPullRemoteOverLocal(local, ts(row))) return false
      const deletedRootIds = new Set<string>()
      for (const op of await db.pendingDeleteSubtrees.where('repertoireId').equals(row.id).toArray()) {
        if (op.rootMoveId == null) return false
        deletedRootIds.add(op.rootMoveId)
      }

      const localMoves = await db.moves.where('repertoireId').equals(row.id).toArray()
      const { put, deleteIds } = mergeRemoteMoves(localMoves, remoteMoves, deletedRootIds)
      const next = remoteToStoredRep(row, local)
      // Unsent moves will be sent below: other devices only look at repertoires whose date has changed.
      next.dirty = localMoves.some((m) => m.dirty)
      await db.repertoires.put(next)
      await db.moves.bulkDelete(deleteIds)
      await db.moves.bulkPut(put)
      return !local || local.title !== next.title || local.side !== next.side || put.length + deleteIds.length > 0
    })
    if (changed) pulledIds.push(row.id)
  }
}

/** An edit made while the row was being sent stays marked as unsent. */
async function markSent<T extends { id: string; updatedAt: number; dirty: boolean }>(
  table: Table<T, string>,
  sent: T,
): Promise<void> {
  await table
    .where('id')
    .equals(sent.id)
    .modify((row) => {
      if (row.updatedAt !== sent.updatedAt) return
      row.dirty = false
      row.updatedAt = Date.now()
    })
}

async function pushDirtyToRemote(supabase: SupabaseClient, userId: string): Promise<void> {
  const nowIso = new Date().toISOString()

  const dirtyReps = await db.repertoires.filter((r) => r.dirty === true).toArray()
  for (const r of dirtyReps) {
    const { error } = await supabase.from('repertoires').upsert(
      {
        id: r.id,
        user_id: userId,
        title: r.title,
        side: r.side,
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    )
    if (error) throw error
    await markSent(db.repertoires, r)
  }

  const dirtyMoves = await db.moves.filter((m) => m.dirty === true).toArray()
  const ordered = sortMovesForUpsert(dirtyMoves)
  for (const m of ordered) {
    const nag = m.nag?.trim() ? m.nag.trim() : null
    const { error } = await supabase.from('moves').upsert(
      {
        id: m.id,
        repertoire_id: m.repertoireId,
        parent_id: m.parentId,
        fen: m.fen,
        notation: m.notation,
        nag,
        comment: m.comment ?? '',
        eval: m.eval ?? null,
        is_main_line: m.isMainLine === true,
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    )
    if (error) throw error
    await markSent(db.moves, m)
  }
}

async function flushPendingDeletes(supabase: SupabaseClient, userId: string): Promise<void> {
  let failure: unknown = null
  for (const op of await db.pendingDeleteSubtrees.toArray()) {
    if (op.id == null) continue
    const { error } =
      op.rootMoveId == null
        ? await supabase.from('repertoires').delete().eq('id', op.repertoireId).eq('user_id', userId)
        : await supabase.from('moves').delete().eq('id', op.rootMoveId).eq('repertoire_id', op.repertoireId)
    if (error) failure ??= error
    else await db.pendingDeleteSubtrees.delete(op.id)
  }
  if (failure) throw failure
}

async function syncOnce(): Promise<void> {
  if (!isSupabaseConfigured() || !navigator.onLine) return
  const pulledIds: string[] = []
  let failure: unknown = null
  try {
    const supabase = getSupabaseClient()
    // Reads the session kept on this device: an unreachable server must show as a failure, not as "signed out".
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    if (!data.session) return
    const userId = data.session.user.id
    notify({ state: 'running' })
    try {
      await flushPendingDeletes(supabase, userId)
    } catch (e) {
      failure = e
    }
    await pullRemoteIntoDexie(supabase, pulledIds)
    await pushDirtyToRemote(supabase, userId)
  } catch (e) {
    failure ??= e
  }
  notify({ state: 'done', error: failure == null ? null : syncErrorMessage(failure), pulledIds })
}

let current: Promise<void> | null = null
let queued: Promise<void> | null = null

/** One sync at a time. A call made during a sync gets the next one, which will include the latest edits. */
export function runRepertoireSync(): Promise<void> {
  if (current) {
    queued ??= current.then(() => {
      queued = null
      return runRepertoireSync()
    })
    return queued
  }
  current = syncOnce().finally(() => {
    current = null
  })
  return current
}

export async function tryRemoteDeleteSubtree(repertoireId: string, rootMoveId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !navigator.onLine) return false
  try {
    const supabase = getSupabaseClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return false
    const { error } = await supabase.from('moves').delete().eq('id', rootMoveId).eq('repertoire_id', repertoireId)
    return !error
  } catch {
    return false
  }
}
