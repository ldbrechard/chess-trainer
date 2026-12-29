import { Chess } from 'chess.js'

import { buildMoveForest, collectLeafPaths } from '../../chess/moveTree'
import type { Move } from '../../db/schema'
import { openingNameToCanonicalTag } from '../../lib/puzzleUtils'

/** One request to Lichess per line, sent a few at a time. */
const MAX_LINES = 40
const PARALLEL_REQUESTS = 4

/** The lines of a repertoire from the starting position; with `fromMoveId`, only those that go through this move. */
export function repertoireLines(moves: Move[], fromMoveId: string | null): Move[][] {
  const lines = collectLeafPaths(buildMoveForest(moves))
  return fromMoveId == null ? lines : lines.filter((line) => line.some((move) => move.id === fromMoveId))
}

export function lineToUci(line: readonly Move[]): string[] {
  const c = new Chess()
  const out: string[] = []
  for (const { notation } of line) {
    try {
      out.push(c.move(notation).lan)
    } catch {
      break
    }
  }
  return out
}

/** Puzzle tags of the openings a repertoire leads to, the most frequent first. */
export async function findOpeningTags({
  lines,
  nameOf,
  toPuzzleTag,
}: {
  lines: readonly Move[][]
  /** Last named opening of a line. */
  nameOf: (uciLine: string[]) => Promise<string | null>
  /** Nearest tag that has puzzles. */
  toPuzzleTag: (tag: string) => Promise<string | null>
}): Promise<string[]> {
  const counts = new Map<string, number>()
  const kept = lines.slice(0, MAX_LINES)
  for (let i = 0; i < kept.length; i += PARALLEL_REQUESTS) {
    const names = await Promise.all(kept.slice(i, i + PARALLEL_REQUESTS).map((line) => nameOf(lineToUci(line))))
    for (const name of names) {
      const tag = name ? await toPuzzleTag(openingNameToCanonicalTag(name)) : null
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([tag]) => tag)
}

/** « Italian_Game Italian_Game_Classical_Variation » → « Italian Game, Classical Variation » */
export function describeOpeningTags(tags: string): string {
  const [family, ...others] = tags.split(/\s+/).filter(Boolean).sort((a, b) => a.length - b.length)
  if (!family) return ''
  const variation = others.at(-1)
  const text = (tag: string) => tag.replaceAll('_', ' ')
  if (!variation?.startsWith(`${family}_`)) return text(family)
  return `${text(family)}, ${text(variation.slice(family.length + 1))}`
}
