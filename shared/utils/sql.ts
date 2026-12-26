import type { Database, SqlJsStatic, SqlValue } from 'sql.js'
import type { Block, StudentBlock } from './exam'

// Runs the SQL of `sql-answer` blocks against the exam's given tables. Pure functions around a sql.js instance, so
// they work in the browser's worker (app/workers/sql.worker.ts) and in unit tests. Every run starts from a fresh
// database: students can't break the data, and an UPDATE in one task doesn't change the next one.
// Simplification: the engine is SQLite, the lessons use MariaDB. prepareSql() and the column types below cover the
// differences that matter for basic queries; GRANT, CREATE USER, SHOW etc. can't run (switch off `allowRun`).

export type SqlTable = { name: string, columns: string[], rows: string[][] }

export type SqlResult
  = | { type: 'rows', columns: string[], rows: SqlValue[][], total: number }
    | { type: 'changed', count: number }
    | { type: 'done' }

export type SqlRun = {
  results: SqlResult[]
  /** Error message of the database; `results` holds what ran before it */
  error: string | null
  /** All tables after the run, by lower-case name */
  state: Record<string, { name: string, columns: string[], rows: SqlValue[][] }>
  /** Names of the tables the run changed, created or dropped */
  changed: string[]
}

/** Rows kept per result; protects the page from accidental cross joins. */
export const SQL_MAX_ROWS = 500

