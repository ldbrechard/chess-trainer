import type { Move } from '../../db/schema'

/** Common PGN codes (NAG) and the sign players write. */
const NAG_SIGNS: Record<string, string> = {
  $1: '!',
  $2: '?',
  $3: '!!',
  $4: '??',
  $5: '!?',
  $6: '?!',
  $10: '=',
  $13: '∞',
  $14: '+=',
  $15: '=+',
  $16: '+-',
  $17: '-+',
}

/** « $1 $14 » or « ! » : the signs, stuck together. */
export function nagSigns(nag: string | undefined | null): string {
  return (nag ?? '')
    .split(/\s+/)
    .map((token) => NAG_SIGNS[token] ?? token)
    .join('')
}

export function formatMoveWithNag(move: Pick<Move, 'notation' | 'nag'>): string {
  const signs = nagSigns(move.nag)
  if (!signs) return move.notation
  // « Nf3! », but « Nf3 += ».
  return /^[!?]+$/.test(signs) ? `${move.notation}${signs}` : `${move.notation} ${signs}`
}

/** `depth`: moves played before this one. */
export function moveNumberPrefix(depth: number, atLineStart: boolean): string {
  const moveNo = Math.floor(depth / 2) + 1
  if (depth % 2 === 0) return `${moveNo}. `
  return atLineStart ? `${moveNo}... ` : ''
}

/** « 2. Nf3 d6 3. d4 » */
export function numberedLine(moves: readonly Pick<Move, 'notation' | 'nag'>[], depth = 0): string {
  return moves.map((move, i) => `${moveNumberPrefix(depth + i, i === 0)}${formatMoveWithNag(move)}`).join(' ')
}
