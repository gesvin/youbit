'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  Send,
  Search,
  ArrowLeft,
  MessageSquare,
  Ban,
  CheckCircle,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { getChatTranslations } from '@/plugins/multilingual-chat/i18n'

export interface OwnerChatConversationSummary {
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
  created_at: string
}

interface OwnerChatConsoleModalProps {
  isOpen: boolean
  onClose: () => void
  userId: string
  lang: 'es' | 'en'
  initialConversationId?: string | null
  mode?: 'all' | 'pending'
}

export default function OwnerChatConsoleModal({
  isOpen,
  onClose,
  userId,
  lang,
  initialConversationId = null,
  mode = 'all',
}: OwnerChatConsoleModalProps) {
  const supabase = useMemo(() => createClient(), [])
  const chatT = getChatTranslations(lang)

  const [conversations, setConversations] = useState<OwnerChatConversationSummary[]>([])
  const [loadingConvs, setLoadingConvs] = useState(false)
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversationId
  )
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(
    Boolean(initialConversationId)
  )

  const [pinnedConvId, setPinnedConvId] = useState<string | null>(
    initialConversationId
  )

  const [searchQuery, setSearchQuery] = useState('')
  const [messages, setMessages] = useState<OwnerChatMessage[]>([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const [listFilter, setListFilter] = useState<'all' | 'pending'>('all')
  const [isVisitorTyping, setIsVisitorTyping] = useState(false)
  const ownerTypingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const lastOwnerTypingSentRef = useRef<number>(0)
  const visitorTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!isOpen) {
      setPinnedConvId(null)
      return
    }
    setSelectedConvId(initialConversationId)
    setPinnedConvId(initialConversationId)
    setMobileShowThread(Boolean(initialConversationId))
    setFeedback(null)
  }, [isOpen, initialConversationId])

