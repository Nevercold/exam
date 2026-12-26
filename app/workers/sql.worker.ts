import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import { runSql, type SqlTable } from '../../shared/utils/sql'

// Runs SQL off the main thread: an endless query can be stopped (see app/utils/sql-runner.ts) without freezing the exam.
const ready = initSqlJs({ locateFile: () => wasmUrl })
ready.then(() => postMessage({ type: 'ready' }), () => postMessage({ type: 'failed' }))

addEventListener('message', async (e: MessageEvent<{ id: number, tables: SqlTable[], sql: string }>) => {
  const { id, tables, sql } = e.data
  try {
    postMessage({ type: 'result', id, run: runSql(await ready, tables, sql) })
  }
  catch (err) {
    postMessage({ type: 'result', id, error: err instanceof Error ? err.message : String(err) })
  }
})
