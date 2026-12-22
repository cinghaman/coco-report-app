'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { supabase, type User } from '@/lib/supabase'
import { canManageUsers, canSeeFinancialTotals, canUseCashReports } from '@/lib/venue-access'

export default function Header({ user }: { user: User }) {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState<'nav' | 'account' | null>(null)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) {
        setOpen(null)
      }
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', close)
    }
  }, [open])

  const links = [
    { href: '/dashboard', label: 'Dashboard', show: true },
    { href: '/reports/new', label: 'New Report', show: true },
    { href: '/cash-report', label: 'Cash Report', show: canUseCashReports(user) },
    { href: '/analytics', label: 'Financial Report', show: canSeeFinancialTotals(user) },
    { href: '/admin', label: 'Admin', show: canManageUsers(user) },
  ].filter((link) => link.show)

  const renderLinks = (className: string) =>
    links.map(({ href, label }) => {
      const active = pathname === href || pathname.startsWith(`${href}/`)
      return (
        <Link
          key={href}
          href={href}
          onClick={() => setOpen(null)}
          aria-current={active ? 'page' : undefined}
          className={`rounded-md px-3 py-2 font-medium ${className} ${
            active ? 'bg-emerald-50 text-emerald-800' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
          }`}
        >
          {label}
        </Link>
      )
    })

  const signOut = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  const name = user.display_name || user.email

  return (
    <header ref={ref} className="border-b border-gray-200 bg-white shadow-sm">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link href="/dashboard" className="text-xl font-bold text-gray-900">
            Coco Reporting
          </Link>

          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {renderLinks('text-sm')}
          </nav>

          <div className="flex items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpen(open === 'account' ? null : 'account')}
                aria-expanded={open === 'account'}
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-full p-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 font-medium text-white">
                  {name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden font-medium text-gray-700 lg:block">{name}</span>
              </button>
              {open === 'account' && (
                <div className="absolute right-0 z-50 mt-2 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-lg">
                  <div className="border-b border-gray-100 px-4 py-2 text-sm text-gray-700">
                    <div className="truncate font-medium">{name}</div>
                    <div className="text-xs capitalize text-gray-500">{user.role}</div>
                  </div>
                  <button
                    type="button"
                    onClick={signOut}
                    className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setOpen(open === 'nav' ? null : 'nav')}
              aria-expanded={open === 'nav'}
              aria-label="Menu"
              className="rounded-md p-2 text-gray-600 hover:bg-gray-50 md:hidden"
            >
              <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>

        {open === 'nav' && (
          <nav aria-label="Main" className="flex flex-col gap-1 border-t border-gray-200 py-3 md:hidden">
            {renderLinks('text-base')}
          </nav>
        )}
      </div>
    </header>
  )
}
