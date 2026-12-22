const BASE = 'http://exam.invalid'

/** Path to continue with after the login. Anything that could leave this site (`//host`, `/\host`, …) → `/exams`. */
export function safeRedirectPath(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/exams'
  try {
    // Parse like the browser does: it treats `\` as `/` and drops tabs and newlines
    const url = new URL(raw, BASE)
    const path = url.pathname + url.search + url.hash
    return url.origin === BASE && !path.startsWith('//') ? path : '/exams'
  }
  catch {
    return '/exams'
  }
}
