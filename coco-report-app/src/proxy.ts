import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isSuperAdminEmail } from '@/lib/super-admin'

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value)
          })
          response = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
          // Stops a CDN from caching a response that carries someone's session
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value))
        },
      },
    }
  )

  // Refresh session if expired - required for Server Components
  // https://supabase.com/docs/guides/auth/server-side/nextjs
  // Use getUser() (not getSession()) – validates JWT server-side.
  const { data: { user } } = await supabase.auth.getUser()

  const copyCookiesTo = (target: NextResponse) => {
    // Keep each cookie's own path and lifetime, or a refreshed session is lost early
    response.cookies.getAll().forEach((cookie) => target.cookies.set(cookie))
  }

  // Allow access to login, auth callback, and pending approval (no auth required)
  const path = request.nextUrl.pathname
  if (
    path.startsWith('/login') ||
    path.startsWith('/auth') ||
    path.startsWith('/pending-approval')
  ) {
    return response
  }

  // Protect app routes - redirect to login if not authenticated
  const protectedPaths = ['/dashboard', '/reports', '/admin', '/analytics', '/cash-report']
  const isProtected = protectedPaths.some((p) => path.startsWith(p))
  if (isProtected && !user) {
    const redirectRes = NextResponse.redirect(new URL('/login', request.url))
    copyCookiesTo(redirectRes)
    return redirectRes
  }

  // Check if user is approved (for authenticated users on protected routes)
  if (user && isProtected) {
    const { data: userProfile } = await supabase
      .from('users')
      .select('approved, email')
      .eq('id', user.id)
      .single()


    if (userProfile && !userProfile.approved && !isSuperAdminEmail(userProfile.email)) {
      const redirectRes = NextResponse.redirect(new URL('/pending-approval', request.url))
      copyCookiesTo(redirectRes)
      return redirectRes
    }
  }

  if (path === '/' && user) {
    const redirectRes = NextResponse.redirect(new URL('/dashboard', request.url))
    copyCookiesTo(redirectRes)
    return redirectRes
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

