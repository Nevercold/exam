import initSqlJs, { type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { examContentSchema, examWarnings, sanitizeAnswers, toStudentContent } from '../shared/utils/exam'
import { columnTypes, compareSqlRuns, runSql, sqlTables, type SqlTable } from '../shared/utils/sql'

const tables: SqlTable[] = [
  { name: 'kunde', columns: ['id', 'name', 'plz'], rows: [['1', 'Arnold', '01067'], ['2', 'Brandt', '99084'], ['3', 'Celik', '99084']] },
  { name: 'auftrag', columns: ['id', 'kunde_id', 'preis', 'bezahlt_am'], rows: [['1', '1', '9.50', '2026-12-01'], ['2', '1', '20', 'NULL'], ['3', '2', '100', 'NULL']] },
]

let SQL: SqlJsStatic
beforeAll(async () => {
  SQL = await initSqlJs()
})
const run = (sql: string) => runSql(SQL, tables, sql)
const compare = (answer: string, solution: string) => compareSqlRuns(run(answer), run(solution), solution)

describe('runSql', () => {
  it('derives column types from the data', () => {
    expect(columnTypes(tables[0]!)).toEqual(['INTEGER PRIMARY KEY', 'TEXT COLLATE NOCASE', 'TEXT COLLATE NOCASE'])
    expect(columnTypes(tables[1]!)).toEqual(['INTEGER PRIMARY KEY', 'INTEGER', 'REAL', 'TEXT COLLATE NOCASE'])
  })

  it('returns rows, compares numbers as numbers and text like MariaDB', () => {
    expect(run('SELECT id FROM auftrag WHERE preis > 9.5 ORDER BY preis').results).toEqual([{ type: 'rows', columns: ['id'], rows: [[2], [3]], total: 2 }])
    expect(run('SELECT plz FROM kunde WHERE name = \'ARNOLD\'').results[0]).toMatchObject({ rows: [['01067']] })
    expect(run('SELECT id FROM auftrag WHERE bezahlt_am IS NULL').results[0]).toMatchObject({ total: 2 })
  })

  it('reports affected rows and changed tables, and starts fresh every time', () => {
    const r = run('INSERT INTO kunde (name, plz) VALUES (\'Dietrich\', \'99085\'); -- note\nDELETE FROM auftrag WHERE id = 1;')
    expect(r.results).toEqual([{ type: 'changed', count: 1 }, { type: 'changed', count: 1 }])
    expect(r.changed.sort()).toEqual(['auftrag', 'kunde'])
    expect(r.state.kunde!.rows.at(-1)).toEqual([4, 'Dietrich', '99085'])
    expect(run('SELECT * FROM kunde').results[0]).toMatchObject({ total: 3 })
  })

  it('returns the database error and what ran before it', () => {
    const r = run('SELECT 1; SELCT 2;')
    expect(r.results).toHaveLength(1)
    expect(r.error).toContain('syntax error')
  })

  it('understands AUTO_INCREMENT keys and enforces foreign keys of new tables', () => {
    const create = 'CREATE TABLE notiz (id INT PRIMARY KEY AUTO_INCREMENT, kunde_id INT NOT NULL, FOREIGN KEY (kunde_id) REFERENCES kunde(id));'
    const r = run(`${create} INSERT INTO notiz (kunde_id) VALUES (1), (2);`)
    expect(r.error).toBeNull()
    expect(r.state.notiz!.rows).toEqual([[1, 1], [2, 2]])
    expect(run(`${create} INSERT INTO notiz (kunde_id) VALUES (99);`).error).toContain('FOREIGN KEY')
  })
})

describe('compareSqlRuns', () => {
  it('ignores aliases, column order and, without ORDER BY, row order', () => {
    const solution = 'SELECT k.name, a.preis FROM kunde k INNER JOIN auftrag a ON a.kunde_id = k.id'
    expect(compare('SELECT preis, name FROM auftrag, kunde WHERE kunde.id = kunde_id ORDER BY preis DESC', solution)).toBe('same')
    expect(compare('SELECT name AS n, preis FROM auftrag JOIN kunde ON kunde.id = kunde_id', solution)).toBe('same')
    expect(compare('SELECT name, preis FROM kunde LEFT JOIN auftrag ON kunde.id = kunde_id', solution)).toBe('different')
  })

  it('checks the order if the solution sorts', () => {
    expect(compare('SELECT name FROM kunde', 'SELECT name FROM kunde ORDER BY name DESC')).toBe('order')
  })

  it('compares the data left behind for INSERT, UPDATE and DELETE', () => {
    const solution = 'UPDATE kunde SET plz = \'99086\' WHERE id = 2'
    expect(compare('UPDATE kunde SET plz = \'99086\' WHERE name = \'Brandt\'', solution)).toBe('same')
    expect(compare('UPDATE kunde SET plz = \'99086\'', solution)).toBe('different')
    expect(compare('SELECT * FROM kunde', solution)).toBe('different')
  })

  it('reports errors, empty answers and unusable solutions', () => {
    expect(compare('SELECT nme FROM kunde', 'SELECT name FROM kunde')).toBe('error')
    expect(compare('', 'SELECT name FROM kunde')).toBe('empty')
    expect(compare('SELECT 1', 'GRANT SELECT ON kunde TO x')).toBe('unknown')
  })
})

describe('sql-answer blocks', () => {
  const table = (id: string, sqlName: string | undefined, columns = ['id']) => ({ id, type: 'table', ...(sqlName ? { sqlName } : {}), table: { columns, rows: [] } })
  const answer = { id: 'q', type: 'sql-answer', label: 'a)', allowRun: true, solution: 'SELECT geheim' }

  it('hides the solution but keeps the table names for students', () => {
    const student = toStudentContent(examContentSchema.parse({ title: 'T', blocks: [table('t', 'kunde'), table('u', undefined), answer] }))
    expect(JSON.stringify(student)).not.toContain('geheim')
    expect(sqlTables(student.blocks).map(t => t.name)).toEqual(['kunde'])
    expect(sanitizeAnswers(student.blocks, { q: 'SELECT 1' })).toEqual({ q: 'SELECT 1' })
  })

  it('does not add keys to tables stored before sqlName existed', () => {
    const parsed = examContentSchema.parse({ title: 'T', blocks: [table('t', undefined)] })
    expect('sqlName' in parsed.blocks[0]!).toBe(false)
  })

  it('rejects invalid or duplicate table names and unusable columns', () => {
    const ok = (blocks: unknown[]) => examContentSchema.safeParse({ title: 'T', blocks }).success
    expect(ok([table('t', 'a b')])).toBe(false)
    expect(ok([table('t', 'kunde'), table('u', 'Kunde')])).toBe(false)
    expect(ok([table('t', 'kunde', ['id', 'ID'])])).toBe(false)
    expect(ok([table('t', 'kunde', ['id', 'name'])])).toBe(true)
  })

  it('warns if there is no table to run against', () => {
    const warnings = (blocks: unknown[]) => examWarnings(examContentSchema.parse({ title: 'T', blocks })).map(w => w.message).join()
    expect(warnings([table('t', undefined), answer])).toContain('SQL-Namen')
    expect(warnings([table('t', 'kunde'), answer])).not.toContain('SQL-Namen')
  })
})
