import { describe, expect, it } from 'vitest'
import { buildLogoutUrl, OidcError, parseOidcClaims, planOidcLogin } from '../server/utils/oidc'
import { safeRedirectPath } from '../shared/utils/redirect'

const claims = { sub: 's1', email: ' Max@Schule.DE ', email_verified: true, name: 'Max', groups: ['admin'] }
const code = (fn: () => unknown) => {
  try {
    fn()
  }
  catch (err) {
    if (err instanceof OidcError) return err.code
    throw err
  }
}

describe('parseOidcClaims', () => {
  it('normalizes the email and maps the admin group', () => {
    expect(parseOidcClaims(claims, 'admin')).toEqual({ sub: 's1', email: 'max@schule.de', emailVerified: true, name: 'Max', isAdmin: true, picture: null })
  })

  it('never grants admin without the group', () => {
    expect(parseOidcClaims({ ...claims, groups: undefined }, 'admin').isAdmin).toBe(false)
    expect(parseOidcClaims({ ...claims, groups: 'admin' }, 'admin').isAdmin).toBe(false)
    expect(parseOidcClaims({ ...claims, groups: [''] }, '').isAdmin).toBe(false)
  })

  it('treats a missing email_verified as unverified', () => {
    expect(parseOidcClaims({ ...claims, email_verified: undefined }, 'x').emailVerified).toBe(false)
  })

  it('takes over the picture, but ignores unusable ones', () => {
    const picture = (value: unknown) => parseOidcClaims({ ...claims, picture: value }, 'x').picture
    expect(picture('https://id.example.org/api/users/1/profile-picture.png')).toBe('https://id.example.org/api/users/1/profile-picture.png')
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AA', '/relative.png', `https://id.example.org/${'x'.repeat(300)}`, '', 5, undefined]) {
      expect(picture(bad)).toBe(null)
    }
  })

  it('reports missing claims', () => {
    expect(code(() => parseOidcClaims({ sub: 's1' }, 'x'))).toBe('no-email')
    expect(code(() => parseOidcClaims({ email: 'a@b.de' }, 'x'))).toBe('failed')
  })
})

describe('planOidcLogin', () => {
  const profile = parseOidcClaims(claims, 'admin')
  const unverified = { ...profile, emailVerified: false }
  const legacy = { id: 'u1', oidcSub: null, active: true }
  const linked = { id: 'u1', oidcSub: 's1', active: true }
  const other = { id: 'u2', oidcSub: 's2', active: true }

  it('creates unknown accounts', () => {
    expect(planOidcLogin(profile, undefined, undefined)).toEqual({ action: 'create' })
  })

  it('links accounts from before OpenID only by verified email', () => {
    expect(planOidcLogin(profile, undefined, legacy)).toEqual({ action: 'update', id: 'u1', updateEmail: false })
    expect(code(() => planOidcLogin(unverified, undefined, legacy))).toBe('email-unverified')
  })

  it('never links an account that belongs to another identity', () => {
    expect(code(() => planOidcLogin(profile, undefined, other))).toBe('email-taken')
  })

  it('finds linked accounts by sub and keeps the email if the new one is taken', () => {
    expect(planOidcLogin(unverified, linked, undefined)).toEqual({ action: 'update', id: 'u1', updateEmail: true })
    expect(planOidcLogin(profile, linked, other)).toEqual({ action: 'update', id: 'u1', updateEmail: false })
  })

  it('rejects deactivated accounts', () => {
    expect(code(() => planOidcLogin(profile, { ...linked, active: false }, undefined))).toBe('inactive')
    expect(code(() => planOidcLogin(profile, undefined, { ...legacy, active: false }))).toBe('inactive')
  })
})

describe('buildLogoutUrl', () => {
  it('adds the parameters and keeps an existing query', () => {
    const url = new URL(buildLogoutUrl('https://id.example.org/end?x=1', { idToken: 'a.b.c', clientId: 'exam', returnTo: 'https://exam.example.org/login' }))
    expect(Object.fromEntries(url.searchParams)).toEqual({
      x: '1', id_token_hint: 'a.b.c', client_id: 'exam', post_logout_redirect_uri: 'https://exam.example.org/login',
    })
  })
})

describe('safeRedirectPath', () => {
  it('keeps local paths', () => {
    expect(safeRedirectPath('/oauth/authorize?a=1&b=2')).toBe('/oauth/authorize?a=1&b=2')
  })

  it.each(['//evil.org', '/\\evil.org', '/\t/evil.org', '/.//evil.org', 'https://evil.org', '', undefined, ['/x']])('rejects %j', (raw) => {
    expect(safeRedirectPath(raw)).toBe('/exams')
  })
})
