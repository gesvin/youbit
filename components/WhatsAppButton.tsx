// components/WhatsAppButton.tsx
'use client'
import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { translations } from '@/lib/i18n'

interface WhatsAppButtonProps {
  phoneNumber: string
  initialLang?: 'es' | 'en'
}

export default function WhatsAppButton({ phoneNumber, initialLang = 'en' }: WhatsAppButtonProps) {
  const [lang, setLang] = useState<'es' | 'en'>(initialLang)

  useEffect(() => {
    const readPublicOverride = (): 'es' | 'en' | null => {
      if (typeof document !== 'undefined') {
        const cookieMatch = document.cookie
          .split('; ')
          .find((row) => row.startsWith('youbit_public_lang='))
          ?.split('=')[1]
        if (cookieMatch === 'es' || cookieMatch === 'en') return cookieMatch
      }
      try {
        const saved = window.localStorage.getItem('youbit_public_lang')
        if (saved === 'es' || saved === 'en') return saved
      } catch {
        // Ignora restricciones de almacenamiento
      }
      return null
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
      setLang(readPublicOverride() ?? initialLang)
    }

    syncLang()
    window.addEventListener('youbit:public-lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:public-lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [initialLang])

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()
    const cleanPhone = phoneNumber.replace(/\D/g, '')

    const userAgent = navigator.userAgent || navigator.vendor || (window as { opera?: string }).opera || ''
    const isDesktop = /windows|win32|win64|macintosh|macintel|linux/i.test(userAgent)

    if (isDesktop) {
      window.open(`https://web.whatsapp.com/send?phone=${cleanPhone}`, '_blank', 'noopener,noreferrer')
    } else {
      window.open(`https://wa.me/${cleanPhone}`, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="w-full min-h-11 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] cursor-pointer"
    >
      <MessageCircle className="w-4 h-4" />
      <span>{translations?.[lang]?.whatsappButtonLabel ?? translations?.en?.whatsappButtonLabel}</span>
    </button>
  )
}