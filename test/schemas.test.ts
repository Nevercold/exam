import { describe, expect, it } from 'vitest'
import { emailSchema, updateUserSchema } from '../shared/utils/schemas'

describe('schemas', () => {
  it('normalizes emails (trim + lowercase)', () => {
    expect(emailSchema.parse('  Max@Schule.DE ')).toBe('max@schule.de')
  })

  it('rejects invalid emails', () => {
    expect(emailSchema.safeParse('kein-at').success).toBe(false)
  })

  it('ignores the admin role: it comes from the OpenID provider', () => {
    expect(updateUserSchema.parse({ active: true, isAdmin: true })).toEqual({ active: true })
  })
})
