import { supabase } from '@/lib/supabase'

/** fetch() for our own API routes, with the signed-in user's access token attached. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const { data } = await supabase!.auth.getSession()
  const token = data.session?.access_token
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return fetch(path, { ...init, headers })
}
