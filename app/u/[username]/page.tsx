// app/u/[username]/page.tsx
import { createClient } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import { Globe, MessageCircle, Mail, Download, ExternalLink } from 'lucide-react'
import WhatsAppButton from '@/components/WhatsAppButton'
import Logo from '@/components/Logo'
import PublicQRModal from '@/components/PublicQRModal'
import ProfileOptionsMenu from '@/components/ProfileOptionsMenu'
import { Sparkles } from 'lucide-react'
import ProfileOfflineSync from '@/components/ProfileOfflineSync'
import FloatingOwnerEditButton from '@/components/FloatingOwnerEditButton'
import VisitorChatWidget from '@/plugins/multilingual-chat/VisitorChatWidget'
import ConnectRequestButton from '@/components/ConnectRequestButton'
import { Suspense } from 'react'
import { cookies, headers } from 'next/headers'
import { connection } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { translations } from '@/lib/i18n'

function detectLanguageFromAcceptLanguage(acceptLanguage: string | null): 'es' | 'en' {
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
    if (entry.lang === 'es' || entry.lang.startsWith('es-')) {
      return 'es'
    }
    if (entry.lang === 'en' || entry.lang.startsWith('en-')) {
      return 'en'
    }
  }
  return 'en'
}

async function resolveCardLanguage(): Promise<'es' | 'en'> {
  try {
    const cookieStore = await cookies()
    const saved = cookieStore.get('youbit_lang')?.value
    if (saved === 'es' || saved === 'en') return saved
  } catch {
    // Continúa hacia cabecera Accept-Language
  }

  try {
    const headerStore = await headers()
    return detectLanguageFromAcceptLanguage(headerStore.get('accept-language'))
  } catch {
    return 'en'
  }
}

// Cliente Supabase del servidor para SSR con caché deshabilitada para datos en tiempo real
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: (url, options) => fetch(url, { ...options, cache: 'no-store' }),
  },
})

interface PageProps {
  params: Promise<{ username: string }>
}

function getSafeTranslations(lang: 'es' | 'en') {
  return translations?.[lang] ?? translations?.en ?? translations?.es
}

export async function generateMetadata({ params }: PageProps) {
  await connection()
  const { username } = await params
  const lang = await resolveCardLanguage()
  const t = getSafeTranslations(lang)
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, bio, avatar_url')
    .ilike('username', username)
    .single()

  if (!profile) {
    return { title: t?.publicNotFoundTitle ?? 'Profile not found | Youbit' }
  }

  const displayName = profile.full_name || username
  const defaultDesc =
    t?.publicDefaultMetaDescription ?? 'Digital business card of {name}'
  return {
    title: `${displayName} | Youbit Digital Identity`,
    description: profile.bio || defaultDesc.replace('{name}', displayName),
    openGraph: {
      images: [profile.avatar_url || '']
    }
  }
}

