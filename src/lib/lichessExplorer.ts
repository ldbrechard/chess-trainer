/** Lichess opening explorer: opening names and most played moves. */

export const LICHESS_TOKEN = (import.meta.env.VITE_LICHESS_TOKEN as string | undefined)?.trim() ?? ''

export type ExplorerMove = { uci: string; san: string; white: number; draws: number; black: number }
export type ExplorerPosition = { opening: { eco: string; name: string } | null; moves: ExplorerMove[] }

export class LichessError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Lichess explorer: HTTP ${status}`)
    this.status = status
  }
}

/** Throws a `LichessError` when Lichess refuses, another error when it cannot be reached. */
export async function fetchExplorer(params: Record<string, string>, signal?: AbortSignal): Promise<ExplorerPosition> {
  const query = new URLSearchParams({ variant: 'chess', topGames: '0', recentGames: '0', ...params })
  const res = await fetch(`https://explorer.lichess.ovh/lichess?${query}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${LICHESS_TOKEN}` },
    signal,
  })
  if (!res.ok) throw new LichessError(res.status)
  return (await res.json()) as ExplorerPosition
}

const openingNames = new Map<string, string | null>()

/** Last named opening met along a line, written in UCI from the starting position. */
export async function fetchOpeningName(line: readonly string[], signal?: AbortSignal): Promise<string | null> {
  const play = line.join(',')
  const known = openingNames.get(play)
  if (known !== undefined) return known
  const name = (await fetchExplorer({ play, moves: '0' }, signal)).opening?.name ?? null
  openingNames.set(play, name)
  return name
}
