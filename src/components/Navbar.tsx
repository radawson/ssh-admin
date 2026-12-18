'use client'

import { signOut, useSession } from 'next-auth/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { KeyRound, LayoutDashboard, LogOut, RefreshCw, ScrollText, Server, Settings, Users, Waypoints } from 'lucide-react'
import ThemeToggle from '@/components/ThemeToggle'

const links = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/users', label: 'Users', icon: Users },
  { href: '/groups', label: 'Groups', icon: Users },
  { href: '/keys', label: 'Keys', icon: KeyRound },
  { href: '/servers', label: 'Servers', icon: Server },
  { href: '/deploy', label: 'Deploy', icon: Waypoints },
  { href: '/sync', label: 'Sync', icon: RefreshCw },
  { href: '/audit', label: 'Audit', icon: ScrollText },
  { href: '/settings', label: 'Settings', icon: Settings },
]

export default function Navbar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  if (!session) return null

  return (
    <nav className="bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex justify-between items-center gap-4 min-h-16 py-2">
          <div className="flex items-center gap-4 min-w-0">
            <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
              <KeyRound className="text-primary-600" size={22} />
              <span className="text-lg font-bold text-primary-600">SSH Admin</span>
            </Link>
            <div className="flex flex-wrap gap-1">
              {links.map((link) => {
                const Icon = link.icon
                const active = pathname === link.href || pathname?.startsWith(`${link.href}/`)
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium ${
                      active ? 'bg-primary-100 text-primary-700' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <Icon size={16} />
                    {link.label}
                  </Link>
                )
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-gray-900">{session.user?.name}</p>
              <p className="text-xs text-gray-500">Admin</p>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-md"
              title="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
