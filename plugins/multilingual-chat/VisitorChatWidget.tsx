'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MessageCircle, Send, Languages, X } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { getChatTranslations } from '@/plugins/multilingual-chat/i18n'
import { createPortal } from 'react-dom'

interface VisitorChatWidgetProps {
  ownerUserId: string
  ownerUsername: string
  ownerDisplayName: string
  ownerLanguage?: string
  autoTranslate?: boolean
  uiLang?: 'es' | 'en'
  viewerUserId?: string | null
  viewerDisplayName?: string | null
  viewerEmail?: string | null
  viewerIsInAgenda?: boolean
}

interface ChatMessageItem {
  id: string
  conversation_id: string
  sender_type: 'visitor' | 'owner' | string
  original_text: string
  original_lang: string | null
  translated_text: string | null
  translated_lang: string | null
  was_translated: boolean | null
  created_at: string
}

const VISITOR_LANGUAGES = [
  { code: 'es', label: 'Español (ES)' },
  { code: 'en', label: 'English (EN)' },
  { code: 'nl', label: 'Nederlands (NL)' },
  { code: 'de', label: 'Deutsch (DE)' },
  { code: 'fr', label: 'Français (FR)' },
  { code: 'pt', label: 'Português (PT)' },
  { code: 'it', label: 'Italiano (IT)' },
  { code: 'ar', label: 'العربية (AR)' },
  { code: 'tr', label: 'Türkçe (TR)' },
  { code: 'pl', label: 'Polski (PL)' },
  { code: 'zh', label: '中文 (ZH)' },
]

function detectBrowserLang(): string {
  if (typeof navigator === 'undefined') return 'en'
  const raw = (navigator.language || 'en').slice(0, 2).toLowerCase()
  return VISITOR_LANGUAGES.some((l) => l.code === raw) ? raw : 'en'
}

