// Only a warning: students must be able to finish running exams even if the teacher login is misconfigured
export default defineNitroPlugin(() => {
  if (!oidcConfigured()) {
    console.warn('[oidc] teacher login disabled: set NUXT_OAUTH_OIDC_CLIENT_ID, NUXT_OAUTH_OIDC_CLIENT_SECRET and NUXT_OAUTH_OIDC_OPENID_CONFIG')
  }
})
