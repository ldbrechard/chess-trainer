/** Result of an analysis. Scores are positive when White is better. */
export type EngineEval = {
  cp?: number
  mate?: number
  depth?: number
  pvUci?: string[]
}

/** Best lines of a finished search, best first. The engine scores for the side to move: White's view is restored here. */
export function parseEngineLines(output: string, sideToMove: 'w' | 'b'): EngineEval[] {
  const sign = sideToMove === 'w' ? 1 : -1
  const lines: EngineEval[] = []
  for (const line of output.split('\n')) {
    const score = line.match(/^info\b.*\bscore (cp|mate) (-?\d+)/)
    if (!score) continue
    const value = Number(score[2]) * sign || 0
    const depth = line.match(/\bdepth (\d+)/)
    const pv = line.match(/ pv (.+)$/)
    lines[Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1) - 1] = {
      ...(score[1] === 'cp' ? { cp: value } : { mate: value }),
      depth: depth ? Number(depth[1]) : undefined,
      pvUci: pv?.[1]!.trim().split(/\s+/),
    }
  }
  return lines.filter(Boolean)
}

export function formatEval(e: EngineEval | null, language: string): string {
  if (e?.mate != null) return `#${e.mate}`
  if (e?.cp == null) return '—'
  return (e.cp / 100).toLocaleString(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  })
}

/** White's part of the evaluation bar, in percent. */
export function whiteShare(e: EngineEval | null): number {
  if (e?.mate) return e.mate > 0 ? 95 : 5
  return 50 + 45 * Math.tanh((e?.cp ?? 0) / 350)
}

export type Verdict = 'equal' | 'slight' | 'clear' | 'winning' | 'mate'

/** How to put the score into words; `side` is the one with the advantage. */
export function verdict(e: EngineEval): { kind: Verdict; side: 'white' | 'black' } {
  const side = (e.mate ?? e.cp ?? 0) < 0 ? 'black' : 'white'
  if (e.mate != null) return { kind: 'mate', side }
  const cp = Math.abs(e.cp ?? 0)
  return { kind: cp < 50 ? 'equal' : cp < 150 ? 'slight' : cp < 400 ? 'clear' : 'winning', side }
}
