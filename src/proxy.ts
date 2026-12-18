import { withAuth } from 'next-auth/middleware'
import { NextResponse } from 'next/server'

const PUBLIC_PREFIXES = ['/login', '/api/auth', '/api/runner', '/api/internal/maintenance']

export default withAuth(
  function middleware() {
    return NextResponse.next()
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        const path = req.nextUrl.pathname
        if (path === '/' || PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return true
        return !!token && token.role === 'ADMIN'
      },
    },
  },
)

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
