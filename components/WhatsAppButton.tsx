// components/WhatsAppButton.tsx
'use client'
import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { getInitialLanguage } from '@/lib/i18n'

interface WhatsAppButtonProps {
  phoneNumber: string
  initialLang?: 'es' | 'en'
}

export default function WhatsAppButton({ phoneNumber, initialLang = 'en' }: WhatsAppButtonProps) {
  const [lang, setLang] = useState<'es' | 'en'>(initialLang)

  useEffect(() => {
    const syncLang = () => setLang(getInitialLanguage())
    syncLang()
    window.addEventListener('youbit:lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [])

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
      <span>{lang === 'es' ? 'Contactar por WhatsApp' : 'Message on WhatsApp'}</span>
    </button>
  )
}