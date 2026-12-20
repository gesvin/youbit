// components/FloatingOwnerEditButton.tsx
'use client'

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import Link from 'next/link'
import { Settings, ScanLine } from 'lucide-react'
import QRScannerModal from '@/components/QRScannerModal'
import { translations, getInitialLanguage } from '@/lib/i18n'

export default function FloatingOwnerEditButton({ profileId }: { profileId: string }) {
  const [isOwner, setIsOwner] = useState(false)
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [lang, setLang] = useState<'es' | 'en'>('en')
  const supabase = createClient()

  useEffect(() => {
    const readDashboardLang = (): 'es' | 'en' => {
      const rows = document.cookie.split('; ')
      for (const prefix of ['youbit_dash_lang=', 'youbit_lang=']) {
        const match = rows.find((row) => row.startsWith(prefix))
        const cookieLang = match?.split('=')[1]
        if (cookieLang === 'es' || cookieLang === 'en') return cookieLang
      }
      try {
        const saved = window.localStorage.getItem('youbit_dash_lang')
        if (saved === 'es' || saved === 'en') return saved
      } catch {
        // Ignora errores de almacenamiento
      }
      return getInitialLanguage()
    }

    const syncLang = (event?: Event) => {
      const detail =
        event && 'detail' in event
          ? (event as CustomEvent<'es' | 'en'>).detail
          : undefined
      if (detail === 'es' || detail === 'en') {
        setLang(detail)
        return
      }
      setLang(readDashboardLang())
    }

    syncLang()
    window.addEventListener('youbit:dash-lang-change', syncLang)
    window.addEventListener('youbit:lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:dash-lang-change', syncLang)
      window.removeEventListener('youbit:lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [])

  useEffect(() => {
    async function checkOwnerSession() {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user?.id === profileId) {
        setIsOwner(true)
      }
    }
    void checkOwnerSession()
  }, [profileId, supabase])

  if (!isOwner) return null

  const t = translations[lang]

  return (
    <>
      <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsScannerOpen(true)}
          className="bg-slate-900/95 hover:bg-slate-800 text-blue-300 text-xs font-semibold py-3 px-3.5 rounded-full shadow-2xl flex items-center gap-1.5 border border-blue-500/35 transition-all cursor-pointer"
        >
          <ScanLine className="w-4 h-4 text-blue-400" />
          <span>{t.scanQrButton}</span>
        </button>

        <Link
          href="/dashboard"
          className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold py-3 px-4 rounded-full shadow-2xl flex items-center gap-2 border border-blue-400/30 transition-all transform hover:scale-105"
        >
          <Settings className="w-4 h-4" />
          <span>{t?.profileViewPublicCardButton ?? (lang === 'es' ? 'Editar mi tarjeta' : 'Edit my card')}</span>
        </Link>
      </div>

      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        lang={lang}
      />
    </>
  )
}