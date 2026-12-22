import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import * as schema from '../db/schema'

export const tables = schema

type Db = ReturnType<typeof createDb>

let db: Db | undefined
let ready: Promise<void> | undefined

function createDb(url: string) {
  return drizzle({ connection: { url }, schema, casing: 'snake_case' })
}

export function useDb(): Db {
  if (!db) {
    const url = useRuntimeConfig().databaseUrl
    if (url.startsWith('file:')) mkdirSync(dirname(resolve(url.slice('file:'.length))), { recursive: true })
    db = createDb(url)
  }
  return db
}

/** Runs migrations exactly once. Awaited by the plugin and the middleware. */
export function ensureDb(): Promise<void> {
  ready ??= (async () => {
    const db = useDb()
    await db.run('PRAGMA journal_mode = WAL')
    await db.run('PRAGMA foreign_keys = ON')
    await migrate(db, { migrationsFolder: resolve(process.cwd(), 'server/db/migrations') })
  })()
  return ready
}
