'use client'

import Navbar from '@/components/Navbar'

export default function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 py-6">{children}</main>
    </>
  )
}
