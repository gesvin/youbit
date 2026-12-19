// lib/i18n.server.ts
import 'server-only'
import { cookies, headers } from 'next/headers'
import { translations } from '@/lib/i18n'

export type AppLanguage = 'es' | 'en'

export function detectLanguageFromAcceptLanguage(
  acceptLanguage: string | null
): AppLanguage {
  if (!acceptLanguage) return 'en'

  const entries = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [rawTag, ...params] = part.trim().split(';')
      const qParam = params.find((p) => p.trim().startsWith('q='))
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1
      return {
        lang: rawTag.trim().toLowerCase(),
        q: Number.isNaN(q) ? 1 : q,
        index,
      }
    })
    .filter((entry) => entry.lang.length > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.index - b.index))

  for (const entry of entries) {
    if (entry.lang === 'es' || entry.lang.startsWith('es-')) return 'es'
    if (entry.lang === 'en' || entry.lang.startsWith('en-')) return 'en'
  }

  return 'en'
}

export async function resolveServerLanguage(): Promise<AppLanguage> {
  try {
    const cookieStore = await cookies()
    const saved = cookieStore.get('youbit_lang')?.value
    if (saved === 'es' || saved === 'en') return saved
  } catch {
    // Continúa hacia Accept-Language
  }

  try {
    const headerStore = await headers()
    return detectLanguageFromAcceptLanguage(headerStore.get('accept-language'))
  } catch {
    return 'en'
  }
}

export function getSafeServerTranslations(lang: AppLanguage) {
  return translations?.[lang] ?? translations?.en ?? translations?.es
}