/** The given tables that have a name for SQL. */
export function sqlTables(blocks: (Block | StudentBlock)[]): SqlTable[] {
  return blocks.flatMap(b => (b.type === 'table' && b.sqlName ? [{ name: b.sqlName, columns: b.table.columns.map(c => c.trim()), rows: b.table.rows }] : []))
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`
const isNull = (cell: string) => cell.trim().toUpperCase() === 'NULL'
// No leading zeros: "01234" (postal codes, phone numbers) must stay text
const INTEGER = /^-?(0|[1-9]\d{0,14})$/
const DECIMAL = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/

/** Column definitions, derived from the data: numbers, or text compared case-insensitively like in MariaDB. */
export function columnTypes(t: SqlTable): string[] {
  return t.columns.map((_, i) => {
    const values = t.rows.map(r => r[i]!.trim()).filter(v => !isNull(v))
    if (values.length && values.every(v => INTEGER.test(v))) {
      // A unique integer in the first column is the primary key and counts up by itself (AUTO_INCREMENT)
      return i === 0 && values.length === t.rows.length && new Set(values).size === values.length ? 'INTEGER PRIMARY KEY' : 'INTEGER'
    }
    return values.length && values.every(v => DECIMAL.test(v)) ? 'REAL' : 'TEXT COLLATE NOCASE'
  })
}

function createTables(db: Database, tables: SqlTable[]) {
  for (const t of tables) {
    const types = columnTypes(t)
    db.run(`CREATE TABLE ${quote(t.name)} (${t.columns.map((c, i) => `${quote(c)} ${types[i]}`).join(', ')})`)
    for (const row of t.rows) {
      db.run(
        `INSERT INTO ${quote(t.name)} VALUES (${row.map(() => '?').join(', ')})`,
        row.map((cell, i) => (isNull(cell) ? null : types[i]!.startsWith('TEXT') ? cell : Number(cell))),
      )
    }
  }
}

function dump(db: Database): SqlRun['state'] {
  const names = db.exec('SELECT name FROM sqlite_master WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\'')[0]?.values ?? []
  return Object.fromEntries(names.map(([n]) => {
    const name = String(n)
    const columns = db.exec(`PRAGMA table_info(${quote(name)})`)[0]!.values.map(c => String(c[1]))
    return [name.toLowerCase(), { name, columns, rows: db.exec(`SELECT * FROM ${quote(name)}`)[0]?.values ?? [] }]
  }))
}

/** MariaDB's CREATE TABLE syntax for auto-increment keys, which SQLite spells differently. */
export function prepareSql(sql: string): string {
  if (!/\bcreate\s+table\b/i.test(sql)) return sql
  return sql
    .replace(/\bint(eger)?\b(\s*\(\d+\))?(?=[^,()]*\bprimary\s+key\b)/gi, 'INTEGER')
    .replace(/\s+auto_increment\b/gi, '')
}

export function runSql(SQL: SqlJsStatic, tables: SqlTable[], sql: string): SqlRun {
  const db = new SQL.Database()
  try {
    db.run('PRAGMA foreign_keys = ON')
    db.create_function('NOW', () => new Date().toISOString().slice(0, 19).replace('T', ' '))
    db.create_function('CURDATE', () => new Date().toISOString().slice(0, 10))
    createTables(db, tables)
    const before = dump(db)
    const results: SqlResult[] = []
    let error: string | null = null
    try {
      for (const stmt of db.iterateStatements(prepareSql(sql))) {
        const columns = stmt.getColumnNames()
        if (columns.length) {
          const rows: SqlValue[][] = []
          let total = 0
          while (stmt.step()) {
            if (total++ < SQL_MAX_ROWS) rows.push(stmt.get())
          }
          results.push({ type: 'rows', columns, rows, total })
        }
        else {
          stmt.step()
          const text = stmt.getSQL().replace(/^(\s|--.*(\n|$)|\/\*[\s\S]*?\*\/)+/, '')
          results.push(/^(insert|update|delete|replace)\b/i.test(text) ? { type: 'changed', count: db.getRowsModified() } : { type: 'done' })
        }
      }
    }
    catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
    const state = dump(db)
    const changed = [...new Set([...Object.keys(before), ...Object.keys(state)])]
      .filter(k => JSON.stringify(before[k]) !== JSON.stringify(state[k]))
      .map(k => (state[k] ?? before[k])!.name)
    return { results, error, state, changed }
  }
  finally {
    db.close()
  }
}

// ---------- Comparison with the model solution (teacher only) ----------

export type SqlComparison = 'same' | 'order' | 'different' | 'error' | 'empty' | 'unknown'

const rowKey = (row: SqlValue[]) => JSON.stringify(row.map(v => (v === null ? null : String(v))))

/** Rows with the columns in alphabetical order if both sides have the same column names (their order is a matter of taste). */
function normalized(r: { columns: string[], rows: SqlValue[][] }, other: { columns: string[] }): string[] {
  const names = r.columns.map(c => c.toLowerCase())
  const sorted = [...names].sort()
  const sameNames = new Set(names).size === names.length && sorted.join('\n') === other.columns.map(c => c.toLowerCase()).sort().join('\n')
  const order = sameNames ? sorted.map(n => names.indexOf(n)) : names.map((_, i) => i)
  return r.rows.map(row => rowKey(order.map(i => row[i]!)))
}

/**
 * Compares what two runs return (last query) or, without a query in the solution, the data they leave behind.
 * The same result on the test data is strong evidence, not proof: the query may still be wrong in general.
 */
export function compareSqlRuns(answer: SqlRun, solution: SqlRun, solutionSql: string): SqlComparison {
  if (solution.error !== null || solution.results.length === 0) return 'unknown'
  if (answer.error !== null) return 'error'
  if (answer.results.length === 0) return 'empty'

  const expected = solution.results.filter(r => r.type === 'rows').at(-1)
  if (expected) {
    const actual = answer.results.filter(r => r.type === 'rows').at(-1)
    if (!actual || actual.total !== expected.total || actual.columns.length !== expected.columns.length) return 'different'
    const a = normalized(actual, expected)
    const e = normalized(expected, actual)
    if (a.join('\n') === e.join('\n')) return 'same'
    if (a.sort().join('\n') !== e.sort().join('\n')) return 'different'
    return /\border\s+by\b/i.test(solutionSql) ? 'order' : 'same'
  }

  const keys = Object.keys(solution.state)
  if (keys.length !== Object.keys(answer.state).length) return 'different'
  return keys.every((k) => {
    const a = answer.state[k]
    const e = solution.state[k]!
    return a && a.columns.length === e.columns.length && normalized(a, e).sort().join('\n') === normalized(e, a).sort().join('\n')
      && a.columns.map(c => c.toLowerCase()).sort().join('\n') === e.columns.map(c => c.toLowerCase()).sort().join('\n')
  })
    ? 'same'
    : 'different'
}
