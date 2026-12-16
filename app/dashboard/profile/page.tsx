// app/dashboard/profile/page.tsx
'use client'

import React, { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import AvatarSelector from '@/components/AvatarSelector'
import Image from 'next/image'
import { Globe, MessageCircle, Link, Mail, ExternalLink, ScanLine } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { updateProfile } from './actions'
import QRScannerModal from '@/components/QRScannerModal'
import { translations, getInitialLanguage } from '@/lib/i18n'

export default function ProfilePage() {
  const supabase = createClient()
  const router = useRouter() // <-- Instanciar router
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [lang, setLang] = useState<'es' | 'en'>('es')

  const [formData, setFormData] = useState({
    username: '',
    full_name: '',
    bio: '',
    phone_whatsapp: '',
    email: '',
    country_code: 'ES',
    avatar_url: '',
    show_whatsapp: true,
    social_links: {
      linkedin: '',
      instagram: '',
      twitter: '',
      website: '',
      show_email: false,
      show_website: true,
      show_linkedin: true,
      show_instagram: true,
      show_twitter: true,
    } as {
      linkedin: string
      instagram: string
      twitter: string
      website: string
      show_email: boolean
      show_website: boolean
      show_linkedin: boolean
      show_instagram: boolean
      show_twitter: boolean
    },
  })

  useEffect(() => {
    setLang(getInitialLanguage())

    const syncLang = (event?: Event) => {
      const detail =
        event && 'detail' in event
          ? (event as CustomEvent<'es' | 'en'>).detail
          : undefined
      if (detail === 'es' || detail === 'en') {
        setLang(detail)
        return
      }
      setLang(getInitialLanguage())
    }

    window.addEventListener('youbit:lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [])
  
  useEffect(() => {
    async function loadProfile() {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('*') // <-- Corrección: Seleccionar todas las columnas
          .eq('id', user.id)
          .single()

        if (data) {
          const rawLinks =
            data.social_links && typeof data.social_links === 'object'
              ? data.social_links
              : {}
          const websiteVal = typeof rawLinks.website === 'string' ? rawLinks.website : ''
          const linkedinVal = typeof rawLinks.linkedin === 'string' ? rawLinks.linkedin : ''
          const instagramVal = typeof rawLinks.instagram === 'string' ? rawLinks.instagram : ''
          const twitterVal = typeof rawLinks.twitter === 'string' ? rawLinks.twitter : ''

          setFormData({
            username: data.username || '',
            full_name: data.full_name || '',
            bio: data.bio || '',
            phone_whatsapp: data.phone_whatsapp || '',
            email: data.email || user.email || '',
            country_code: data.country_code || 'ES',
            avatar_url: data.avatar_url || '',
            show_whatsapp: data.show_whatsapp ?? true,
            social_links: {
              linkedin: linkedinVal,
              instagram: instagramVal,
              twitter: twitterVal,
              website: websiteVal,
              show_email:
                typeof rawLinks.show_email === 'boolean'
                  ? rawLinks.show_email
                  : false,
              show_website:
                typeof rawLinks.show_website === 'boolean'
                  ? rawLinks.show_website
                  : Boolean(websiteVal),
              show_linkedin:
                typeof rawLinks.show_linkedin === 'boolean'
                  ? rawLinks.show_linkedin
                  : Boolean(linkedinVal),
              show_instagram:
                typeof rawLinks.show_instagram === 'boolean'
                  ? rawLinks.show_instagram
                  : Boolean(instagramVal),
              show_twitter:
                typeof rawLinks.show_twitter === 'boolean'
                  ? rawLinks.show_twitter
                  : Boolean(twitterVal),
            },
          })
        } else {
          setFormData(prev => ({ ...prev, email: user.email || '' }))
        }
      }
    }
    loadProfile()
  }, [supabase])

  // Función limpiadora y normalizadora de teléfono (Estándar E.164)
  const normalizePhoneNumber = (phone: string) => {
    if (!phone) return ''
    let cleaned = phone.trim()
    if (cleaned.startsWith('00')) {
      cleaned = '+' + cleaned.slice(2)
    }
    const hasPlus = cleaned.startsWith('+')
    const digitsOnly = cleaned.replace(/\D/g, '')
    return hasPlus ? '+' + digitsOnly : '+' + digitsOnly
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')
    
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setMessage(translations[lang].profileUnauthenticatedError)
      setLoading(false)
      return
    }

    const normalizedPhone = normalizePhoneNumber(formData.phone_whatsapp)
    const payload = {
      ...formData,
      phone_whatsapp: normalizedPhone,
      show_whatsapp: formData.show_whatsapp,
    }

    // Invocamos la Server Action que se encarga de Supabase y de revalidar la ruta pública
    const result = await updateProfile(payload)

    if (!result.success) {
      setMessage(`${result.error}`)
    } else {
      setFormData(prev => ({ ...prev, phone_whatsapp: normalizedPhone }))
      setMessage(translations[lang].profileSavedMessage)
      router.refresh() // Refresca el dashboard local
    }
    setLoading(false)
  }

  // Función para enmascarar y redirigir inteligentemente a WhatsApp
  const handleWhatsAppClick = (phone: string) => {
    if (!phone) return
    const cleanPhone = phone.replace(/\D/g, '')
    const isDesktop = typeof window !== 'undefined' && !/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
    const whatsappUrl = isDesktop 
      ? `https://web.whatsapp.com/send?phone=${cleanPhone}` 
      : `https://wa.me/${cleanPhone}`
    
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-4 md:p-6 bg-[#0F172A] text-white pb-24">
      <div className="w-full max-w-4xl space-y-6 pt-4">
        <h1 className="text-2xl font-bold text-center">{translations[lang].profilePageTitle}</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* COLUMNA 1: Formulario (Mantiene max-w adaptado) */}
          <form onSubmit={handleSave} className="bg-[#1E293B] p-6 rounded-2xl shadow-lg border border-slate-800 space-y-4 h-fit">
            <AvatarSelector
              currentAvatarUrl={formData.avatar_url}
              username={formData.username}
              onAvatarChange={(newUrl) => setFormData({ ...formData, avatar_url: newUrl })}
            />

            {/* NUEVO: Campo de Nombre de Usuario que faltaba en el formulario */}
            <div>
              <label className="text-xs text-slate-400">{translations[lang].profileUsernameLabel}</label>
              <div className="flex items-center mt-1 bg-slate-900 border border-slate-700 rounded-xl overflow-hidden focus-within:border-blue-500">
                <span className="pl-3 text-sm text-slate-500">@</span>
                <input
                  type="text"
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase().trim() })}
                  className="w-full p-2.5 bg-transparent text-sm text-white focus:outline-none"
                  placeholder={translations[lang].profileUsernamePlaceholder}
                />
              </div>
            </div>

            {/* Botones de acción rápida: Ver Tarjeta Pública y Escanear QR */}
            {formData.username && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={`/u/${formData.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-blue-400 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-slate-700/80 shadow-sm transition-all"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>{translations[lang].profileViewPublicCardButton}</span>
                </a>

                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  className="w-full py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-slate-700/80 shadow-sm transition-all cursor-pointer"
                >
                  <ScanLine className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>{translations[lang].scanQrButton}</span>
                </button>
              </div>
            )}

            <div>
                <label className="text-xs text-slate-400">{translations[lang].profileFullNameLabel}</label>
                <input 
                    type="text" 
                    value={formData.full_name} 
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    className="w-full mt-1 p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                    placeholder={translations[lang].profileFullNamePlaceholder}
                />
            </div>

            <div>
                <label className="text-xs text-slate-400">{translations[lang].profileBioLabel}</label>
                <textarea 
                    value={formData.bio} 
                    onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                    className="w-full mt-1 p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                    rows={2}
                    placeholder={translations[lang].profileBioPlaceholder}
                />
            </div>

            <div>
                <label className="text-xs text-slate-400">{translations[lang].profileWhatsappLabel}</label>
                <input 
                    type="text" 
                    value={formData.phone_whatsapp} 
                    onChange={(e) => setFormData({ ...formData, phone_whatsapp: e.target.value })}
                    onBlur={(e) => setFormData({ ...formData, phone_whatsapp: normalizePhoneNumber(e.target.value) })}
                    className="w-full mt-1 p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                    placeholder="+34600000000"
                />
            </div>

            <div>
              <label className="text-xs text-slate-400">{translations[lang].profileEmailLabel}</label>
              <input 
                type="email" 
                value={formData.email} 
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full mt-1 p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                placeholder={translations[lang].emailPlaceholder}
              />
              <div className="mt-2 flex items-center justify-between p-3 bg-slate-900/80 border border-slate-800 rounded-xl">
                <span className="text-xs text-slate-300">
                  {lang === 'es' ? 'Mostrar correo en tarjeta pública' : 'Show email on public card'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={formData.social_links.show_email}
                  onClick={() =>
                    setFormData({
                      ...formData,
                      social_links: {
                        ...formData.social_links,
                        show_email: !formData.social_links.show_email,
                      },
                    })
                  }
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 cursor-pointer ${
                    formData.social_links.show_email ? 'bg-blue-600' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ${
                      formData.social_links.show_email ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Toggle Moderno: Mostrar/Ocultar WhatsApp en Perfil Público */}
            <div className="flex items-center justify-between p-3.5 bg-slate-900/80 border border-slate-800 rounded-2xl">
              <div className="space-y-0.5">
                <label className="text-xs font-medium text-slate-200">{translations[lang].profileShowWhatsappTitle}</label>
                <p className="text-[11px] text-slate-400">{translations[lang].profileShowWhatsappDesc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={formData.show_whatsapp}
                onClick={() => setFormData({ ...formData, show_whatsapp: !formData.show_whatsapp })}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer ${
                  formData.show_whatsapp ? 'bg-blue-600' : 'bg-slate-700'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${
                    formData.show_whatsapp ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-800">
                <label className="text-xs font-semibold text-blue-400 uppercase tracking-wider">{translations[lang].profileSocialSectionTitle}</label>
    
                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-400">{translations[lang].profileWebsiteLabel}</label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.social_links.show_website}
                        onClick={() =>
                          setFormData({
                            ...formData,
                            social_links: {
                              ...formData.social_links,
                              show_website: !formData.social_links.show_website,
                            },
                          })
                        }
                        className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                          formData.social_links.show_website ? 'bg-blue-600' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform ${
                            formData.social_links.show_website ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <input 
                        type="url" 
                        value={formData.social_links.website} 
                        onChange={(e) => setFormData({ ...formData, social_links: { ...formData.social_links, website: e.target.value } })}
                        className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                        placeholder="https://tudominio.com"
                    />
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-400">{translations[lang].profileLinkedinLabel}</label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.social_links.show_linkedin}
                        onClick={() =>
                          setFormData({
                            ...formData,
                            social_links: {
                              ...formData.social_links,
                              show_linkedin: !formData.social_links.show_linkedin,
                            },
                          })
                        }
                        className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                          formData.social_links.show_linkedin ? 'bg-blue-600' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform ${
                            formData.social_links.show_linkedin ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <input 
                        type="url" 
                        value={formData.social_links.linkedin} 
                        onChange={(e) => setFormData({ ...formData, social_links: { ...formData.social_links, linkedin: e.target.value } })}
                        className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                        placeholder="https://linkedin.com/in/tu-usuario"
                    />
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-400">{translations[lang].profileInstagramLabel}</label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.social_links.show_instagram}
                        onClick={() =>
                          setFormData({
                            ...formData,
                            social_links: {
                              ...formData.social_links,
                              show_instagram: !formData.social_links.show_instagram,
                            },
                          })
                        }
                        className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                          formData.social_links.show_instagram ? 'bg-blue-600' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform ${
                            formData.social_links.show_instagram ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <input 
                        type="url" 
                        value={formData.social_links.instagram} 
                        onChange={(e) => setFormData({ ...formData, social_links: { ...formData.social_links, instagram: e.target.value } })}
                        className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                        placeholder="https://instagram.com/tu-usuario"
                    />
                </div>

                <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-400">{translations[lang].profileTwitterLabel}</label>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={formData.social_links.show_twitter}
                        onClick={() =>
                          setFormData({
                            ...formData,
                            social_links: {
                              ...formData.social_links,
                              show_twitter: !formData.social_links.show_twitter,
                            },
                          })
                        }
                        className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                          formData.social_links.show_twitter ? 'bg-blue-600' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform ${
                            formData.social_links.show_twitter ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <input 
                        type="url" 
                        value={formData.social_links.twitter} 
                        onChange={(e) => setFormData({ ...formData, social_links: { ...formData.social_links, twitter: e.target.value } })}
                        className="w-full p-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-blue-500"
                        placeholder="https://x.com/tu-usuario"
                    />
                </div>
            </div>

            <button 
                type="submit" 
                disabled={loading}
                className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl transition-colors disabled:opacity-50 shadow-md mt-4"
            >
                {loading ? translations[lang].profileSavingButton : translations[lang].profileSaveButton}
            </button>

            {message && (
                <p className="text-xs text-center text-slate-300 bg-slate-900 p-2.5 rounded-lg border border-slate-700">
                    {message}
                </p>
            )}
        </form>

          {/* COLUMNA 2: Vista Previa Interactiva en Tiempo Real */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{translations[lang].profilePreviewTitle}</h2>
            
            <div className="bg-[#1E293B] border border-slate-800 rounded-3xl shadow-2xl p-6 space-y-5 text-center sticky top-6">
              {/* Avatar Previa */}
              <div className="flex justify-center">
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-blue-500 shadow-lg bg-slate-900">
                  {formData.avatar_url ? (
                    <Image src={formData.avatar_url} alt="Preview" width={96} height={96} className="w-full h-full object-cover" unoptimized />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">{translations[lang].profileNoPhoto}</div>
                  )}
                </div>
              </div>

              {/* Textos Informativos */}
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white">{formData.full_name || (formData.username ? `@${formData.username}` : translations[lang].profileDefaultName)}</h3>
                <p className="text-xs text-blue-400 font-medium">@{formData.username || translations[lang].profileDefaultUsername}</p>
                <p className="text-xs text-slate-300 px-2 line-clamp-3">{formData.bio || translations[lang].profileDefaultBio}</p>
              </div>

              {/* Botón WhatsApp Limpio con Privacidad, Enmascaramiento y Mitigación de Escritorio */}
              {formData.show_whatsapp && formData.phone_whatsapp && (() => {
                const isDesktop = typeof window !== 'undefined' && !/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)

                return (
                  <div className="pt-1">
                    <button 
                      type="button"
                      onClick={() => handleWhatsAppClick(formData.phone_whatsapp)}
                      className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded-xl flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" /> 
                      <span>WhatsApp</span> {isDesktop && <span className="text-[10px] opacity-75">(Web)</span>}
                    </button>
                  </div>
                )
              })()}

              {/* Email en Vista Previa respetando visibilidad */}
              {formData.email && formData.social_links.show_email && (
                <div>
                  <a 
                    href={`mailto:${formData.email}`} 
                    className="w-full py-2.5 px-3 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-xs rounded-xl flex items-center justify-center gap-2 border border-slate-700/60 transition-colors shadow-sm truncate"
                  >
                    <Mail className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span className="truncate">{formData.email}</span>
                  </a>
                </div>
              )}

              {/* Íconos compactos de Sitio Web y Redes en Vista Previa */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-3 border-t border-slate-800/80">
                {formData.social_links?.website?.trim() && formData.social_links.show_website && (
                  <a
                    href={formData.social_links.website.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Sitio web (enlace externo)"
                    aria-label="Visitar sitio web en una nueva pestaña"
                    className="min-w-[42px] min-h-[42px] px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-blue-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                )}
                {formData.social_links?.linkedin?.trim() && formData.social_links.show_linkedin && (
                  <a
                    href={formData.social_links.linkedin.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="LinkedIn (enlace externo)"
                    aria-label="Abrir perfil de LinkedIn en una nueva pestaña"
                    className="min-w-[42px] min-h-[42px] px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-blue-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <span className="text-xs font-bold leading-none">in</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                )}
                {formData.social_links?.instagram?.trim() && formData.social_links.show_instagram && (
                  <a
                    href={formData.social_links.instagram.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Instagram (enlace externo)"
                    aria-label="Abrir perfil de Instagram en una nueva pestaña"
                    className="min-w-[42px] min-h-[42px] px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-pink-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <span className="text-xs font-semibold leading-none">IG</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                )}
                {formData.social_links?.twitter?.trim() && formData.social_links.show_twitter && (
                  <a
                    href={formData.social_links.twitter.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="X (enlace externo)"
                    aria-label="Abrir perfil de X en una nueva pestaña"
                    className="min-w-[42px] min-h-[42px] px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-sky-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <span className="text-xs font-bold leading-none">𝕏</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </a>
                )}
                {!(formData.social_links?.website?.trim() && formData.social_links.show_website) &&
                  !(formData.social_links?.linkedin?.trim() && formData.social_links.show_linkedin) &&
                  !(formData.social_links?.instagram?.trim() && formData.social_links.show_instagram) &&
                  !(formData.social_links?.twitter?.trim() && formData.social_links.show_twitter) && (
                    <span className="text-[11px] text-slate-500 italic">{translations[lang].profileNoSocials}</span>
                  )}
              </div>
            </div>
          </div>

        </div>
      </div>
      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        lang={lang}
      />
    </main>
  )
}