async function PublicProfileCardContent({ params }: PageProps) {
  await connection()
  const { username } = await params
  const lang = await resolveCardLanguage()
  const t = getSafeTranslations(lang)

  // Consultar perfil público basado en el esquema de Supabase
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .ilike('username', username)
    .single()

  if (error || !profile || profile.is_active === false) {
    notFound()
  }

  let currentViewer: {
    id: string
    name: string | null
    email: string | null
    isInAgenda: boolean
  } | null = null

  try {
    const cookieStore = await cookies()
    const supabaseAuth = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll() {
            // Solo lectura en Server Component
          },
        },
      }
    )

    const {
      data: { user },
    } = await supabaseAuth.auth.getUser()

    if (user?.id) {
      const [{ data: viewerProfile }, { data: connRow }] = await Promise.all([
        supabaseAuth
          .from('profiles')
          .select('full_name, username, email')
          .eq('id', user.id)
          .maybeSingle(),
        supabaseAuth
          .from('connections')
          .select('id')
          .eq('user_id', user.id)
          .eq('contact_id', profile.id)
          .maybeSingle(),
      ])

      const resolvedName =
        viewerProfile?.full_name ||
        viewerProfile?.username ||
        (typeof user.user_metadata?.full_name === 'string'
          ? user.user_metadata.full_name
          : null) ||
        (typeof user.user_metadata?.name === 'string'
          ? user.user_metadata.name
          : null)

      currentViewer = {
        id: user.id,
        name: resolvedName,
        email: viewerProfile?.email || user.email || null,
        isInAgenda: Boolean(connRow),
      }
    }
  } catch {
    currentViewer = null
  }

  const { data: chatPluginRow } = await supabase
    .from('user_plugins')
    .select('status, config')
    .eq('user_id', profile.id)
    .eq('plugin_id', 'multilingual_chat')
    .maybeSingle()

  const chatConfig =
    chatPluginRow?.config && typeof chatPluginRow.config === 'object'
      ? (chatPluginRow.config as Record<string, unknown>)
      : {}
  const chatVisibility =
    chatConfig.visibility === 'link_only' ||
    chatConfig.visibility === 'paused' ||
    chatConfig.visibility === 'public'
      ? chatConfig.visibility
      : 'public'
  const isPublicChatEnabled =
    chatPluginRow?.status === 'active' && chatVisibility === 'public'
  const chatBaseLanguage =
    typeof chatConfig.base_language === 'string' ? chatConfig.base_language : 'nl'
  const chatAutoTranslate =
    typeof chatConfig.auto_translate === 'boolean' ? chatConfig.auto_translate : true

  const socialLinks =
    profile.social_links && typeof profile.social_links === 'object'
      ? (profile.social_links as Record<string, unknown>)
      : {}
  const websiteUrl =
    typeof socialLinks.website === 'string' ? socialLinks.website.trim() : ''
  const linkedinUrl =
    typeof socialLinks.linkedin === 'string' ? socialLinks.linkedin.trim() : ''
  const instagramUrl =
    typeof socialLinks.instagram === 'string' ? socialLinks.instagram.trim() : ''
  const twitterUrl =
    typeof socialLinks.twitter === 'string' ? socialLinks.twitter.trim() : ''

  const canShowEmail =
    Boolean(profile.email) &&
    (typeof socialLinks.show_email === 'boolean' ? socialLinks.show_email : false)
  const canShowWebsite =
    Boolean(websiteUrl) &&
    (typeof socialLinks.show_website === 'boolean'
      ? socialLinks.show_website
      : true)
  const canShowLinkedin =
    Boolean(linkedinUrl) &&
    (typeof socialLinks.show_linkedin === 'boolean'
      ? socialLinks.show_linkedin
      : true)
  const canShowInstagram =
    Boolean(instagramUrl) &&
    (typeof socialLinks.show_instagram === 'boolean'
      ? socialLinks.show_instagram
      : true)
  const canShowTwitter =
    Boolean(twitterUrl) &&
    (typeof socialLinks.show_twitter === 'boolean'
      ? socialLinks.show_twitter
      : true)

  const vCardData = `BEGIN:VCARD
VERSION:3.0
FN:${profile.full_name || profile.username}
N:${profile.full_name || ''};;;;
EMAIL:${canShowEmail ? profile.email || '' : ''}
TEL;TYPE=CELL:${profile.show_whatsapp ? profile.phone_whatsapp || '' : ''}
NOTE:${profile.bio || ''}
URL:${canShowWebsite ? websiteUrl : ''}
END:VCARD`

  return (
    <main className="min-h-dvh bg-[#0F172A] text-white flex flex-col items-center justify-between p-4 md:p-8 overflow-x-hidden selection:bg-blue-500 selection:text-white">
      {/* Componente que sincroniza los datos del perfil en localStorage en segundo plano */}
      <ProfileOfflineSync username={username} profileData={profile} />

      {/* Contenedor Principal de la Tarjeta */}
      <div className="w-full max-w-md space-y-6 my-auto">
        
        {/* Cabecera con el Logo unificado del sistema */}
        <div className="flex justify-center pt-2">
          <Logo />
        </div>

        {/* Tarjeta Cyber Dark Glassmorphism */}
        <div className="bg-[#1E293B]/90 backdrop-blur-xl border border-slate-800/80 rounded-3xl shadow-2xl p-6 space-y-6 text-center relative overflow-hidden">
          
          {/* Menú de opciones (Reportar tarjeta) en la esquina superior izquierda */}
          <ProfileOptionsMenu profileId={profile.id} username={profile.username} lang={lang} />

          {/* Botón de QR flotante en la esquina superior derecha */}
          <div className="absolute top-4 right-4 z-10">
            <PublicQRModal username={profile.username} fullName={profile.full_name} />
          </div>

          {/* Avatar en Alta Calidad (esquina inferior derecha reservada para badge PRO futuro) */}
          <div className="flex justify-center pt-2">
            <div className="relative w-28 h-28">
              <div className="w-28 h-28 rounded-full overflow-hidden border-2 border-blue-500/80 shadow-lg bg-slate-900 ring-4 ring-blue-500/10">
                {profile.avatar_url ? (
                  <Image 
                    src={profile.avatar_url} 
                    alt={profile.full_name || profile.username} 
                    width={112} 
                    height={112} 
                    className="w-full h-full object-cover" 
                    unoptimized 
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500 font-medium">{t?.publicNoPhoto ?? 'No photo'}</div>
                )}
              </div>
            </div>
          </div>

          {/* Información Personal + micro-etiqueta compacta de Agenda */}
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {profile.full_name || `@${profile.username}`}
            </h1>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <p className="text-xs font-medium text-blue-400">@{profile.username}</p>
              {currentViewer?.isInAgenda && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {t?.publicInAgendaBadge ?? 'In your contacts'}
                </span>
              )}
            </div>
            {profile.bio && (
              <p className="text-xs text-slate-300 px-2 leading-relaxed pt-1">
                {profile.bio}
              </p>
            )}
          </div>

          {/* Botones de Acción Rápida (WhatsApp Enmascarado y Email) */}
          <div className="space-y-2.5 pt-1">
            
            {/* WhatsApp condicionado por la privacidad (show_whatsapp) */}
            {profile.show_whatsapp && profile.phone_whatsapp && (
                <WhatsAppButton phoneNumber={profile.phone_whatsapp} />
            )}

            {isPublicChatEnabled && (
              <VisitorChatWidget
                ownerUserId={profile.id}
                ownerUsername={profile.username}
                ownerDisplayName={profile.full_name || profile.username}
                ownerLanguage={chatBaseLanguage}
                autoTranslate={chatAutoTranslate}
                viewerUserId={currentViewer?.id ?? null}
                viewerDisplayName={currentViewer?.name ?? null}
                viewerEmail={currentViewer?.email ?? null}
                viewerIsInAgenda={currentViewer?.isInAgenda ?? false}
              />
            )}

            {/* Email Profesional (oculto por defecto por privacidad) */}
            {canShowEmail && profile.email && (
              <a 
                href={`mailto:${profile.email}`}
                aria-label={(t?.publicEmailAriaLabel ?? 'Send email to {email}').replace('{email}', profile.email)}
                className="w-full min-h-11 py-3 px-4 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-slate-700/60 shadow-sm transition-all"
              >
                <Mail className="w-4 h-4 text-blue-400 shrink-0"/>
                <span className="truncate">{profile.email}</span>
              </a>
            )}
          </div>

          {/* Fila compacta de íconos para Web y Redes Sociales con área táctil accesible */}
          {(canShowWebsite || canShowLinkedin || canShowInstagram || canShowTwitter) && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {canShowWebsite && (
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t?.publicWebsiteTitle ?? 'Website (external link)'}
                  aria-label={t?.publicWebsiteAriaLabel ?? 'Visit website in a new tab'}
                  className="min-w-11 min-h-11 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-blue-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <Globe className="w-4 h-4 shrink-0"/>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0"/>
                </a>
              )}
              {canShowLinkedin && (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t?.publicLinkedinTitle ?? 'LinkedIn (external link)'}
                  aria-label={t?.publicLinkedinAriaLabel ?? 'Open LinkedIn profile in a new tab'}
                  className="min-w-11 min-h-11 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-blue-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span className="text-xs font-bold leading-none">in</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0"/>
                </a>
              )}
              {canShowInstagram && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t?.publicInstagramTitle ?? 'Instagram (external link)'}
                  aria-label={t?.publicInstagramAriaLabel ?? 'Open Instagram profile in a new tab'}
                  className="min-w-11 min-h-11 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-pink-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span className="text-xs font-semibold leading-none">IG</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0"/>
                </a>
              )}
              {canShowTwitter && (
                <a
                  href={twitterUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t?.publicTwitterTitle ?? 'X (external link)'}
                  aria-label={t?.publicTwitterAriaLabel ?? 'Open X profile in a new tab'}
                  className="min-w-11 min-h-11 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-sky-400 border border-slate-700/60 inline-flex items-center justify-center gap-1 transition-colors"
                >
                  <span className="text-xs font-bold leading-none">𝕏</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0"/>
                </a>
              )}
            </div>
          )}

          <ConnectRequestButton
            source="profile_link"
            targetUserId={profile.id}
            targetUsername={profile.username}
          />

          {/* Botón de Descarga vCard nativo */}
          <div className="pt-1">
            <a
              href={`data:text/vcard;charset=utf-8,${encodeURIComponent(vCardData)}`}
              download={`${profile.username || 'contacto'}.vcf`}
              className="w-full min-h-11 py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-xl flex items-center justify-center gap-2 shadow-md transition-all"
            >
              <Download className="w-4 h-4"/>
              <span>{t?.saveContact ?? 'Save Contact (.vcf)'}</span>
            </a>
          </div>

          {/* CTA único de Conversión */}
          <div className="pt-4 border-t border-slate-800/80 text-center">
            <a
              href="/login"
              className="w-full min-h-11 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-blue-400 hover:text-blue-300 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 border border-blue-500/30 shadow-sm transition-all"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{t?.publicCreateCardCta ?? 'Sign in or create your digital identity for free.'}</span>
            </a>
          </div>

        </div>

      </div>

      {/* Sello de Marca Inferior hacia /login */}
      <footer className="w-full text-center py-6 mt-4">
        <a 
          href="https://youbit.vercel.app/login" 
          className="inline-flex min-h-11 items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-400 font-medium tracking-wide transition-colors"
        >
          <span>{t?.publicPoweredByPrefix ?? 'Secure Digital Identity — Powered by'}</span>
          <span className="text-blue-400 font-semibold">Youbit</span>
        </a>
      </footer>

      {/* Botón flotante inteligente exclusivo para el dueño */}
      <FloatingOwnerEditButton profileId={profile.id} />

    </main>
  )
}

async function PublicProfileCardFallback({ params }: PageProps) {
  await connection()
  await params
  const lang = await resolveCardLanguage()
  const t = getSafeTranslations(lang)
  return (
    <main className="min-h-dvh bg-[#0F172A] text-slate-400 flex items-center justify-center p-4 text-xs">
      {t?.publicLoadingProfile ?? 'Loading profile...'}
    </main>
  )
}

export default function PublicProfilePage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="min-h-dvh bg-[#0F172A] text-slate-400 flex items-center justify-center p-4 text-xs">
          Loading profile...
        </main>
      }
    >
      <Suspense fallback={null}>
        <PublicProfileCardFallback params={params} />
      </Suspense>
      <PublicProfileCardContent params={params} />
    </Suspense>
  )
}