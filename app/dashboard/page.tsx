// app/dashboard/page.tsx
'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Send, RefreshCw, MessageSquare } from 'lucide-react'
import Logo from '@/components/Logo'
import { createClient } from '@/lib/supabase'

interface OwnerConversation {
  id: string
  owner_user_id: string
  visitor_name: string | null
  visitor_language: string | null
  owner_language: string | null
  last_message_preview: string | null
  last_message_at: string | null
  unread_by_owner: number | null
  status: string | null
}

interface OwnerChatMessage {
  id: string
  conversation_id: string
  sender_type: 'visitor' | 'owner' | string
  original_text: string
  original_lang: string | null
  translated_text: string | null
  translated_lang: string | null
  was_translated: boolean | null
  translation_fallback_reason: string | null
  created_at: string
}

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), [])

  const [userId, setUserId] = useState<string | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [conversations, setConversations] = useState<OwnerConversation[]>([])
  const [loadingConvs, setLoadingConvs] = useState(false)
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null)
  const [messages, setMessages] = useState<OwnerChatMessage[]>([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const loadConversations = useCallback(
    async (uid: string) => {
      setLoadingConvs(true)
      const { data, error } = await supabase
        .from('chat_conversations')
        .select(
          'id, owner_user_id, visitor_name, visitor_language, owner_language, last_message_preview, last_message_at, unread_by_owner, status'
        )
        .eq('owner_user_id', uid)
        .order('last_message_at', { ascending: false })

      if (!error && data) {
        const list = data as OwnerConversation[]
        setConversations(list)
        setSelectedConvId((prev) => prev ?? list[0]?.id ?? null)
      }
      setLoadingConvs(false)
    },
    [supabase]
  )

  const loadMessages = useCallback(
    async (convId: string) => {
      setLoadingMsgs(true)
      const { data, error } = await supabase
        .from('chat_messages')
        .select(
          'id, conversation_id, sender_type, original_text, original_lang, translated_text, translated_lang, was_translated, translation_fallback_reason, created_at'
        )
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true })

      if (!error && data) {
        setMessages(data as OwnerChatMessage[])
      }

      await supabase
        .from('chat_messages')
        .update({ read_by_owner: true })
        .eq('conversation_id', convId)
        .eq('read_by_owner', false)

      await supabase
        .from('chat_conversations')
        .update({ unread_by_owner: 0 })
        .eq('id', convId)

      setLoadingMsgs(false)
    },
    [supabase]
  )

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return
      const uid = data.user?.id ?? null
      setUserId(uid)
      setLoadingSession(false)
      if (uid) {
        loadConversations(uid)
      }
    })
    return () => {
      active = false
    }
  }, [supabase, loadConversations])

  useEffect(() => {
    if (!selectedConvId) return

    let active = true
    const convId = selectedConvId

    queueMicrotask(() => {
      if (!active) return
      setLoadingMsgs(true)
    })

    Promise.all([
      supabase
        .from('chat_messages')
        .select(
          'id, conversation_id, sender_type, original_text, original_lang, translated_text, translated_lang, was_translated, translation_fallback_reason, created_at'
        )
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true }),
      supabase
        .from('chat_messages')
        .update({ read_by_owner: true })
        .eq('conversation_id', convId)
        .eq('read_by_owner', false),
      supabase
        .from('chat_conversations')
        .update({ unread_by_owner: 0 })
        .eq('id', convId),
    ]).then(([msgsRes]) => {
      if (!active) return
      if (!msgsRes.error && msgsRes.data) {
        setMessages(msgsRes.data as OwnerChatMessage[])
      }
      setLoadingMsgs(false)
    })

    return () => {
      active = false
    }
  }, [selectedConvId, supabase])

  // Suscripción Realtime para nuevos mensajes y actualizaciones de conversación
  useEffect(() => {
    if (!userId) return

    const channelName = `owner-chat-panel-${userId}`
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        (payload) => {
          const incoming = payload.new as OwnerChatMessage
          if (!incoming?.id || !incoming?.conversation_id) return

          if (incoming.conversation_id === selectedConvId) {
            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
            )
            if (incoming.sender_type === 'visitor') {
              void supabase
                .from('chat_messages')
                .update({ read_by_owner: true })
                .eq('id', incoming.id)
            }
          }

          void loadConversations(userId)
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_conversations',
          filter: `owner_user_id=eq.${userId}`,
        },
        () => {
          void loadConversations(userId)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId, selectedConvId, supabase, loadConversations])

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  )

  const handleSendOwnerReply = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanText = replyText.trim()
    if (!cleanText || !userId || !selectedConvId || sendingReply) return

    setSendingReply(true)
    setFeedback(null)

    try {
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerUserId: userId,
          conversationId: selectedConvId,
          senderType: 'owner',
          text: cleanText,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setFeedback(data?.error || 'No se pudo enviar la respuesta.')
        setSendingReply(false)
        return
      }

      if (data?.message) {
        const created = data.message as OwnerChatMessage
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [...prev, created]
        )
      }

      setReplyText('')
      await loadConversations(userId)
      setFeedback('Respuesta enviada y procesada.')
    } catch {
      setFeedback('Error de red al enviar la respuesta.')
    } finally {
      setSendingReply(false)
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-6 bg-[#0F172A] text-white pb-24">
      <div className="w-full max-w-md space-y-6 pt-6">
        <div className="flex justify-center mb-2">
          <Logo size="sm" variant="light" />
        </div>

        <div className="bg-[#1E293B] p-6 rounded-2xl shadow-lg border border-slate-800 space-y-2">
          <h1 className="text-xl font-bold text-center text-white">
            Mi Perfil
          </h1>
          <p className="text-sm text-slate-400 text-center">
            Gestiona tu identidad digital y tus conversaciones activas.
          </p>
        </div>

        {/* Panel mínimo de prueba para responder como dueño */}
        {!loadingSession && userId && (
          <section className="bg-[#1E293B] p-5 rounded-2xl shadow-lg border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-bold text-white">
                  Prueba Chat · Respuesta del Dueño
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadConversations(userId)
                  if (selectedConvId) loadMessages(selectedConvId)
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                title="Actualizar"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingConvs ? (
              <p className="text-xs text-slate-400">Cargando conversaciones...</p>
            ) : conversations.length === 0 ? (
              <p className="text-xs text-slate-400">
                No hay conversaciones de chat todavía para tu perfil.
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-slate-400">
                    Conversación activa
                  </label>
                  <select
                    value={selectedConvId ?? ''}
                    onChange={(e) => {
                      const nextId = e.target.value || null
                      setSelectedConvId(nextId)
                      if (!nextId) {
                        setMessages([])
                      }
                    }}
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    {conversations.map((conv) => (
                      <option key={conv.id} value={conv.id}>
                        {(conv.visitor_name || 'Visitante') +
                          ` (${conv.visitor_language || '?'}) · ` +
                          (conv.last_message_preview || 'Sin mensajes')}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedConversation && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                    <span>
                      Idioma dueño:{' '}
                      <strong className="text-slate-200 uppercase">
                        {selectedConversation.owner_language || 'nl'}
                      </strong>
                    </span>
                    <span>
                      Idioma visitante:{' '}
                      <strong className="text-slate-200 uppercase">
                        {selectedConversation.visitor_language || 'en'}
                      </strong>
                    </span>
                  </div>
                )}

                <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl bg-slate-950/80 border border-slate-800 p-3">
                  {loadingMsgs ? (
                    <p className="text-xs text-slate-500 text-center py-3">
                      Cargando mensajes...
                    </p>
                  ) : messages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-3">
                      Sin mensajes en esta conversación.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const isOwner = msg.sender_type === 'owner'
                      const primaryText =
                        !isOwner && msg.was_translated && msg.translated_text
                          ? msg.translated_text
                          : msg.original_text

                      return (
                        <div
                          key={msg.id}
                          className={`rounded-xl px-3 py-2 text-xs space-y-1 ${
                            isOwner
                              ? 'bg-blue-600/20 border border-blue-500/30 text-slate-100 ml-5'
                              : 'bg-slate-800/90 border border-slate-700/70 text-slate-200 mr-5'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{isOwner ? 'Tú (dueño)' : 'Visitante'}</span>
                            <span className="uppercase">
                              {isOwner
                                ? `${msg.original_lang || ''} → ${msg.translated_lang || ''}`
                                : msg.translated_lang || msg.original_lang || ''}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap break-words">
                            {primaryText}
                          </p>
                          {!isOwner &&
                            msg.was_translated &&
                            msg.translated_text && (
                              <p className="text-[11px] text-slate-400 border-t border-slate-700/60 pt-1">
                                Original: {msg.original_text}
                              </p>
                            )}
                          {isOwner &&
                            msg.was_translated &&
                            msg.translated_text && (
                              <p className="text-[11px] text-blue-300/90 border-t border-blue-500/20 pt-1">
                                Enviado al visitante ({msg.translated_lang}):{' '}
                                {msg.translated_text}
                              </p>
                            )}
                        </div>
                      )
                    })
                  )}
                </div>

                {feedback && (
                  <p className="text-[11px] text-emerald-300">{feedback}</p>
                )}

                <form
                  onSubmit={handleSendOwnerReply}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Escribe tu respuesta como dueño..."
                    className="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingReply ? '...' : 'Enviar'}</span>
                  </button>
                </form>
              </>
            )}
          </section>
        )}
      </div>
    </main>
  )
}