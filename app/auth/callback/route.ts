import { NextRequest, NextResponse } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'

export async function GET(request: NextRequest) {
    const isDev = process.env.NODE_ENV === 'development'
    const rawUrl = new URL(request.url)

    let origin = rawUrl.origin
    let isLocalhost = rawUrl.hostname === 'localhost' || rawUrl.hostname === '127.0.0.1'

    if (isDev) {
        const forwardedHost = request.headers.get('x-forwarded-host')
        const hostHeader = forwardedHost || request.headers.get('host') || rawUrl.host
        const proto = request.headers.get('x-forwarded-proto') || rawUrl.protocol.replace(':', '')
        origin = `${proto}://${hostHeader}`
        const hostnameOnly = hostHeader.split(':')[0]
        isLocalhost =
            proto === 'http' ||
            hostnameOnly === 'localhost' ||
            hostnameOnly === '127.0.0.1' ||
            hostnameOnly === '0.0.0.0' ||
            hostnameOnly.startsWith('192.168.') ||
            hostnameOnly.startsWith('10.')
    }

    const code = rawUrl.searchParams.get('code')

    if (!code) {
        return NextResponse.redirect(
            isDev ? new URL('/login?error=no_code', origin) : new URL('/login?error=no_code', request.url)
        )
    }

    let response = NextResponse.redirect(
        isDev ? new URL('/dashboard', origin) : new URL('/dashboard', request.url)
    )

    // v880: la race condition de @supabase/ssr en next.js 15.
    // setAll se dispara como microtarea asincrona DESPUES de que el handler retorna.
    // esta promise bloquea el return hasta que setAll escriba las cookies en el response.
    let resolveSetAll!: () => void
    const setAllCompleted = new Promise<void>(resolve => { resolveSetAll = resolve })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        // Protocolo Platinum: Persistencia extrema (30 días)
                        const extendedOptions = {
                            ...options,
                            maxAge: 60 * 60 * 24 * 30,
                            // en localhost http (o red local en dev), desactivar Secure para que el browser acepte las cookies
                            ...(isLocalhost ? { secure: false, sameSite: 'lax' as const } : {})
                        }
                        response.cookies.set(name, value, extendedOptions)
                    })
                    resolveSetAll()
                },
            },
        }
    )

    const { data: sessionData, error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
        console.error('[auth] error en callback:', error.message)
        return NextResponse.redirect(
            isDev
                ? new URL(`/login?error=${encodeURIComponent(error.message)}`, origin)
                : new URL(`/login?error=${encodeURIComponent(error.message)}`, request.url)
        )
    }

    // esperar hasta 2 segundos a que setAll se dispare y escriba las cookies en el response
    await Promise.race([
        setAllCompleted,
        new Promise<void>(resolve => setTimeout(resolve, 2000))
    ])

    return response
}
