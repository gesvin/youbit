import { createBrowserClient } from '@supabase/ssr'

type BrowserClient = ReturnType<typeof createBrowserClient>

const globalForSupabase = globalThis as typeof globalThis & {
  __youbitBrowserSupabaseClient?: BrowserClient
}

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

  if (typeof window === 'undefined') {
    return createBrowserClient(supabaseUrl, supabaseAnonKey)
  }

  if (!globalForSupabase.__youbitBrowserSupabaseClient) {
    globalForSupabase.__youbitBrowserSupabaseClient = createBrowserClient(
      supabaseUrl,
      supabaseAnonKey
    )
  }

  return globalForSupabase.__youbitBrowserSupabaseClient
}