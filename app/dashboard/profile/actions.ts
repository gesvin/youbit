'use server'

import { revalidatePath } from 'next/cache'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function updateProfile(formData: {
  username: string
  full_name?: string
  bio?: string
  phone_whatsapp?: string
  email?: string
  country_code?: string
  avatar_url?: string
  show_whatsapp?: boolean
  social_links?: Record<string, string | boolean | undefined>
  [key: string]: unknown
}) {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value
        },
      },
    }
  )

  // 1. Verificar autenticación en el servidor
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return { success: false, error: 'Usuario no autenticado' }
  }

  // 2. Normalizar visibilidad de correo, web y redes dentro de social_links para persistencia inmediata
  const rawSocial =
    formData.social_links && typeof formData.social_links === 'object'
      ? formData.social_links
      : {}

  const cleanWebsite = typeof rawSocial.website === 'string' ? rawSocial.website.trim() : ''
  const cleanLinkedin = typeof rawSocial.linkedin === 'string' ? rawSocial.linkedin.trim() : ''
  const cleanInstagram = typeof rawSocial.instagram === 'string' ? rawSocial.instagram.trim() : ''
  const cleanTwitter = typeof rawSocial.twitter === 'string' ? rawSocial.twitter.trim() : ''

  const normalizedSocialLinks = {
    ...rawSocial,
    website: cleanWebsite,
    linkedin: cleanLinkedin,
    instagram: cleanInstagram,
    twitter: cleanTwitter,
    show_email:
      typeof rawSocial.show_email === 'boolean' ? rawSocial.show_email : false,
    show_website:
      typeof rawSocial.show_website === 'boolean'
        ? rawSocial.show_website
        : Boolean(cleanWebsite),
    show_linkedin:
      typeof rawSocial.show_linkedin === 'boolean'
        ? rawSocial.show_linkedin
        : Boolean(cleanLinkedin),
    show_instagram:
      typeof rawSocial.show_instagram === 'boolean'
        ? rawSocial.show_instagram
        : Boolean(cleanInstagram),
    show_twitter:
      typeof rawSocial.show_twitter === 'boolean'
        ? rawSocial.show_twitter
        : Boolean(cleanTwitter),
  }

  const payload = {
    ...formData,
    social_links: normalizedSocialLinks,
    id: user.id,
  }

  const { error } = await supabase
    .from('profiles')
    .upsert(payload, { onConflict: 'id' })

  if (error) {
    return { success: false, error: error.message }
  }

  // 3. Invalidar la caché de la ruta pública y del perfil
  revalidatePath('/dashboard/profile')
  if (payload.username) {
    revalidatePath(`/u/${payload.username}`)
  }

  return { success: true }
}
