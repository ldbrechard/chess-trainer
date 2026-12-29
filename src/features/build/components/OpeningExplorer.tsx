import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Chess } from 'chess.js'

import { useI18n } from '../../../i18n'
import { formatEval } from '../../../lib/engineEval'
import { fetchExplorer, LICHESS_TOKEN, LichessError, type ExplorerPosition } from '../../../lib/lichessExplorer'
import { playUci } from '../../../lib/puzzleUtils'
import type { Engine } from '../useEngine'

/** Bounds of the rating groups of Lichess. */
const RATINGS = [1600, 1800, 2000, 2200, 2500] as const
const BANDS = RATINGS.slice(0, -1).map((low, i) => ({ low, high: RATINGS[i + 1]! }))
const SHOWN_MOVES = 8
/** Several moves in a row should not send a request each. */
const REQUEST_DELAY_MS = 250

/** Positions already asked, by request. */
const cache = new Map<string, ExplorerPosition>()

type Result = { key: string; position: ExplorerPosition | null; error: 'busy' | 'refused' | 'offline' | null }

type Props = {
  fen: string
  /** Score of the position after each move; `null` when the engine is off. */
  evaluate: Engine['evaluate']
  onPlayMove: (uci: string) => void
}

/** Opening name and most played moves on Lichess. */
export function OpeningExplorer({ fen, evaluate, onPlayMove }: Props) {
  const { t, language } = useI18n()
  const [bands, setBands] = useState<ReadonlySet<number>>(() => new Set(BANDS.keys()))
  const [bandsOpen, setBandsOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Result | null>(null)
  const [scores, setScores] = useState<{ position: ExplorerPosition; byUci: Record<string, string> } | null>(null)

  const ratings = [...new Set([...bands].flatMap((i) => [BANDS[i]!.low, BANDS[i]!.high]))].sort((a, b) => a - b).join(',')
  const key = `${fen}|${ratings}`
  const shown = result?.key === key ? result : null
  const position = cache.get(key) ?? null

  useEffect(() => {
    if (!LICHESS_TOKEN || cache.has(key)) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      fetchExplorer({ fen, ratings, moves: String(SHOWN_MOVES) }, controller.signal).then(
        (found) => {
          cache.set(key, found)
          setResult({ key, position: found, error: null })
        },
        (e) => {
          if (controller.signal.aborted) return
          const error = !(e instanceof LichessError) ? 'offline' : e.status === 429 ? 'busy' : 'refused'
          setResult({ key, position: null, error })
        },
      )
    }, REQUEST_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [attempt, fen, key, ratings])

  useEffect(() => {
    if (!evaluate || !position) return
    const controller = new AbortController()
    void (async () => {
      for (const { uci } of position.moves) {
        const chess = new Chess(fen)
        if (!playUci(chess, uci)) continue
        try {
          const score = formatEval(await evaluate(chess.fen(), controller.signal), language)
          setScores((prev) => ({ position, byUci: { ...(prev?.position === position ? prev.byUci : {}), [uci]: score } }))
        } catch {
          return
        }
      }
    })()
    return () => controller.abort()
  }, [evaluate, fen, language, position])

  const heading = <h2>{t({ en: 'Lichess games', fr: 'Parties Lichess' })}</h2>
  if (!LICHESS_TOKEN) {
    return (
      <section className="explorer">
        {heading}
        <p>
          {t({
            en: 'Not connected. With a Lichess token (VITE_LICHESS_TOKEN in the .env file), opening names and the most played moves show up here.',
            fr: "Pas encore relié. Avec un jeton Lichess (VITE_LICHESS_TOKEN dans le fichier .env), les noms d'ouvertures et les coups les plus joués s'affichent ici.",
          })}
        </p>
      </section>
    )
  }

  const toggleBand = (i: number) => {
    const next = new Set(bands)
    if (next.delete(i)) {
      if (next.size === 0) return
    } else next.add(i)
    setBands(next)
  }
  const percent = (part: number, total: number) => Math.round((100 * part) / total)

  return (
    <section className="explorer">
      <div className="note-head">
        {heading}
        <button type="button" className="session-link-btn" aria-expanded={bandsOpen} onClick={() => setBandsOpen((v) => !v)}>
          {t({ en: 'Player ratings', fr: 'Niveau des joueurs' })}
          <ChevronDown size={16} aria-hidden />
        </button>
      </div>
      {bandsOpen ? (
        <div className="chips" role="group" aria-label={t({ en: 'Player ratings', fr: 'Niveau des joueurs' })}>
          {BANDS.map(({ low, high }, i) => (
            <button key={low} type="button" aria-pressed={bands.has(i)} onClick={() => toggleBand(i)}>
              {low}–{high}
            </button>
          ))}
        </div>
      ) : null}
      {position?.opening ? <p className="explorer-name">{position.opening.name}</p> : null}
      {position && position.moves.length === 0 ? (
        <p>{t({ en: 'No game reached this position.', fr: "Aucune partie n'est arrivée à cette position." })}</p>
      ) : null}
      {position ? (
        <ul>
          {position.moves.map(({ uci, san, white, draws, black }) => {
            const total = white + draws + black
            const parts = [percent(white, total), percent(draws, total), percent(black, total)]
            return (
              <li key={uci}>
                <button
                  type="button"
                  aria-label={t(
                    {
                      en: 'Play {san}: {total} games, White wins {w}%, draws {d}%, Black wins {b}%',
                      fr: 'Jouer {san} : {total} parties, Blancs {w} %, nulles {d} %, Noirs {b} %',
                    },
                    { san, total: total.toLocaleString(language), w: parts[0]!, d: parts[1]!, b: parts[2]! },
                  )}
                  onClick={() => onPlayMove(uci)}
                >
                  <strong>{san}</strong>
                  {evaluate ? <span className="explorer-score">{scores?.position === position ? (scores.byUci[uci] ?? '…') : '…'}</span> : null}
                  <span className="explorer-count">{total.toLocaleString(language, { notation: 'compact' })}</span>
                  <span className="explorer-bar" aria-hidden>
                    {[white, draws, black].map((part, i) => (
                      <span key={i} style={{ flexGrow: part }}>
                        {parts[i]! >= 18 ? `${parts[i]} %` : ''}
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : shown?.error ? (
        <div className="explorer-error">
          <p>
            {shown.error === 'busy'
              ? t({ en: 'Lichess gets too many requests. Try again in a minute.', fr: 'Lichess reçoit trop de demandes. Réessayez dans une minute.' })
              : shown.error === 'refused'
                ? t({ en: 'Lichess refused the request. The token may have expired.', fr: 'Lichess a refusé la demande. Le jeton a peut-être expiré.' })
                : t({ en: 'Lichess cannot be reached.', fr: 'Lichess est injoignable.' })}
          </p>
          <button
            type="button"
            className="session-btn"
            onClick={() => {
              setResult(null)
              setAttempt((n) => n + 1)
            }}
          >
            {t({ en: 'Try again', fr: 'Réessayer' })}
          </button>
        </div>
      ) : (
        <p>{t({ en: 'Loading…', fr: 'Chargement…' })}</p>
      )}
    </section>
  )
}
