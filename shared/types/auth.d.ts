declare module '#auth-utils' {
  interface User {
    id: string
    name: string
    email: string
    isAdmin: boolean
  }

  // Server only, never sent to the client
  interface SecureSessionData {
    idToken?: string
  }
}

export {}
