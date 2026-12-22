// Fake OpenID provider for local development and smoke tests: no passwords, pick a user and you are logged in.
// NEVER expose it. Usage: pnpm mock-oidc, then set the NUXT_OAUTH_OIDC_* values from .env.example.
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

const port = Number(process.env.PORT ?? 3999)
const issuer = `http://localhost:${port}`

const users = {
  admin: { sub: 'mock-admin', name: 'Admin', email: 'admin@example.org', email_verified: true, groups: ['admin'], picture: `${issuer}/picture.svg` },
  teacher: { sub: 'mock-teacher', name: 'Lehrkraft', email: 'teacher@example.org', email_verified: true, groups: [] },
  unverified: { sub: 'mock-unverified', name: 'Unverifiziert', email: 'unverified@example.org', email_verified: false, groups: [] },
}
const codes = new Map()
const tokens = new Map()

createServer(async (req, res) => {
  const url = new URL(req.url, issuer)
  const json = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))

  if (url.pathname === '/.well-known/openid-configuration') {
    return json(200, {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
      end_session_endpoint: `${issuer}/end-session`,
    })
  }

  if (url.pathname === '/authorize') {
    const p = url.searchParams
    const user = p.get('user')
    if (!Object.hasOwn(users, user ?? '')) {
      const links = Object.keys(users).map(u => `<p><a href="?${new URLSearchParams([...p, ['user', u]]).toString().replaceAll('&', '&amp;')}">${u}</a></p>`)
      return res.writeHead(200, { 'content-type': 'text/html' }).end(`<h1>Mock login</h1>${links.join('')}`)
    }
    const code = randomUUID()
    codes.set(code, { user, nonce: p.get('nonce'), challenge: p.get('code_challenge'), clientId: p.get('client_id') })
    const back = new URL(p.get('redirect_uri'))
    back.searchParams.set('code', code)
    back.searchParams.set('state', p.get('state') ?? '')
    return res.writeHead(302, { location: back.toString() }).end()
  }

  if (url.pathname === '/token' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const p = new URLSearchParams(body)
    const grant = codes.get(p.get('code'))
    codes.delete(p.get('code'))
    const challenge = createHash('sha256').update(p.get('code_verifier') ?? '').digest('base64url')
    if (!grant || grant.challenge !== challenge) return json(400, { error: 'invalid_grant' })
    const token = randomUUID()
    tokens.set(token, grant.user)
    const part = data => Buffer.from(JSON.stringify(data)).toString('base64url')
    const idToken = `${part({ alg: 'none' })}.${part({ iss: issuer, aud: grant.clientId, nonce: grant.nonce, ...users[grant.user] })}.mock`
    return json(200, { access_token: token, token_type: 'Bearer', id_token: idToken })
  }

  if (url.pathname === '/picture.svg') {
    return res.writeHead(200, { 'content-type': 'image/svg+xml' })
      .end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#059669"/><circle cx="5" cy="5" r="3" fill="#fff"/></svg>')
  }

  if (url.pathname === '/end-session') {
    const back = url.searchParams.get('post_logout_redirect_uri')
    if (!url.searchParams.get('id_token_hint') || !back) return json(400, { error: 'invalid_request' })
    return res.writeHead(302, { location: back }).end()
  }

  if (url.pathname === '/userinfo') {
    const user = tokens.get(req.headers.authorization?.replace('Bearer ', ''))
    return user ? json(200, users[user]) : json(401, { error: 'invalid_token' })
  }
  json(404, { error: 'not_found' })
}).listen(port, '127.0.0.1', () => console.log(`Mock OpenID provider: ${issuer}`))
