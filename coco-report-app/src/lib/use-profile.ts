'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase, type User } from '@/lib/supabase'

/**
 * Load the signed-in user's profile. Sends signed-out visitors to the login page and
 * users who fail `allow` to the dashboard. Pass a function defined outside the component.
 */
export function useProfile(allow?: (user: User) => boolean) {
  const router = useRouter()
  const [profile, setProfile] = useState<User | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!active) return
      if (!session) return router.replace('/login')

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', session.user.id)
        .single()
      if (!active) return
      // Not a redirect to login: the session is valid, so login would send them straight back
      if (error || !data) return setError(true)
      if (allow && !allow(data)) return router.replace('/dashboard')
      setProfile(data)
    }
    load().catch(() => active && setError(true))
    return () => {
      active = false
    }
  }, [router, allow])

  return { profile, error }
}