const loadConversations = useCallback(async () => {
    if (!userId) return
    setLoadingConvs(true)

    let query = supabase
        .from('chat_conversations')
        .select(
            'id, owner_user_id, visitor_name, visitor_language, owner_language, last_message_preview, last_message_at, unread_by_owner, status'
        )
        .eq('owner_user_id', userId)
        .order('last_message_at', { ascending: false })

    if (listFilter !== 'all') {
        query = query.neq('status', 'blocked')
    } else {
        query = query.neq('status', 'blocked')
    }

    const { data, error } = await query
    if (!error && data) {
        const list = data as OwnerChatConversationSummary[]
        setConversations(list)
        setSelectedConvId((prev) => {
            if (prev && list.some((c) => c.id === prev)) return prev
            if (
                initialConversationId &&
                list.some((c) => c.id === initialConversationId)
            ) {
                return initialConversationId
            }
            return list[0]?.id ?? null
        })
    }
    setLoadingConvs(false)
}, [userId, listFilter, supabase, initialConversationId])

  useEffect(() => {
    if (!isOpen || !userId) return
    void loadConversations()
  }, [isOpen, userId, loadConversations])

  useEffect(() => {
    if (!isOpen || !selectedConvId) {
      setMessages([])
      return
    }

    let active = true
    const convId = selectedConvId
    let typingChannel: ReturnType<typeof supabase.channel> | null = null

    queueMicrotask(() => {
      if (active) setLoadingMsgs(true)
    })

    Promise.all([
      supabase
        .from('chat_messages')
        .select(
          'id, conversation_id, sender_type, original_text, original_lang, translated_text, translated_lang, was_translated, created_at'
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

      const channel = supabase
        .channel(`chat-conv-${convId}`, {
          config: { broadcast: { ack: false } },
        })
        .on('broadcast', { event: 'typing' }, (payload) => {
          if (!active) return
          const data = (payload?.payload ?? payload) as {
            conversationId?: string
            senderType?: string
            isTyping?: boolean
          }
          if (
            data?.conversationId !== convId ||
            data?.senderType !== 'visitor'
          ) {
            return
          }

          if (visitorTypingTimeoutRef.current) {
            clearTimeout(visitorTypingTimeoutRef.current)
            visitorTypingTimeoutRef.current = null
          }

          if (data.isTyping === false) {
            setIsVisitorTyping(false)
            return
          }

          setIsVisitorTyping(true)
          visitorTypingTimeoutRef.current = setTimeout(() => {
            if (active) setIsVisitorTyping(false)
          }, 2500)
        })
        .subscribe()

      typingChannel = channel
      ownerTypingChannelRef.current = channel

      if (!msgsRes.error && msgsRes.data) {
        setMessages(msgsRes.data as OwnerChatMessage[])
      }
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread_by_owner: 0 } : c))
      )
      setLoadingMsgs(false)
    })

    return () => {
      active = false
      ownerTypingChannelRef.current = null
      if (visitorTypingTimeoutRef.current) {
        clearTimeout(visitorTypingTimeoutRef.current)
        visitorTypingTimeoutRef.current = null
      }
      setIsVisitorTyping(false)
      if (typingChannel) {
        void supabase.removeChannel(typingChannel)
      }
    }
  }, [isOpen, selectedConvId, supabase])

  useEffect(() => {
    if (!isOpen || !userId) return

    const channel = supabase
      .channel(`owner-console-${userId}-${mode}`)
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
                if (incoming.sender_type === 'visitor') {
                    if (visitorTypingTimeoutRef.current) {
                        clearTimeout(visitorTypingTimeoutRef.current)
                        visitorTypingTimeoutRef.current = null
                    }
                    setIsVisitorTyping(false)
                }
              void supabase
                .from('chat_messages')
                .update({ read_by_owner: true })
                .eq('id', incoming.id)
              void supabase
                .from('chat_conversations')
                .update({ unread_by_owner: 0 })
                .eq('id', incoming.conversation_id)
            }
          }

          void loadConversations()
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
          void loadConversations()
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [isOpen, userId, mode, selectedConvId, supabase, loadConversations])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isVisitorTyping, selectedConvId, isOpen])

  const pendingConversationsCount = useMemo(
    () =>
      conversations.filter(
        (c) =>
          c.status !== 'blocked' &&
          Math.max(0, Number(c.unread_by_owner ?? 0)) > 0
      ).length,
    [conversations]
  )

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return conversations.filter((c) => {
      if (listFilter === 'pending') {
        const unread = Math.max(0, Number(c.unread_by_owner ?? 0))
        const isStillPinnedPending = c.id === pinnedConvId && unread > 0
        if (unread === 0 && !isStillPinnedPending) {
          return false
        }
      }
      if (!q) return true
      const name = (c.visitor_name || '').toLowerCase()
      const preview = (c.last_message_preview || '').toLowerCase()
      const visitorLang = (c.visitor_language || '').toLowerCase()
      return name.includes(q) || preview.includes(q) || visitorLang.includes(q)
    })
  }, [conversations, listFilter, pinnedConvId, searchQuery])

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  )

  const handleSelectConversation = (convId: string) => {
    setSelectedConvId(convId)
    setMobileShowThread(true)
    setFeedback(null)
  }

  const emitOwnerTyping = (isTyping: boolean) => {
    if (!selectedConvId) return
    const payload = {
      conversationId: selectedConvId,
      senderType: 'owner' as const,
      isTyping,
      sentAt: Date.now(),
    }

    if (ownerTypingChannelRef.current) {
      void ownerTypingChannelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload,
      })
    }

    fetch('/api/chat/typing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: selectedConvId,
        senderType: 'owner',
        isTyping,
      }),
    }).catch(() => {})
  }

  const notifyOwnerTyping = (hasText: boolean) => {
    if (!selectedConvId) return
    if (!hasText) {
      lastOwnerTypingSentRef.current = 0
      emitOwnerTyping(false)
      return
    }
    const now = Date.now()
    if (now - lastOwnerTypingSentRef.current < 600) return
    lastOwnerTypingSentRef.current = now
    emitOwnerTyping(true)
  }
  
  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanText = replyText.trim()
    if (!cleanText || !userId || !selectedConvId || sendingReply) return
    if (selectedConversation?.status === 'blocked') return

    setSendingReply(true)
    setFeedback(null)

    lastOwnerTypingSentRef.current = 0
    emitOwnerTyping(false)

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
        setFeedback(
          data?.error ||
            (lang === 'es'
              ? 'No se pudo enviar la respuesta.'
              : 'Could not send reply.')
        )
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
      setPinnedConvId((prev) => (prev === selectedConvId ? null : prev))
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConvId ? { ...c, unread_by_owner: 0 } : c
        )
      )
      await loadConversations()
    } catch {
      setFeedback(
        lang === 'es'
          ? 'Error de red al enviar la respuesta.'
          : 'Network error while sending reply.'
      )
    } finally {
      setSendingReply(false)
    }
  }

  const handleToggleBlock = async () => {
    if (!selectedConversation || updatingStatus) return
    const nextStatus =
      selectedConversation.status === 'blocked' ? 'open' : 'blocked'
    setUpdatingStatus(true)
    const { error } = await supabase
      .from('chat_conversations')
      .update({ status: nextStatus })
      .eq('id', selectedConversation.id)
      .eq('owner_user_id', userId)

    setUpdatingStatus(false)
    if (!error) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConversation.id ? { ...c, status: nextStatus } : c
        )
      )
    }
  }

  if (!isOpen || typeof document === 'undefined') return null

  const headerTitle =
    mode === 'pending' && listFilter === 'pending' && pendingConversationsCount > 0
      ? chatT.chatPendingConversationsLabel
      : chatT.chatInboxTitle

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-5 bg-slate-950/85 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      <div className="w-full max-w-5xl h-[90vh] max-h-[820px] rounded-2xl bg-[#1E293B] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden">
        {/* Cabecera superior de la consola */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-900/80 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {headerTitle}
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {chatT.chatInboxSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={chatT.chatCloseButtonLabel}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cuerpo estilo WhatsApp: 2 columnas en escritorio, alternancia limpia en móvil */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[320px_1fr]">
          {/* Columna izquierda: Lista de conversaciones */}
          <aside
            className={`min-h-0 flex flex-col border-r border-slate-800 bg-slate-900/40 ${
              mobileShowThread ? 'hidden md:flex' : 'flex'
            }`}
          >
            <div className="p-3 border-b border-slate-800/80 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={chatT.chatSearchPlaceholder}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-2">
                <button
                  type="button"
                  onClick={() => setListFilter('all')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    listFilter === 'all'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-950/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {lang === 'es' ? 'Todas' : 'All'} ({conversations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('pending')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    listFilter === 'pending'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-950/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {chatT.chatPendingBadgeLabel} ({pendingConversationsCount})                  
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/60">
              {loadingConvs ? (
                <p className="p-4 text-xs text-slate-400">
                  {lang === 'es'
                    ? 'Cargando conversaciones...'
                    : 'Loading conversations...'}
                </p>
              ) : filteredConversations.length === 0 ? (
                <p className="p-6 text-xs text-slate-400 text-center">
                  {mode === 'pending'
                    ? lang === 'es'
                      ? 'No hay conversaciones pendientes.'
                      : 'No pending conversations.'
                    : lang === 'es'
                      ? 'No hay conversaciones todavía.'
                      : 'No conversations yet.'}
                </p>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = conv.id === selectedConvId
                  const unread = Math.max(0, Number(conv.unread_by_owner ?? 0))
                  const isBlocked = conv.status === 'blocked'

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`w-full text-left p-3.5 flex items-start justify-between gap-2.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600/20 border-l-2 border-l-blue-500'
                          : 'hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-white truncate">
                            {conv.visitor_name ||
                              (lang === 'es' ? 'Visitante' : 'Visitor')}
                          </span>
                          {conv.visitor_language && (
                            <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                              {conv.visitor_language}
                            </span>
                          )}
                          {isBlocked && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 shrink-0">
                              {chatT.chatConversationBlockedBadge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 truncate">
                          {conv.last_message_preview ||
                            chatT.chatNoMessagesInThread}
                        </p>
                      </div>

                      {unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {unread}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          {/* Columna derecha: Hilo activo */}
          <section
            className={`min-h-0 flex flex-col bg-slate-950/60 ${
              mobileShowThread ? 'flex' : 'hidden md:flex'
            }`}
          >
            {!selectedConversation ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-500 space-y-2">
                <MessageSquare className="w-8 h-8 opacity-60" />
                <p className="text-xs sm:text-sm">
                  {chatT.chatSelectConversationPrompt}
                </p>
              </div>
            ) : (
              <>
                {/* Barra de contexto del hilo activo */}
                <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/70 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setMobileShowThread(false)}
                      className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{chatT.chatBackToListButton}</span>
                    </button>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {selectedConversation.visitor_name ||
                          (lang === 'es' ? 'Visitante' : 'Visitor')}
                      </p>
                      <p className="text-[11px] text-slate-400 uppercase">
                        {(selectedConversation.owner_language || 'es') +
                          ' ↔ ' +
                          (selectedConversation.visitor_language || 'en')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleToggleBlock()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
                      selectedConversation.status === 'blocked'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-500/30'
                    }`}
                  >
                    {selectedConversation.status === 'blocked' ? (
                      <>
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{chatT.chatUnblockConversationButton}</span>
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        <span>{chatT.chatBlockConversationButton}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Mensajes del hilo */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                  {loadingMsgs ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      {lang === 'es'
                        ? 'Cargando mensajes...'
                        : 'Loading messages...'}
                    </p>
                  ) : messages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-8">
                      {chatT.chatNoMessagesInThread}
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
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-1.5 ${
                            isOwner
                              ? 'ml-auto bg-blue-600/25 border border-blue-500/35 text-slate-100'
                              : 'mr-auto bg-slate-800/95 border border-slate-700/70 text-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
                            <span>
                              {isOwner
                                ? lang === 'es'
                                  ? 'Tú'
                                  : 'You'
                                : selectedConversation.visitor_name ||
                                  (lang === 'es' ? 'Visitante' : 'Visitor')}
                            </span>
                            <span className="uppercase">
                              {isOwner
                                ? `${msg.original_lang || ''} → ${msg.translated_lang || ''}`
                                : msg.translated_lang || msg.original_lang || ''}
                            </span>
                          </div>

                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {primaryText}
                          </p>

                          {!isOwner &&
                            msg.was_translated &&
                            msg.translated_text && (
                              <p className="text-[11px] text-slate-400 border-t border-slate-700/60 pt-1">
                                {lang === 'es' ? 'Original' : 'Original'}:{' '}
                                {msg.original_text}
                              </p>
                            )}

                          {isOwner &&
                            msg.was_translated &&
                            msg.translated_text && (
                              <p className="text-[11px] text-blue-300/90 border-t border-blue-500/20 pt-1">
                                {lang === 'es'
                                  ? `Enviado (${msg.translated_lang})`
                                  : `Sent (${msg.translated_lang})`}
                                : {msg.translated_text}
                              </p>
                            )}
                        </div>
                      )
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                <div className="min-h-[20px] px-4 py-1 flex items-center justify-between gap-2 shrink-0 bg-slate-900/60 border-t border-slate-800/50">
                  {isVisitorTyping ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-blue-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                      <span>{chatT.chatTypingIndicator}</span>
                    </span>
                  ) : (
                    <span />
                  )}
                  {feedback && <p className="text-xs text-rose-400">{feedback}</p>}
                </div>

                {/* Caja de envío */}
                <form
                  onSubmit={(e) => void handleSendReply(e)}
                  className="p-3 border-t border-slate-800 bg-slate-900/80 flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={replyText}
                    disabled={selectedConversation.status === 'blocked'}
                    onChange={(e) => {
                        const nextVal = e.target.value
                        setReplyText(nextVal)
                        notifyOwnerTyping(nextVal.trim().length > 0)
                    }}
                    placeholder={chatT.chatSendPlaceholder}
                    className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      sendingReply ||
                      !replyText.trim() ||
                      selectedConversation.status === 'blocked'
                    }
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>{chatT.chatSendButton}</span>
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body
  )
}