export default function VisitorChatWidget({
  ownerUserId,
  ownerUsername,
  ownerDisplayName,
  ownerLanguage = 'nl',
  autoTranslate = true,
  uiLang = 'en',
  viewerUserId = null,
  viewerDisplayName = null,
  viewerEmail = null,
  viewerIsInAgenda = false,
}: VisitorChatWidgetProps) {
  const supabase = useMemo(() => createClient(), [])
  const [isOpen, setIsOpen] = useState(false)
  const [hasManualChatLang, setHasManualChatLang] = useState<boolean>(false)
  const [visitorLang, setVisitorLang] = useState<string>(uiLang)
  const [visitorToken] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const tokenKey = `youbit_chat_visitor_token_${ownerUserId}`
    let existingToken = localStorage.getItem(tokenKey)
    if (!existingToken) {
      existingToken =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
      localStorage.setItem(tokenKey, existingToken)
    }
    return existingToken
  })

  const [conversationId, setConversationId] = useState<string | null>(null)
  const [visitorName, setVisitorName] = useState<string>('')
  const [visitorEmail, setVisitorEmail] = useState<string>('')
  const [draft, setDraft] = useState<string>('')
  const [messages, setMessages] = useState<ChatMessageItem[]>([])
  const [showOriginalByMsgId, setShowOriginalByMsgId] = useState<Record<string, boolean>>({})
  const [sending, setSending] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isOwnerTyping, setIsOwnerTyping] = useState(false)
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const lastTypingSentRef = useRef<number>(0)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const t = getChatTranslations(visitorLang)
  const normalizedUiLang: 'es' | 'en' = uiLang === 'es' ? 'es' : 'en'
  const buttonTranslations = getChatTranslations(normalizedUiLang)

  const messagesContainerRef = useRef<HTMLDivElement | null>(null)
  const [hasMoreMessages, setHasMoreMessages] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)

  const chatEntryState:
    | 'guest'
    | 'authenticated_not_in_agenda'
    | 'contact_in_agenda' = !viewerUserId
    ? 'guest'
    : viewerIsInAgenda
      ? 'contact_in_agenda'
      : 'authenticated_not_in_agenda'

  const isAuthenticatedViewer = chatEntryState !== 'guest'
  const effectiveVisitorName = isAuthenticatedViewer
    ? (viewerDisplayName || '').trim()
    : visitorName
  const effectiveVisitorEmail = isAuthenticatedViewer
    ? (viewerEmail || '').trim()
    : visitorEmail

  const statusBadgeLabel =
    chatEntryState === 'contact_in_agenda'
      ? t.chatStateAgendaBadge
      : chatEntryState === 'authenticated_not_in_agenda'
        ? t.chatStateRegisteredBadge
        : t.chatStateGuestBadge

  useEffect(() => {
    if (typeof window === 'undefined') return
    const convKey = `youbit_chat_conv_${ownerUserId}`
    const savedConv = localStorage.getItem(convKey)
    if (!savedConv) return
    queueMicrotask(() => {
      setConversationId(savedConv)
    })
  }, [ownerUserId])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const isManual = localStorage.getItem(`youbit_chat_lang_manual_${ownerUserId}`) === '1'
    const saved = localStorage.getItem(`youbit_chat_lang_${ownerUserId}`)
    setHasManualChatLang(isManual)
    if (isManual && saved) {
      setVisitorLang(saved)
    } else if (uiLang) {
      setVisitorLang(uiLang)
    } else {
      setVisitorLang(detectBrowserLang())
    }
  }, [ownerUserId, uiLang])

  useEffect(() => {
    if (typeof window !== 'undefined' && visitorLang && hasManualChatLang) {
      localStorage.setItem(`youbit_chat_lang_${ownerUserId}`, visitorLang)
    }
  }, [ownerUserId, visitorLang, hasManualChatLang])

  useEffect(() => {
    if (!isOpen || !conversationId || !visitorToken) {
      let cancelled = false
      void Promise.resolve().then(() => {
        if (!cancelled) setIsOwnerTyping(false)
      })
      return () => {
        cancelled = true
      }
    }

    let active = true

    const syncMessages = async () => {
      try {
        const params = new URLSearchParams({
          conversationId,
          visitorToken,
          ...(viewerUserId ? { viewerUserId } : {}),
          limit: '25',
        })
        const res = await fetch(`/api/chat/messages?${params.toString()}`, {
          cache: 'no-store',
        })
        if (!active || !res.ok) return
        const data = await res.json().catch(() => ({}))
        if (!active || !Array.isArray(data?.messages)) return
        setMessages(data.messages as ChatMessageItem[])
        setHasMoreMessages(Boolean(data?.hasMore))
      } catch {
        // Sin bloqueo si falla la sincronización puntual
      }
    }

    void syncMessages()

    const channel = supabase
      .channel(`chat-conv-${conversationId}`, {
        config: { broadcast: { ack: false } },
      })
      .on('broadcast', { event: 'new_message' }, (payload: { payload?: { message?: unknown }; message?: unknown }) => {
        if (!active) return
        const incoming = (payload?.payload?.message ?? payload?.message) as
          | ChatMessageItem
          | undefined
        if (!incoming?.id || incoming.conversation_id !== conversationId) return
        if (incoming.sender_type === 'owner') {
          if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current)
            typingTimeoutRef.current = null
          }
          setIsOwnerTyping(false)
        }
        setMessages((prev) =>
          prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
        )
      })
      .on('broadcast', { event: 'typing' }, (payload: { payload?: unknown }) => {
        if (!active) return
        const data = (payload?.payload ?? payload) as {
          conversationId?: string
          senderType?: string
          isTyping?: boolean
        }
        if (
          data?.conversationId !== conversationId ||
          data?.senderType !== 'owner'
        ) {
          return
        }
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current)
          typingTimeoutRef.current = null
        }
        if (data.isTyping === false) {
          setIsOwnerTyping(false)
          return
        }
        setIsOwnerTyping(true)
        typingTimeoutRef.current = setTimeout(() => {
          if (active) setIsOwnerTyping(false)
        }, 2500)
      })
      .subscribe()

    typingChannelRef.current = channel

    return () => {
      active = false
      typingChannelRef.current = null
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
        typingTimeoutRef.current = null
      }
      setIsOwnerTyping(false)
      void supabase.removeChannel(channel)
    }
  }, [isOpen, conversationId, visitorToken, supabase])

  const handleLoadOlderMessages = async () => {
    if (!conversationId || !visitorToken || loadingOlder || messages.length === 0) return
    const oldestMsg = messages[0]
    if (!oldestMsg?.created_at) return

    const container = messagesContainerRef.current
    const prevScrollHeight = container?.scrollHeight ?? 0

    setLoadingOlder(true)
    try {
      const params = new URLSearchParams({
        conversationId,
        visitorToken,
        ...(viewerUserId ? { viewerUserId } : {}),
        limit: '25',
        before: oldestMsg.created_at,
      })
      const res = await fetch(`/api/chat/messages?${params.toString()}`, {
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = await res.json().catch(() => ({}))
      if (!Array.isArray(data?.messages) || data.messages.length === 0) {
        setHasMoreMessages(false)
        return
      }

      const olderBatch = data.messages as ChatMessageItem[]
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id))
        const uniqueOlder = olderBatch.filter((m) => !existingIds.has(m.id))
        return [...uniqueOlder, ...prev]
      })
      setHasMoreMessages(Boolean(data?.hasMore))

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight
        }
      })
    } finally {
      setLoadingOlder(false)
    }
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isOpen])

