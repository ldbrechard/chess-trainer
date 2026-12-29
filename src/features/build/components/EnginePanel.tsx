import { Chess } from 'chess.js'

import { useI18n } from '../../../i18n'
import { formatEval, verdict, whiteShare, type EngineEval } from '../../../lib/engineEval'
import { pvUciToSanLine } from '../buildHelpers'
import type { Translate } from '../labels'
import type { Engine } from '../useEngine'

const LINE_MOVES = 6

function describeVerdict(t: Translate, e: EngineEval): string {
  const { kind, side } = verdict(e)
  const white = side === 'white'
  switch (kind) {
    case 'equal':
      return t({ en: 'Equal position', fr: 'Position égale' })
    case 'slight':
      return white
        ? t({ en: 'White is slightly better', fr: 'Les Blancs sont un peu mieux' })
        : t({ en: 'Black is slightly better', fr: 'Les Noirs sont un peu mieux' })
    case 'clear':
      return white
        ? t({ en: 'White is clearly better', fr: 'Net avantage aux Blancs' })
        : t({ en: 'Black is clearly better', fr: 'Net avantage aux Noirs' })
    case 'winning':
      return white
        ? t({ en: 'White is winning', fr: 'Les Blancs gagnent' })
        : t({ en: 'Black is winning', fr: 'Les Noirs gagnent' })
    case 'mate':
      return white
        ? t({ en: 'White mates in {count}', fr: 'Mat en {count} pour les Blancs' }, { count: Math.abs(e.mate ?? 0) })
        : t({ en: 'Black mates in {count}', fr: 'Mat en {count} pour les Noirs' }, { count: Math.abs(e.mate ?? 0) })
  }
}

export function EnginePanel({ fen, engine }: { fen: string; engine: Engine }) {
  const { t } = useI18n()
  return (
    <section className="engine">
      <div className="note-head">
        <h2>{t({ en: 'Engine analysis', fr: 'Analyse du moteur' })}</h2>
        <button type="button" className="session-btn" onClick={engine.toggle}>
          {engine.on ? t({ en: 'Stop', fr: 'Arrêter' }) : t({ en: 'Start', fr: 'Démarrer' })}
        </button>
      </div>
      {engine.on ? <Analysis fen={fen} engine={engine} /> : null}
      {engine.on ? null : (
        <p>
          {t({
            en: 'Stockfish evaluates the position and gives the best moves.',
            fr: 'Stockfish évalue la position et donne les meilleurs coups.',
          })}
        </p>
      )}
    </section>
  )
}

function Analysis({ fen, engine: { analysis } }: { fen: string; engine: Engine }) {
  const { t, language } = useI18n()
  const chess = new Chess(fen)
  if (chess.isGameOver()) {
    return <p>{chess.isCheckmate() ? t({ en: 'Checkmate.', fr: 'Échec et mat.' }) : t({ en: 'Draw.', fr: 'Partie nulle.' })}</p>
  }
  if (analysis?.failed) {
    return (
      <p>
        {t({
          en: 'The engine did not start. Stop it, then start it again.',
          fr: "Le moteur n'a pas démarré. Arrêtez-le, puis relancez-le.",
        })}
      </p>
    )
  }
  const best = analysis?.lines[0] ?? null
  return (
    <>
      <div className="engine-score" aria-live="polite">
        <strong>{best ? formatEval(best, language) : '…'}</strong>
        <span>{best ? describeVerdict(t, best) : t({ en: 'Analysing', fr: 'Calcul en cours' })}</span>
      </div>
      <div className="engine-bar" aria-hidden>
        <div style={{ width: `${whiteShare(best)}%` }} />
      </div>
      <ol className="engine-lines">
        {analysis?.lines.map(({ pvUci }) => {
          if (!pvUci) return null
          const first = pvUciToSanLine(fen, pvUci, 1)
          return (
            <li key={first}>
              <strong>{first}</strong> {pvUciToSanLine(fen, pvUci, LINE_MOVES).slice(first.length)}
            </li>
          )
        })}
      </ol>
    </>
  )
}
