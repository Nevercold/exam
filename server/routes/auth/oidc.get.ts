import type { H3Event } from 'h3'
// nuxt-auth-utils types its OAuth handlers against `nuxt/server`; at runtime it is the same event
import { defineEventHandler, deleteCookie, getCookie, getQuery, sendRedirect, setCookie } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/server'

// Start and callback of the OpenID login: without `code` it redirects to the provider, which sends the
// browser back here. State, nonce and PKCE are handled by nuxt-auth-utils.
const REDIRECT_COOKIE = 'exam-login-redirect'

function fail(event: RequestEvent, code: OidcLoginError) {
  return sendRedirect(event, `/login?error=${code}`)
}

const oidcHandler = defineOAuthOidcEventHandler({
  config: { scope: ['openid', 'profile', 'email', 'groups'] },
  async onSuccess(event, { user: claims, tokens }) {
    const user = await loginWithOidc(parseOidcClaims(claims, useRuntimeConfig().oidcAdminGroup))
    // The logout needs the ID token. Browsers drop cookies over 4 KB: leave out a huge one (logout is local then)
    const idToken = tokens.id_token && tokens.id_token.length <= 1800 ? tokens.id_token : undefined
    await replaceUserSession(event, {
      user: toSessionUser(user),
      loggedInAt: Date.now(),
      ...(idToken ? { secure: { idToken } } : {}),
    })

    const target = safeRedirectPath(getCookie(event, REDIRECT_COOKIE))
    deleteCookie(event, REDIRECT_COOKIE, { path: '/auth/oidc' })
    return sendRedirect(event, target)
  },
  onError(event, error) {
    if (getQuery(event).error === 'access_denied') return fail(event, 'cancelled')
    console.error('[oidc] login failed:', error.message)
    return fail(event, 'failed')
  },
})

export default defineEventHandler(async (event) => {
  // Generous: a whole school shares one IP. Only caps the requests we send to the provider.
  rateLimit(event as unknown as H3Event, 'login-ip', 200, 15 * 60 * 1000)
  if (!oidcConfigured()) return fail(event, 'config')

  const query = getQuery(event)
  if (!query.code && !query.error) {
    setCookie(event, REDIRECT_COOKIE, safeRedirectPath(query.redirect), {
      httpOnly: true, sameSite: 'lax', secure: !import.meta.dev, maxAge: 10 * 60, path: '/auth/oidc',
    })
  }

  try {
    return await oidcHandler(event)
  }
  catch (err) {
    if (err instanceof OidcError) return fail(event, err.code)
    // e.g. provider unreachable; no claims in the log
    console.error('[oidc] login failed:', err instanceof Error ? err.message : 'unknown error')
    return fail(event, 'failed')
  }
})