const emitVisitorTyping = (isTyping: boolean) => {
  if (!conversationId) return
  const payload = {
    conversationId,
    senderType: 'visitor' as const,
    isTyping,
    sentAt: Date.now(),
  }

  const channel = typingChannelRef.current
  if (channel) {
    void channel.send({
      type: 'broadcast',
      event: 'typing',
      payload,
    })
    return
  }

  fetch('/api/chat/typing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversationId,
      senderType: 'visitor',
      visitorToken,
      isTyping,
    }),
  }).catch(() => {})
}

const notifyTyping = (hasText = true) => {
  if (!conversationId) return
  if (!hasText) {
    lastTypingSentRef.current = 0
    emitVisitorTyping(false)
    return
  }
  const now = Date.now()
  if (now - lastTypingSentRef.current < 600) return
  lastTypingSentRef.current = now
  emitVisitorTyping(true)
}

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanText = draft.trim()
    const cleanVisitorName = effectiveVisitorName.trim()
    if (!cleanText || sending || !visitorToken) return

    if (!isAuthenticatedViewer && !conversationId && !cleanVisitorName) {
      setErrorMsg(
        visitorLang === 'es'
          ? 'Por favor ingresa tu nombre para iniciar el chat.'
          : 'Please enter your name to start the chat.'
      )
      return
    }

    setSending(true)
    setErrorMsg(null)

    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerUserId,
          conversationId,
          visitorToken,
          ...(viewerUserId ? { viewerUserId } : {}),
          visitorName: cleanVisitorName || effectiveVisitorName || undefined,
          visitorEmail: effectiveVisitorEmail || undefined,
          senderType: 'visitor',
          text: cleanText,
          visitorLanguage: visitorLang,
          ownerLanguage,
          autoTranslate,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(data?.error || t.chatVisitorSendError)
        setSending(false)
        return
      }

      const resolvedConvId: string | undefined = data?.conversationId || data?.message?.conversation_id
      if (resolvedConvId && resolvedConvId !== conversationId) {
        setConversationId(resolvedConvId)
        if (typeof window !== 'undefined') {
          localStorage.setItem(`youbit_chat_conv_${ownerUserId}`, resolvedConvId)
        }
      }

      if (data?.message) {
        const inserted = data.message as ChatMessageItem
        setMessages((prev) => (prev.some((m) => m.id === inserted.id) ? prev : [...prev, inserted]))
      }

      setDraft('')
    } catch {
      setErrorMsg(t.chatVisitorSendError)
    } finally {
      setSending(false)
    }
  }

  const toggleOriginal = (msgId: string) => {
    setShowOriginalByMsgId((prev) => ({ ...prev, [msgId]: !prev[msgId] }))
  }

  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full py-3 px-4 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 border border-blue-500/40 shadow-sm transition-all cursor-pointer"
      >
        <MessageCircle className="w-4 h-4 text-blue-400 shrink-0" />
        <span>{buttonTranslations.chatOpenVisitorButton}</span>
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80"
            role="dialog"
            aria-modal="true"
            aria-label={t.chatVisitorTitle}
          >
            <div className="w-full max-w-2xl h-[84vh] max-h-[780px] rounded-2xl bg-slate-900 border border-slate-700/90 p-4 sm:p-6 text-left flex flex-col gap-3.5 shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 shrink-0">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm sm:text-base font-semibold text-white">
                      {t.chatVisitorTitle} · {ownerDisplayName || `@${ownerUsername}`}
                    </p>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700/80">
                      {statusBadgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{t.chatVisitorSubtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={t.chatCloseButtonLabel}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 shrink-0">
                <label
                  htmlFor="visitor-chat-lang-select"
                  className="text-xs text-slate-400"
                >
                  {t.chatVisitorLanguageLabel}
                </label>
                <select
                  id="visitor-chat-lang-select"
                  value={visitorLang}
                  onChange={(e) => {
                    const nextLang = e.target.value
                    setVisitorLang(nextLang)
                    setHasManualChatLang(true)
                    if (typeof window !== 'undefined') {
                      localStorage.setItem(`youbit_chat_lang_manual_${ownerUserId}`, '1')
                    }
                  }}
                  className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  {VISITOR_LANGUAGES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {chatEntryState === 'guest' && (
                <div className="rounded-xl bg-blue-500/10 border border-blue-500/25 px-3 py-2 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <span>
                    {t === getChatTranslations('es')
                      ? 'El número de mensajes para usuarios no registrados es limitado; para chatear con más fluidez crea tu cuenta gratis en menos de un minuto.'
                      : 'Guest messaging has a message limit; create a free account in under a minute to chat more smoothly.'}
                  </span>
                  <a
                    href="https://youbit.vercel.app/login"
                    className="text-blue-300 hover:text-blue-200 font-semibold underline underline-offset-2 shrink-0"
                  >
                    {t === getChatTranslations('es') ? 'Crear cuenta gratis' : 'Create free account'}
                  </a>
                </div>
              )}

              {chatEntryState === 'authenticated_not_in_agenda' && (
                <div className="rounded-xl bg-slate-800/70 border border-slate-700/70 px-3 py-1.5 text-[11px] text-slate-300 shrink-0">
                  {t === getChatTranslations('es')
                    ? 'Chateando con tu cuenta registrada (aún no conectado en tu Agenda).'
                    : 'Chatting with your registered account (not yet connected in your Contacts).'}
                </div>
              )}

              {chatEntryState === 'contact_in_agenda' && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 text-[11px] text-emerald-200 shrink-0">
                  {t === getChatTranslations('es')
                    ? 'Conversación directa con un contacto de tu Agenda.'
                    : 'Direct conversation with a contact in your Agenda.'}
                </div>
              )}

              {!isAuthenticatedViewer && !conversationId && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
                  <input
                    type="text"
                    required
                    aria-required="true"
                    value={visitorName}
                    onChange={(e) => {
                      setVisitorName(e.target.value)
                      if (errorMsg) setErrorMsg(null)
                    }}
                    placeholder={
                      (t.chatVisitorNamePlaceholder || 'Your name')
                        .replace(/\s*\((optional|opcional)\)\s*$/i, '')
                        .trim()
                    }
                    className="min-h-11 rounded-xl bg-slate-950 border border-slate-700/90 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="email"
                    value={visitorEmail}
                    onChange={(e) => setVisitorEmail(e.target.value)}
                    placeholder={t.chatVisitorEmailPlaceholder}
                    className="min-h-11 rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div
                ref={messagesContainerRef}
                className="flex-1 min-h-0 overflow-y-auto space-y-2.5 rounded-xl bg-slate-950/70 border border-slate-800/90 p-3.5"
              >
                {hasMoreMessages && messages.length > 0 && (
                  <div className="flex justify-center pb-1">
                    <button
                      type="button"
                      disabled={loadingOlder}
                      onClick={() => void handleLoadOlderMessages()}
                      className="px-3 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 disabled:opacity-50 text-[11px] font-medium text-blue-300 border border-slate-700 transition-colors cursor-pointer"
                    >
                      {loadingOlder ? '...' : t.chatLoadOlderMessagesButton}
                    </button>
                  </div>
                )}
                
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">{t.chatVisitorEmptyState}</p>
                ) : (
                  messages.map((msg) => {
                    const isVisitor = msg.sender_type === 'visitor'
                    const preferOriginal = !!showOriginalByMsgId[msg.id]
                    const hasTranslation = Boolean(msg.was_translated && msg.translated_text)
                    const displayText =
                      !isVisitor && hasTranslation && !preferOriginal
                        ? msg.translated_text!
                        : msg.original_text

                    return (
                      <div
                        key={msg.id}
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-1.5 ${
                          isVisitor
                            ? 'ml-auto bg-blue-600/25 border border-blue-500/35 text-slate-100'
                            : 'mr-auto bg-slate-800/95 border border-slate-700/70 text-slate-200'
                        }`}
                      >
                        <p
                          dir={
                            (!isVisitor && hasTranslation && !preferOriginal
                              ? msg.translated_lang
                              : msg.original_lang
                            )
                              ?.trim()
                              .toLowerCase()
                              .startsWith('ar')
                              ? 'rtl'
                              : 'ltr'
                          }
                          className="whitespace-pre-wrap break-words leading-relaxed"
                        >
                          {displayText}
                        </p>
                        {!isVisitor && hasTranslation && (
                        <button
                          type="button"
                          onClick={() => toggleOriginal(msg.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-blue-300 hover:text-blue-200 cursor-pointer"
                        >
                          <Languages className="w-3.5 h-3.5" />
                          <span>
                            {visitorLang === 'es'
                              ? preferOriginal
                                ? t.chatViewTranslated
                                : t.chatViewOriginal
                              : preferOriginal
                                ? 'View translation'
                                : 'View original'}
                          </span>
                        </button>
                      )}
                      </div>
                    )
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <div className="min-h-[18px] flex items-center justify-between gap-2 px-1 shrink-0">
                {isOwnerTyping ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                    <span>{t.chatTypingIndicator}</span>
                  </span>
                ) : (
                  <span />
                )}
                {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
              </div>

              <form onSubmit={handleSendMessage} className="flex items-center gap-2 shrink-0 pt-0.5">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    setDraft(nextVal)
                    notifyTyping(nextVal.trim().length > 0)
                  }}
                  placeholder={t.chatSendPlaceholder}
                  className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{sending ? t.chatVisitorSending : t.chatSendButton}</span>
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}