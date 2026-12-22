import { z } from 'zod'

// Shared validation for client forms and server endpoints

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Ungültige E-Mail-Adresse').max(200))

export const updateUserSchema = z.object({
  active: z.boolean(),
})

export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1, 'Name fehlt').max(60, 'Maximal 60 Zeichen'),
  expiresInDays: z.literal([30, 90, 365], 'Ungültige Gültigkeitsdauer'),
})

/** Selectable token lifetimes in days. */
export const API_TOKEN_LIFETIMES = [...createApiTokenSchema.shape.expiresInDays.values]

export type CreateApiTokenInput = z.infer<typeof createApiTokenSchema>
