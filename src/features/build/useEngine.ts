import { useCallback, useEffect, useState } from 'react'

import type { EngineEval } from '../../lib/engineEval'
import { StockfishBrowserEngine } from '../../lib/stockfishClient'

const SHOWN_LINES = 2

type Analysis = { fen: string; lines: EngineEval[]; failed: boolean }

/** Stockfish on the position shown. Runs only while it is switched on and `active`. */
export function useEngine(fen: string, active: boolean) {
  const [on, setOn] = useState(false)
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  /** Loads Stockfish at the first analysis, and again after `dispose`. */
  const [engine] = useState(() => new StockfishBrowserEngine())
  const running = on && active

  useEffect(() => {
    if (!running) return
    return () => engine.dispose()
  }, [engine, running])

  useEffect(() => {
    if (!running) return
    const controller = new AbortController()
    engine.analyze(fen, { lines: SHOWN_LINES, depth: 18, movetimeMs: 1500, signal: controller.signal }).then(
      (lines) => setAnalysis({ fen, lines, failed: false }),
      () => {
        if (!controller.signal.aborted) setAnalysis({ fen, lines: [], failed: true })
      },
    )
    return () => controller.abort()
  }, [engine, fen, running])

  /** Quick score of another position, for the list of most played moves. */
  const evaluate = useCallback(
    async (otherFen: string, signal: AbortSignal): Promise<EngineEval | null> => {
      const lines = await engine.analyze(otherFen, { depth: 10, movetimeMs: 300, signal })
      return lines[0] ?? null
    },
    [engine],
  )

  return {
    on,
    toggle: () => setOn((v) => !v),
    /** `null` while the position is being analysed. */
    analysis: running && analysis?.fen === fen ? analysis : null,
    evaluate: running ? evaluate : null,
  }
}

export type Engine = ReturnType<typeof useEngine>
