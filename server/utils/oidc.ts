import type { H3Event } from 'h3'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { emailSchema } from '../../shared/utils/schemas'
import type { User } from '../db/schema'

// Teacher login via OpenID Connect (e.g. Pocket ID). The provider decides who may log in and who is admin.

export type OidcLoginError = 'config' | 'cancelled' | 'failed' | 'no-email' | 'email-unverified' | 'email-taken' | 'inactive'

export class OidcError extends Error {
  constructor(public code: OidcLoginError) {
    super(`OIDC login: ${code}`)
  }
}

const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  email: emailSchema,
  email_verified: z.boolean().optional().catch(undefined),
  name: z.string().trim().optional().catch(undefined),
  preferred_username: z.string().trim().optional().catch(undefined),
  groups: z.array(z.string()).optional().catch(undefined),
  // Short, because it is part of the session cookie (4 KB limit). An unusable picture must never block the login
  picture: z.url({ protocol: /^https?$/ }).max(300).optional().catch(undefined),
})

/** Validates the userinfo response. Being admin depends only on the group, so a missing claim means "no admin". */
export function parseOidcClaims(raw: unknown, adminGroup: string) {
  const parsed = claimsSchema.safeParse(raw)
  if (!parsed.success) {
    throw new OidcError(parsed.error.issues.some(i => i.path[0] === 'email') ? 'no-email' : 'failed')
  }
  const c = parsed.data
  return {
    sub: c.sub,
    email: c.email,
    emailVerified: c.email_verified === true,
    name: (c.name || c.preferred_username || c.email).slice(0, 100),
    isAdmin: !!adminGroup && !!c.groups?.includes(adminGroup),
    // null (not undefined), so that a picture removed at the provider is removed here too
    picture: c.picture ?? null,
  }
}
export type OidcProfile = ReturnType<typeof parseOidcClaims>

type Account = Pick<User, 'id' | 'oidcSub' | 'active'>
export type OidcLoginPlan
  = | { action: 'create' }
    | { action: 'update', id: string, updateEmail: boolean }

/**
 * Decides which account a login belongs to. Accounts from before OpenID (no `oidcSub`) are linked by email,
 * but only if the provider verified it: users can often edit their own email there, so linking an unverified
 * one would allow taking over a colleague's account.
 */
export function planOidcLogin(profile: OidcProfile, bySub: Account | undefined, byEmail: Account | undefined): OidcLoginPlan {
  if (bySub) {
    if (!bySub.active) throw new OidcError('inactive')
    // The new email may belong to another account: keep the old one then, `sub` is what counts
    return { action: 'update', id: bySub.id, updateEmail: !byEmail || byEmail.id === bySub.id }
  }
  if (!byEmail) return { action: 'create' }
  // Simplification: one provider at a time; after switching providers, `oidc_sub` must be cleared manually
  if (byEmail.oidcSub) throw new OidcError('email-taken')
  if (!profile.emailVerified) throw new OidcError('email-unverified')
  if (!byEmail.active) throw new OidcError('inactive')
  return { action: 'update', id: byEmail.id, updateEmail: false }
}

/** Finds, links or creates the account and takes over name, email, picture and admin role from the provider. */
export async function loginWithOidc(profile: OidcProfile): Promise<User> {
  const db = useDb()
  const t = tables.users
  const bySub = await db.select().from(t).where(eq(t.oidcSub, profile.sub)).get()
  const byEmail = await db.select().from(t).where(eq(t.email, profile.email)).get()
  const plan = planOidcLogin(profile, bySub, byEmail)
  const { sub: oidcSub, name, email, isAdmin, picture } = profile

  if (plan.action === 'create') return await db.insert(t).values({ oidcSub, name, email, isAdmin, picture }).returning().get()
  return await db.update(t)
    .set({ oidcSub, name, isAdmin, picture, ...(plan.updateEmail ? { email } : {}) })
    .where(eq(t.id, plan.id))
    .returning().get()
}

export function oidcConfigured(): boolean {
  const { clientId, clientSecret, openidConfig } = useRuntimeConfig().oauth.oidc
  return !!(clientId && clientSecret && openidConfig)
}

/** OpenID Connect RP-Initiated Logout request. */
export function buildLogoutUrl(endpoint: string, opts: { idToken: string, clientId: string, returnTo: string }): string {
  const url = new URL(endpoint)
  url.searchParams.set('id_token_hint', opts.idToken)
  url.searchParams.set('client_id', opts.clientId)
  url.searchParams.set('post_logout_redirect_uri', opts.returnTo)
  return url.toString()
}

/** Logout URL at the provider, or null if it has none or can't be reached (then only the local session ends). */
export async function oidcLogoutUrl(event: H3Event, idToken: string | undefined): Promise<string | null> {
  const { clientId, openidConfig, redirectURL } = useRuntimeConfig().oauth.oidc
  if (!idToken || !clientId || !openidConfig) return null
  try {
    const discovery = await $fetch<{ end_session_endpoint?: string }>(openidConfig as string, { timeout: 3000, retry: 0 })
    if (!discovery.end_session_endpoint) return null
    const returnTo = new URL('/login', redirectURL || oauthIssuer(event)).toString()
    return buildLogoutUrl(discovery.end_session_endpoint, { idToken, clientId, returnTo })
  }
  catch {
    return null
  }
}
