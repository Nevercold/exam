// Ends the session here and returns where the browser goes next: the provider's logout page, which ends the
// session there too (shared computers!) and sends the browser back to /login.
export default defineEventHandler(async (event) => {
  const { secure } = await getUserSession(event)
  await clearUserSession(event)
  return { redirect: await oidcLogoutUrl(event, secure?.idToken) ?? '/login' }
})
