// app/api/chat/polish/route.ts

import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createAdminClient } from '@/lib/supabase-admin'
import { getTranslationLlmConfig, normalizeLanguageCode } from '@/lib/translation'

const ALLOWED_TONES = new Set([
  'professional',
  'friendly',
  'formal',
  'direct',
  'empathetic',
])

const ALLOWED_LENGTHS = new Set(['short', 'normal', 'detailed'])

const ALLOWED_INTENTS = new Set([
  'accept',
  'decline',
  'request_info',
  'propose_time',
])

async function getAuthenticatedUserId(req: NextRequest): Promise<string | null> {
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
          // Solo lectura de sesión en Route Handler
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabaseAuth.auth.getUser()

  if (user?.id) return user.id

  const authHeader = req.headers.get('authorization')
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) {
      const {
        data: { user: tokenUser },
      } = await supabaseAuth.auth.getUser(token)
      if (tokenUser?.id) return tokenUser.id
    }
  }

  return null
}

export async function POST(req: NextRequest) {
  try {
    const authenticatedUserId = await getAuthenticatedUserId(req)
    if (!authenticatedUserId) {
      return NextResponse.json({ error: 'No autorizado.' }, { status: 401 })
    }

    const body = await req.json()
    const conversationId =
      typeof body.conversationId === 'string' ? body.conversationId.trim() : ''
    const draftText = typeof body.text === 'string' ? body.text.trim() : ''
    const tone = ALLOWED_TONES.has(body.tone) ? body.tone : 'professional'
    const length = ALLOWED_LENGTHS.has(body.length) ? body.length : 'normal'
    const quickIntent =
      typeof body.quickIntent === 'string' && ALLOWED_INTENTS.has(body.quickIntent)
        ? body.quickIntent
        : null

    if (!conversationId || !draftText || draftText.length > 2000) {
      return NextResponse.json(
        { error: 'Conversación o borrador inválido.' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()
    const { data: conv } = await supabase
      .from('chat_conversations')
      .select('id, owner_user_id, visitor_language, owner_language')
      .eq('id', conversationId)
      .maybeSingle()

    if (!conv) {
      return NextResponse.json(
        { error: 'Conversación no encontrada.' },
        { status: 404 }
      )
    }

    const isOwner = conv.owner_user_id === authenticatedUserId
    if (!isOwner) {
      return NextResponse.json({ error: 'Prohibido.' }, { status: 403 })
    }

    const sourceLang = normalizeLanguageCode(
      typeof body.sourceLang === 'string' && body.sourceLang.trim()
        ? body.sourceLang
        : String(conv.owner_language || 'nl')
    )
    const targetLang = normalizeLanguageCode(
      typeof body.targetLang === 'string' && body.targetLang.trim()
        ? body.targetLang
        : String(conv.visitor_language || sourceLang)
    )

    const llmConfig = await getTranslationLlmConfig()
    const apiKey = process.env.GEMINI_API_KEY

    if (!llmConfig.enabled || !apiKey) {
      return NextResponse.json({
        draftText,
        previewText: draftText,
        targetLang,
        appliedTone: tone,
        appliedLength: length,
        fallback: 'provider_unavailable',
      })
    }

    const recentContext = Array.isArray(body.recentContext)
      ? body.recentContext
          .slice(-2)
          .map((item: { sender_type?: string; text?: string }) =>
            `[${item?.sender_type === 'visitor' ? 'visitor' : 'owner'}]: ${String(item?.text || '').slice(0, 300)}`
          )
          .join('\n')
      : ''

    const systemInstruction = [
      'You are a message drafting assistant inside a chat console.',
      'Rewrite the owner draft according to tone, length, and optional quick intent.',
      'Preserve facts, URLs, dates, times, numbers, and proper names.',
      'Return JSON only with keys "draftText" (in sourceLang) and "previewText" (in targetLang).',
    ].join(' ')

    const prompt = [
      `sourceLang: ${sourceLang}`,
      `targetLang: ${targetLang}`,
      `tone: ${tone}`,
      `length: ${length}`,
      quickIntent ? `quickIntent: ${quickIntent}` : 'quickIntent: none',
      recentContext ? `recentContext:\n${recentContext}` : '',
      `draft:\n${draftText}`,
    ]
      .filter(Boolean)
      .join('\n')

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      llmConfig.primary_model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.25 },
      }),
    })

    if (!response.ok) {
      return NextResponse.json({
        draftText,
        previewText: draftText,
        targetLang,
        appliedTone: tone,
        appliedLength: length,
        fallback: 'provider_error',
      })
    }

    const json = await response.json()
    const rawOut =
      json?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim() || ''

    const cleanedJson = rawOut.replace(/^```json\s*|\s*```$/g, '')
    let parsed: { draftText?: string; previewText?: string } | null = null
    try {
      parsed = JSON.parse(cleanedJson)
    } catch {
      parsed = null
    }

    const finalDraft =
      typeof parsed?.draftText === 'string' && parsed.draftText.trim()
        ? parsed.draftText.trim()
        : draftText
    const finalPreview =
      typeof parsed?.previewText === 'string' && parsed.previewText.trim()
        ? parsed.previewText.trim()
        : sourceLang === targetLang
          ? finalDraft
          : draftText

    return NextResponse.json({
      draftText: finalDraft,
      previewText: finalPreview,
      targetLang,
      appliedTone: tone,
      appliedLength: length,
      fallback: null,
    })
  } catch {
    return NextResponse.json(
      { error: 'No se pudo generar la vista previa del borrador.' },
      { status: 500 }
    )
  }
}