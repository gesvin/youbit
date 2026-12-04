// lib/auth.ts
import { createClient } from '@/lib/supabase'

const supabase = createClient()

export async function signInWithMagicLink(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
    },
  })

  if (error) {
    console.warn('Aviso de autenticación:', error.message)

    if (error.message.includes('rate limit')) {
      return {
        success: false,
        error: 'Has solicitado demasiados códigos en poco tiempo. Por favor, espera un minuto e inténtalo de nuevo.',
      }
    }

    return {
      success: false,
      error: 'No se pudo enviar el código de acceso. Por favor, verifica tu correo e inténtalo más tarde.',
    }
  }

  return { success: true }
}

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
    },
  })

  if (error) {
    console.warn('Aviso de Google OAuth:', error.message)
    return {
      success: false,
      error: 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.',
    }
  }
  return { success: true }
}

export async function verifyEmailOtp(email: string, token: string) {
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: token.trim(),
    type: 'email',
  })

  if (error) {
    console.warn('Aviso de verificación OTP:', error.message)
    return {
      success: false,
      error: error.message,
    }
  }

  return { success: true }
}