import type { SqlRun, SqlTable } from '../../shared/utils/sql'

// Client side of the SQL worker. One worker per page, started on first use and replaced after a timeout.

/** Why a run failed: it took too long, the engine could not be loaded, or the given tables are unusable. */
export type SqlFailure = 'timeout' | 'unavailable' | 'setup'
const failed = (reason: SqlFailure) => new Error(reason)

const TIMEOUT_MS = 4000

type Reply = { type: 'ready' } | { type: 'failed' } | { type: 'result', id: number, run?: SqlRun, error?: string }
type Runner = { worker: Worker, ready: Promise<void> }

let runner: Runner | null = null
let nextId = 0
let queue: Promise<unknown> = Promise.resolve()

function start(): Runner {
  const worker = new Worker(new URL('../workers/sql.worker.ts', import.meta.url), { type: 'module' })
  const ready = new Promise<void>((resolve, reject) => {
    const fail = () => {
      worker.terminate()
      runner = null
      reject(failed('unavailable'))
    }
    worker.addEventListener('message', (e: MessageEvent<Reply>) => {
      if (e.data.type === 'ready') resolve()
      if (e.data.type === 'failed') fail()
    })
    worker.addEventListener('error', fail)
  })
  return { worker, ready }
}

/** Loads the engine ahead of time, so that running still works if the connection drops during the exam. */
export function preloadSql() {
  runner ??= start()
  runner.ready.catch(() => {})
}

async function execute(tables: SqlTable[], sql: string): Promise<SqlRun> {
  const current = runner ??= start()
  await current.ready
  const id = nextId++
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer)
      current.worker.removeEventListener('message', onMessage)
    }
    const timer = setTimeout(() => {
      done()
      current.worker.terminate()
      runner = null
      reject(failed('timeout'))
    }, TIMEOUT_MS)
    function onMessage(e: MessageEvent<Reply>) {
      if (e.data.type !== 'result' || e.data.id !== id) return
      done()
      if (e.data.run) resolve(e.data.run)
      else reject(failed('setup'))
    }
    current.worker.addEventListener('message', onMessage)
    // Plain copies: reactive proxies can't be posted to a worker
    current.worker.postMessage({ id, tables: JSON.parse(JSON.stringify(tables)), sql })
  })
}

/** Runs one after the other, so a timeout only ever hits the query that caused it. */
export function runSqlInWorker(tables: SqlTable[], sql: string): Promise<SqlRun> {
  const result = queue.then(() => execute(tables, sql))
  queue = result.catch(() => {})
  return result
}
