import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs'

import { db, type StoredFsrsCard } from './schema'
import { dayKeyFromTimestamp } from './trainStatsRepo'
import { scheduleRepertoireSync } from '../sync/repertoireSync'

const f = fsrs({
  enable_fuzz: false,
  enable_short_term: false,
})

const NEW_BASE = 5
const MAX_NEW_PER_DAY = 80
/** Usual spaced-repetition threshold: a position is acquired once its next review is 3 weeks away. */
const ACQUIRED_INTERVAL_DAYS = 21

export function encodeParentKey(parentId: string | null): string {
  return parentId ?? '__root__'
}

export function decodeParentKey(key: string): string | null {
  return key === '__root__' ? null : key
}

function compositeId(repertoireId: string, parentKey: string): string {
  return `${repertoireId}::${parentKey}`
}

function storedToCard(row: StoredFsrsCard): Card {
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsed_days,
    scheduled_days: row.scheduled_days,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    learning_steps: row.learning_steps,
    last_review: row.last_review != null ? new Date(row.last_review) : undefined,
  }
}

function cardToStored(repertoireId: string, parentKey: string, card: Card): StoredFsrsCard {
  return {
    id: compositeId(repertoireId, parentKey),
    repertoireId,
    parentPositionKey: parentKey,
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduled_days,
    elapsed_days: card.elapsed_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    learning_steps: card.learning_steps,
    last_review: card.last_review?.getTime(),
  }
}

function dayDiffKeys(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00`).getTime()
  const b = new Date(`${to}T12:00:00`).getTime()
  return Math.round((b - a) / 86400000)
}

function endOfToday(now: Date): Date {
  const d = new Date(now)
  d.setHours(23, 59, 59, 999)
  return d
}

async function ensureFsrsFirstDayKey(repertoireId: string, todayKey: string): Promise<void> {
  const r = await db.repertoires.get(repertoireId)
  if (!r || r.fsrsFirstDayKey) return
  const t = Date.now()
  await db.repertoires.update(repertoireId, {
    fsrsFirstDayKey: todayKey,
    updatedAt: t,
    dirty: true,
  })
  scheduleRepertoireSync()
}

/** Positions seen for the very first time today: they use up today's quota of new positions. */
function countIntroducedToday(cards: StoredFsrsCard[], todayKey: string): number {
  return cards.filter(
    (c) => c.reps === 1 && c.last_review != null && dayKeyFromTimestamp(c.last_review) === todayKey,
  ).length
}

type FsrsQueueInput = {
  trainPositions: Array<string | null>
  cards: StoredFsrsCard[]
  /** Undefined while no position of the repertoire has been reviewed. */
  firstDayKey: string | undefined
  now: Date
}

/** FNV-1a: spreads close strings (ids, consecutive days) over 32 bits. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/**
 * Positions du jour : `due`, les cartes dues (échéance ≤ fin de journée), puis `fresh`, des positions neuves selon un
 * plafond qui augmente chaque jour calendaire, moins celles déjà découvertes aujourd’hui.
 * Les neuves sont mélangées, mais dans le même ordre toute la journée : l’accueil montre la première de la session.
 */
export function splitFsrsQueue({ trainPositions, cards, firstDayKey, now }: FsrsQueueInput): {
  due: Array<string | null>
  fresh: Array<string | null>
} {
  const positions = [...new Set(trainPositions)]
  const todayKey = dayKeyFromTimestamp(now.getTime())
  const dayIdx = Math.max(0, dayDiffKeys(firstDayKey ?? todayKey, todayKey))
  const quota = Math.min(MAX_NEW_PER_DAY, NEW_BASE + dayIdx)
  const maxNew = Math.max(0, quota - countIntroducedToday(cards, todayKey))

  const byKey = new Map(cards.map((c) => [c.parentPositionKey, c]))
  const eod = endOfToday(now).getTime()

  const due: Array<{ pos: string | null; due: number }> = []
  const unseen: Array<string | null> = []
  for (const pos of positions) {
    const card = byKey.get(encodeParentKey(pos))
    if (!card) unseen.push(pos)
    else if (card.due <= eod) due.push({ pos, due: card.due })
  }
  due.sort((a, b) => a.due - b.due)

  const rank = new Map(unseen.map((pos) => [pos, hash(`${todayKey}:${encodeParentKey(pos)}`)]))
  unseen.sort((a, b) => rank.get(a)! - rank.get(b)!)

  return { due: due.map((d) => d.pos), fresh: unseen.slice(0, maxNew) }
}

export function pickFsrsQueue(input: FsrsQueueInput): Array<string | null> {
  const { due, fresh } = splitFsrsQueue(input)
  return [...due, ...fresh]
}

export async function buildFsrsTrainQueue(
  repertoireId: string,
  trainPositions: Array<string | null>,
  now = new Date(),
): Promise<Array<string | null>> {
  if (trainPositions.length === 0) return []
  const rep = await db.repertoires.get(repertoireId)
  const cards = await db.fsrsCards.where('repertoireId').equals(repertoireId).toArray()
  return pickFsrsQueue({ trainPositions, cards, firstDayKey: rep?.fsrsFirstDayKey, now })
}

export type MasterySummary = { acquired: number; learning: number; unseen: number; percent: number }

export function isAcquired(card: StoredFsrsCard): boolean {
  return card.scheduled_days >= ACQUIRED_INTERVAL_DAYS
}

/** Acquired / being learned / never seen. `percent` is the share of acquired positions. */
export function summarizeMastery(trainPositions: Array<string | null>, cards: StoredFsrsCard[]): MasterySummary {
  const byKey = new Map(cards.map((c) => [c.parentPositionKey, c]))
  const out: MasterySummary = { acquired: 0, learning: 0, unseen: 0, percent: 0 }
  for (const pos of trainPositions) {
    const card = byKey.get(encodeParentKey(pos))
    if (!card) out.unseen += 1
    else if (isAcquired(card)) out.acquired += 1
    else out.learning += 1
  }
  if (trainPositions.length > 0) out.percent = Math.round((out.acquired / trainPositions.length) * 100)
  return out
}

export function reviewedCard(
  repertoireId: string,
  parentId: string | null,
  existing: StoredFsrsCard | undefined,
  outcome: 'good' | 'again',
  now: Date,
): StoredFsrsCard {
  const base: Card = existing ? storedToCard(existing) : createEmptyCard(now)
  const grade = outcome === 'good' ? Rating.Good : Rating.Again
  return cardToStored(repertoireId, encodeParentKey(parentId), f.next(base, now, grade).card)
}

export async function recordPositionFsrsReview(
  repertoireId: string,
  parentId: string | null,
  outcome: 'good' | 'again',
  now = new Date(),
): Promise<void> {
  const existing = await db.fsrsCards.get(compositeId(repertoireId, encodeParentKey(parentId)))
  await db.fsrsCards.put(reviewedCard(repertoireId, parentId, existing, outcome, now))
  await ensureFsrsFirstDayKey(repertoireId, dayKeyFromTimestamp(now.getTime()))
}

export async function deleteFsrsCardsForRepertoire(repertoireId: string): Promise<void> {
  await db.fsrsCards.where('repertoireId').equals(repertoireId).delete()
}
