/** Stockfish 17.1 lite (single-thread WASM) via UCI in a dedicated Web Worker. */

import { parseEngineLines, type EngineEval } from './engineEval'

function stockfishWorkerUrl(): string {
  const base = import.meta.env.BASE_URL
  const prefix = base.endsWith('/') ? base : `${base}/`
  return new URL(`${prefix}stockfish/stockfish.js`, self.location.origin).href
}

function splitLines(raw: unknown): string[] {
  const s = typeof raw === 'string' ? raw : String(raw)
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
}

export class StockfishBrowserEngine {
  private worker: Worker | null = null
  private initPromise: Promise<void> | null = null
  private chain: Promise<unknown> = Promise.resolve()

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(stockfishWorkerUrl(), { type: 'classic' })
    }
    return this.worker
  }

  private async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const w = this.ensureWorker()
        await this.waitForLine(w, (l) => l === 'uciok', () => {
          w.postMessage('uci')
        })
        await this.waitForLine(w, (l) => l === 'readyok', () => {
          w.postMessage('isready')
        })
      })().catch((e) => {
        this.initPromise = null
        throw e
      })
    }
    await this.initPromise
  }

  /** Wait until a line satisfying `pred` appears (messages may bundle multiple lines). */
  private waitForLine(w: Worker, pred: (line: string) => boolean, firstPost?: () => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        w.removeEventListener('message', onMsg)
        reject(new Error('Stockfish: timeout'))
      }, 20000)

      const onMsg = (e: MessageEvent) => {
        for (const line of splitLines(e.data)) {
          if (pred(line)) {
            window.clearTimeout(timeout)
            w.removeEventListener('message', onMsg)
            resolve(line)
            return
          }
        }
      }

      w.addEventListener('message', onMsg)
      firstPost?.()
    })
  }

  private collectUntilBestmove(w: Worker, afterListen: () => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const lines: string[] = []
      const timeout = window.setTimeout(() => {
        w.removeEventListener('message', onMsg)
        reject(new Error('Stockfish: analyse timeout'))
      }, 25000)

      const onMsg = (e: MessageEvent) => {
        for (const line of splitLines(e.data)) {
          lines.push(line)
          if (line.startsWith('bestmove')) {
            window.clearTimeout(timeout)
            w.removeEventListener('message', onMsg)
            resolve(lines.join('\n'))
            return
          }
        }
      }

      w.addEventListener('message', onMsg)
      afterListen()
    })
  }

  /** Serialize all UCI traffic — one analysis at a time. */
  private locked<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn)
    this.chain = next.then(
      () => {},
      () => {},
    )
    return next
  }

  /** Best lines of a position, best first. An aborted analysis gives its place to the next one at once. */
  async analyze(
    fen: string,
    { lines = 1, depth, movetimeMs, signal }: { lines?: number; depth: number; movetimeMs: number; signal?: AbortSignal },
  ): Promise<EngineEval[]> {
    return this.locked(async () => {
      signal?.throwIfAborted()
      await this.init()
      signal?.throwIfAborted()
      const w = this.ensureWorker()
      const stop = () => w.postMessage('stop')
      try {
        const output = await this.collectUntilBestmove(w, () => {
          signal?.addEventListener('abort', stop, { once: true })
          w.postMessage(`setoption name MultiPV value ${lines}`)
          w.postMessage(`position fen ${fen}`)
          w.postMessage(`go depth ${depth} movetime ${movetimeMs}`)
        })
        signal?.throwIfAborted()
        return parseEngineLines(output, fen.split(' ')[1] === 'b' ? 'b' : 'w')
      } finally {
        signal?.removeEventListener('abort', stop)
      }
    })
  }

  dispose(): void {
    if (!this.worker) return
    try {
      this.worker.postMessage('quit')
    } catch {
      /* ignore */
    }
    try {
      this.worker.terminate()
    } catch {
      /* ignore */
    }
    this.worker = null
    this.initPromise = null
    this.chain = Promise.resolve()
  }
}
