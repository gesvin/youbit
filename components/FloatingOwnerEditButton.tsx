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
  const [lang, setLang] = useState<'es' | 'en'>('es')
  const supabase = createClient()

  useEffect(() => {
    setLang(getInitialLanguage())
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
          <Settings className="w-4 h-4 animate-spin" />
          <span>Editar mi tarjeta</span>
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