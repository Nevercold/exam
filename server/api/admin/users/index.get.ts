import { asc } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const rows = await useDb().select().from(tables.users).orderBy(asc(tables.users.name))

  return rows.map(user => ({ ...toPublicUser(user), linked: !!user.oidcSub }))
})
