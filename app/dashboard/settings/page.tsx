// app/dashboard/settings/page.tsx
'use client'
import React, { useState, useEffect } from 'react'
import Logo from '@/components/Logo'
import { translations, getInitialLanguage } from '@/lib/i18n'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'

function readDashboardLanguage(): 'es' | 'en' {
  if (typeof document !== 'undefined') {
    const cookieMatch = document.cookie
      .split('; ')
      .find((row) => row.startsWith('youbit_dash_lang='))
    const cookieValue = cookieMatch?.split('=')[1]
    if (cookieValue === 'es' || cookieValue === 'en') return cookieValue
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('youbit_dash_lang')
      if (saved === 'es' || saved === 'en') return saved
    } catch {
      // Ignora errores de almacenamiento
    }
  }
  return getInitialLanguage()
}

function persistDashboardLanguageCookie(lang: 'es' | 'en') {
  if (typeof document === 'undefined') return
  const secureAttr =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? '; Secure'
      : ''
  document.cookie = `youbit_dash_lang=${lang}; path=/; max-age=31536000; SameSite=Lax${secureAttr}`
}

export default function SettingsPage() {
  const router = useRouter()
  const [lang, setLang] = useState<'es' | 'en'>('en')
  const [loadingLogout, setLoadingLogout] = useState(false)

  useEffect(() => {
    const initialLang = readDashboardLanguage()
    setLang(initialLang)
    persistDashboardLanguageCookie(initialLang)
  }, [])

  const t = translations?.[lang] ?? translations?.en

  const handleToggleLanguage = () => {
    const nextLang: 'es' | 'en' = lang === 'es' ? 'en' : 'es'
    setLang(nextLang)
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('youbit_dash_lang', nextLang)
      } catch {
        // Ignora errores de almacenamiento
      }
      persistDashboardLanguageCookie(nextLang)
      window.dispatchEvent(new CustomEvent('youbit:dash-lang-change', { detail: nextLang }))
      router.refresh()
    }
  }

  const handleSignOut = async () => {
    try {
      setLoadingLogout(true)
      const supabase = createClient() // <--- Instanciamos el cliente aquí
      await supabase.auth.signOut()
      router.push('/login')
    } catch (error) {
      console.error('Error al cerrar sesión:', error)
      setLoadingLogout(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-start p-6 bg-[#0F172A] text-white pb-24 overflow-x-hidden">
      <div className="w-full max-w-md space-y-6 pt-6">
        <div className="flex justify-center">
          <Logo size="sm" variant="light" />
        </div>
        
        <div className="bg-[#1E293B] p-6 rounded-2xl shadow-lg border border-slate-800 space-y-4">
          <h2 className="text-lg font-bold text-white">{t?.settingsTitle ?? 'PWA Settings'}</h2>
          
          <div className="space-y-3 text-sm text-slate-300">
            <div className="flex justify-between items-center py-2 border-b border-slate-700">
              <span>{t?.languageLabel ?? 'Language (i18n)'}</span>
              <button
                type="button"
                onClick={handleToggleLanguage}
                aria-label={t?.languageSwitchAriaLabel ?? 'Switch application language'}
                className="inline-flex min-h-11 items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold uppercase transition-colors cursor-pointer"
              >
                <span className={lang === 'es' ? 'text-blue-400' : 'text-slate-400'}>
                  ES
                </span>
                <span className="text-slate-600">/</span>
                <span className={lang === 'en' ? 'text-blue-400' : 'text-slate-400'}>
                  EN
                </span>
              </button>
            </div>
            
            <div className="flex justify-between items-center py-2 border-b border-slate-700">
              <span>{t?.offlineModeLabel ?? 'Offline Mode'}</span>
              <span className="text-emerald-400 font-semibold">{t?.offlineStatus ?? 'Active'}</span>
            </div>
          </div>

          {/* Botón de Cerrar Sesión */}
          <div className="pt-4">
            <button
              onClick={handleSignOut}
              disabled={loadingLogout}
              className="w-full min-h-11 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-medium text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 transition-all duration-200 disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              <span>{loadingLogout ? (t?.logoutSubmitting ?? 'Signing out...') : (t?.logoutButton ?? 'Sign Out')}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}