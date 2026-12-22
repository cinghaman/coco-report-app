'use client'

import { useRouter } from 'next/navigation'
import { supabase, type User } from '@/lib/supabase'
import { useProfile } from '@/lib/use-profile'
import Header from '@/components/layout/Header'
import Notice from '@/components/ui/Notice'
import Spinner from '@/components/ui/Spinner'

/** Signed-in page: loads the profile, checks access and draws the header. */
export default function AppPage({
  allow,
  title,
  description,
  width = 'max-w-7xl',
  children,
}: {
  allow?: (user: User) => boolean
  title?: string
  description?: string
  width?: string
  children: (user: User) => React.ReactNode
}) {
  const router = useRouter()
  const { profile, error } = useProfile(allow)

  if (error) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-16">
        <Notice tone="error">
          We couldn&apos;t load your account. Check your connection and try again.
        </Notice>
        <div className="flex gap-4 text-sm font-medium text-emerald-700">
          <button type="button" onClick={() => window.location.reload()} className="hover:underline">
            Try again
          </button>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut()
              router.replace('/login')
            }}
            className="hover:underline"
          >
            Sign out
          </button>
        </div>
      </main>
    )
  }

  if (!profile) return <Spinner fullPage />

  return (
    <>
      <Header user={profile} />
      <main className={`${width} mx-auto px-4 py-6 sm:px-6 lg:px-8`}>
        {title && (
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">{title}</h1>
            {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
          </div>
        )}
        {children(profile)}
      </main>
    </>
  )
}
