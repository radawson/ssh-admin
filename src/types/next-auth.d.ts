import 'next-auth'

declare module 'next-auth' {
  interface Session {
    authTime?: number
    user: {
      id: string
      email: string
      name: string
      role: 'ADMIN'
    }
  }

  interface User {
    id: string
    role: 'ADMIN'
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'ADMIN'
    authTime?: number
  }
}
