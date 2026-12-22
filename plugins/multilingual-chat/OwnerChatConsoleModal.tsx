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
  UserPlus,
  UserCheck,
  User,
  Clock,
  Sparkles,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { getChatTranslations } from '@/plugins/multilingual-chat/i18n'

type ParticipantRelationKind = 'guest' | 'registered' | 'in_agenda'
type InviteButtonState =
  | 'hidden'
  | 'can_invite'
  | 'sending'
  | 'pending_sent'
  | 'pending_received'

type ViewerConversationRole = 'owner' | 'visitor'
type ComposerTone = 'professional' | 'friendly' | 'formal' | 'direct' | 'empathetic'
type ComposerLength = 'short' | 'normal' | 'detailed'
type ComposerIntent = 'accept' | 'decline' | 'request_info' | 'propose_time'

interface PolishPreviewState {
  draftText: string
  previewText: string
  targetLang: string
  appliedTone: ComposerTone
  appliedLength: ComposerLength
}

export interface OwnerChatConversationSummary {
  id: string
  owner_user_id: string
  visitor_user_id?: string | null
  viewer_role?: ViewerConversationRole
  counterpart_user_id?: string | null
  counterpart_name?: string | null
  counterpart_language?: string | null
  my_language?: string | null
  visitor_name: string | null
  visitor_language: string | null
  owner_language: string | null
  last_message_preview: string | null
  last_message_at: string | null
  unread_by_owner: number | null
  archived_at?: string | null
  status: string | null
  visitor_avatar_url?: string | null
  visitor_username?: string | null
  visitor_relation?: ParticipantRelationKind
}

interface ProfileRow {
  id: string
  username: string | null
  full_name: string | null
  avatar_url: string | null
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
  initialCounterpartUserId?: string | null
  initialCounterpartName?: string | null
  mode?: 'all' | 'pending'
}

function getRelationMeta(
  relation: ParticipantRelationKind | undefined,
  lang: 'es' | 'en',
  chatT: ReturnType<typeof getChatTranslations> & {
    chatRelationInAgenda?: string
    chatRelationRegistered?: string
    chatRelationGuest?: string
  }
) {
  if (relation === 'in_agenda') {
    return {
      label:
        chatT.chatRelationInAgenda ||
        (lang === 'es' ? 'En tu Agenda' : 'In your Contacts'),
      icon: UserCheck,
      dotClass: 'bg-emerald-500 text-slate-950 border-slate-900',
      pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    }
  }
  if (relation === 'registered') {
    return {
      label:
        chatT.chatRelationRegistered ||
        (lang === 'es' ? 'Usuario registrado' : 'Registered user'),
      icon: User,
      dotClass: 'bg-blue-500 text-white border-slate-900',
      pillClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    }
  }
  return {
    label:
      chatT.chatRelationGuest || (lang === 'es' ? 'Invitado' : 'Guest'),
    icon: User,
    dotClass: 'bg-slate-600 text-slate-200 border-slate-900',
    pillClass: 'bg-slate-800 text-slate-300 border-slate-700',
  }
}

function getInitials(name: string | null | undefined, fallback: string): string {
  const clean = (name || '').trim()
  if (!clean) return fallback.slice(0, 1).toUpperCase()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
}

function ParticipantAvatarWithBadge({
  name,
  avatarUrl,
  relation,
  lang,
  chatT,
  size = 'sm',
}: {
  name: string | null | undefined
  avatarUrl?: string | null
  relation?: ParticipantRelationKind
  lang: 'es' | 'en'
  chatT: ReturnType<typeof getChatTranslations> & {
    chatRelationInAgenda?: string
    chatRelationRegistered?: string
    chatRelationGuest?: string
  }
  size?: 'sm' | 'md'
}) {
  const meta = getRelationMeta(relation, lang, chatT)
  const IconComponent = meta.icon
  const boxSize = size === 'md' ? 'w-10 h-10 text-xs' : 'w-9 h-9 text-[11px]'
  const badgeSize = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'
  const badgeIconSize = size === 'md' ? 'w-2.5 h-2.5' : 'w-2 h-2'
  const fallbackLabel = lang === 'es' ? 'Visitante' : 'Visitor'

  return (
    <div
      className={`relative ${boxSize} shrink-0`}
      title={meta.label}
      aria-label={meta.label}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name || fallbackLabel}
          width={size === 'md' ? 40 : 36}
          height={size === 'md' ? 40 : 36}
          loading="lazy"
          decoding="async"
          className={`${boxSize} rounded-full object-cover border border-slate-700 bg-slate-800`}
        />
      ) : (
        <div
          className={`${boxSize} rounded-full border border-slate-700 bg-slate-800 text-slate-200 font-semibold flex items-center justify-center select-none`}
        >
          {getInitials(name, fallbackLabel)}
        </div>
      )}

      <span
        title={meta.label}
        aria-label={meta.label}
        className={`absolute -bottom-0.5 -right-0.5 ${badgeSize} rounded-full border-2 flex items-center justify-center ${meta.dotClass}`}
      >
        <IconComponent className={badgeIconSize} />
      </span>
    </div>
  )
}

function isRtlLanguageCode(code: string | null | undefined): boolean {
  if (!code) return false
  return code.trim().toLowerCase().startsWith('ar')
}

export default function OwnerChatConsoleModal({
  isOpen,
  onClose,
  userId,
  lang,
  initialConversationId = null,
  initialCounterpartUserId = null,
  initialCounterpartName = null,
  mode = 'all',
}: OwnerChatConsoleModalProps) {
  const supabase = useMemo(() => createClient(), [])
  const chatT = getChatTranslations(lang)

  const [conversations, setConversations] = useState<OwnerChatConversationSummary[]>([])
  const conversationsRef = useRef<OwnerChatConversationSummary[]>([])

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])


  const [loadingConvs, setLoadingConvs] = useState(false)
  const isLoadingConvsRef = useRef(false)
  const pendingReloadRef = useRef(false)
  const draftConvId = useMemo(
    () =>
      !initialConversationId && initialCounterpartUserId
        ? `draft:${initialCounterpartUserId}`
        : null,
    [initialConversationId, initialCounterpartUserId]
  )

  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversationId ?? draftConvId
  )
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(
    Boolean(initialConversationId)
  )
  

  const [searchQuery, setSearchQuery] = useState('')
  const [messages, setMessages] = useState<OwnerChatMessage[]>([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null)
  const [sendingInviteForUserId, setSendingInviteForUserId] = useState<string | null>(null)
  const [pendingSentUserIds, setPendingSentUserIds] = useState<Set<string>>(new Set())
  const [pendingReceivedUserIds, setPendingReceivedUserIds] = useState<Set<string>>(new Set())
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const [listFilter, setListFilter] = useState<'all' | 'archived'>('all')
  const [contextMenu, setContextMenu] = useState<{
    convId: string
    x: number
    y: number
  } | null>(null)
  const [isVisitorTyping, setIsVisitorTyping] = useState(false)
  const [showAssistant, setShowAssistant] = useState(false)
  const [tone, setTone] = useState<ComposerTone>('professional')
  const [length, setLength] = useState<ComposerLength>('normal')
  const [selectedIntent, setSelectedIntent] = useState<ComposerIntent | null>(null)
  const [polishing, setPolishing] = useState(false)
  const [polishPreview, setPolishPreview] = useState<PolishPreviewState | null>(null)
  const ownerTypingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const lastOwnerTypingSentRef = useRef<number>(0)
  const visitorTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleCloseModal = () => {
    setFeedback(null)
    setInviteFeedback(null)
    setMobileShowThread(false)
    setContextMenu(null)
    onClose()
  }

  useEffect(() => {
    if (!isOpen) return
    let active = true
    const targetInitialId = initialConversationId ?? draftConvId
    void Promise.resolve().then(() => {
      if (!active) return
      setSelectedConvId(targetInitialId)
      setMobileShowThread(Boolean(targetInitialId))
      setFeedback(null)
      setInviteFeedback(null)
    })
    return () => {
      active = false
    }
  }, [isOpen, initialConversationId, draftConvId])

  const loadConversations = useCallback(async () => {
    if (!userId || isLoadingConvsRef.current) return
    isLoadingConvsRef.current = true
    if (conversationsRef.current.length === 0) {
      setLoadingConvs(true)
    }

    try {

    const [convsRes, myConnectionsRes, sentPendingRes, receivedPendingRes] = await Promise.all([
      supabase
        .from('chat_conversations')
        .select(
          'id, owner_user_id, visitor_user_id, visitor_name, visitor_language, owner_language, last_message_preview, last_message_at, unread_by_owner, status, archived_at'
        )
        .or(`owner_user_id.eq.${userId},visitor_user_id.eq.${userId}`)
        .neq('status', 'blocked')
        .order('last_message_at', { ascending: false }),
      supabase
        .from('connections')
        .select('contact_id')
        .eq('user_id', userId),
      supabase
        .from('connection_requests')
        .select('recipient_id')
        .eq('requester_id', userId)
        .eq('status', 'pending'),
      supabase
        .from('connection_requests')
        .select('requester_id')
        .eq('recipient_id', userId)
        .eq('status', 'pending'),
    ])

    if (!convsRes.error && convsRes.data) {
      const rawList = convsRes.data as OwnerChatConversationSummary[]
      const counterpartIds = Array.from(
        new Set(
          rawList
            .map((c) =>
              c.owner_user_id === userId ? c.visitor_user_id : c.owner_user_id
            )
            .filter(
              (id): id is string =>
                typeof id === 'string' && id.length > 0 && id !== userId
            )
        )
      )

      const profilesMap = new Map<string, ProfileRow>()
      if (counterpartIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .in('id', counterpartIds)

        if (profilesData) {
          for (const p of profilesData as ProfileRow[]) {
            if (p?.id) {
              profilesMap.set(p.id, p)
            }
          }
        }
      }

      const agendaSet = new Set<string>(
        (!myConnectionsRes.error && myConnectionsRes.data ? myConnectionsRes.data : [])
          .map((row: { contact_id?: string | null }) => row.contact_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )

      const sentSet = new Set<string>(
        (!sentPendingRes.error && sentPendingRes.data ? sentPendingRes.data : [])
          .map((row: { recipient_id?: string | null }) => row.recipient_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )

      const receivedSet = new Set<string>(
        (!receivedPendingRes.error && receivedPendingRes.data ? receivedPendingRes.data : [])
          .map((row: { requester_id?: string | null }) => row.requester_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )

      setPendingSentUserIds(sentSet)
      setPendingReceivedUserIds(receivedSet)

      const enrichedList: OwnerChatConversationSummary[] = rawList.map((conv) => {
        const isOwner = conv.owner_user_id === userId
        const viewerRole: ViewerConversationRole = isOwner ? 'owner' : 'visitor'

        if (isOwner) {
          const vId = conv.visitor_user_id ?? null
          if (!vId) {
            const fallbackName = conv.visitor_name || null
            return {
              ...conv,
              viewer_role: 'owner',
              counterpart_user_id: null,
              counterpart_name: fallbackName,
              counterpart_language: conv.visitor_language || 'en',
              my_language: conv.owner_language || 'es',
              visitor_avatar_url: null,
              visitor_username: null,
              visitor_relation: 'guest',
            }
          }

          const prof = profilesMap.get(vId)
          const relation: ParticipantRelationKind = agendaSet.has(vId)
            ? 'in_agenda'
            : 'registered'
          const resolvedName =
            conv.visitor_name || prof?.full_name || prof?.username || null

          return {
            ...conv,
            viewer_role: 'owner',
            counterpart_user_id: vId,
            counterpart_name: resolvedName,
            counterpart_language: conv.visitor_language || 'en',
            my_language: conv.owner_language || 'es',
            visitor_name: resolvedName,
            visitor_avatar_url: prof?.avatar_url ?? null,
            visitor_username: prof?.username ?? null,
            visitor_relation: relation,
          }
        }

        const ownerId = conv.owner_user_id
        const ownerProf = profilesMap.get(ownerId)
        const relation: ParticipantRelationKind = agendaSet.has(ownerId)
          ? 'in_agenda'
          : 'registered'
        const counterpartOwnerFallback =
          getChatTranslations(lang).chatCounterpartOwnerFallback
        const ownerDisplayName =
          ownerProf?.full_name ||
          ownerProf?.username ||
          counterpartOwnerFallback

        return {
          ...conv,
          viewer_role: viewerRole,
          counterpart_user_id: ownerId,
          counterpart_name: ownerDisplayName,
          counterpart_language: conv.owner_language || 'nl',
          my_language: conv.visitor_language || 'es',
          visitor_name: ownerDisplayName,
          visitor_avatar_url: ownerProf?.avatar_url ?? null,
          visitor_username: ownerProf?.username ?? null,
          visitor_relation: relation,
        }
      })

      let finalList = enrichedList
      if (draftConvId && initialCounterpartUserId) {
        const alreadyExists = enrichedList.some(
          (c) =>
            c.owner_user_id === initialCounterpartUserId ||
            c.visitor_user_id === initialCounterpartUserId
        )
        if (!alreadyExists) {
          const counterpartProf = profilesMap.get(initialCounterpartUserId)
          const draftName =
            initialCounterpartName ||
            counterpartProf?.full_name ||
            counterpartProf?.username ||
            (lang === 'es' ? 'Contacto' : 'Contact')
          const draftItem: OwnerChatConversationSummary = {
            id: draftConvId,
            owner_user_id: initialCounterpartUserId,
            visitor_user_id: userId,
            viewer_role: 'visitor',
            counterpart_user_id: initialCounterpartUserId,
            counterpart_name: draftName,
            counterpart_language: 'nl',
            my_language: lang,
            visitor_name: draftName,
            visitor_language: lang,
            owner_language: 'nl',
            last_message_preview:
              lang === 'es'
                ? 'Nueva conversación desde Agenda'
                : 'New conversation from Contacts',
            last_message_at: new Date().toISOString(),
            unread_by_owner: 0,
            status: 'open',
            visitor_avatar_url: counterpartProf?.avatar_url ?? null,
            visitor_username: counterpartProf?.username ?? null,
            visitor_relation: 'in_agenda',
          }
          finalList = [draftItem, ...enrichedList]
        }
      }

      setConversations(finalList)
      setSelectedConvId((prev) => {
        if (draftConvId && finalList.some((c) => c.id === draftConvId)) {
          return draftConvId
        }
        if (
          initialConversationId &&
          finalList.some((c) => c.id === initialConversationId)
        ) {
          return initialConversationId
        }
        if (prev && finalList.some((c) => c.id === prev)) return prev
        return finalList[0]?.id ?? null
      })
    }
    } finally {
      isLoadingConvsRef.current = false
      setLoadingConvs(false)
      if (pendingReloadRef.current) {
        pendingReloadRef.current = false
        void loadConversations()
      }
    }
  }, [
    userId,
    supabase,
    initialConversationId,
    initialCounterpartUserId,
    initialCounterpartName,
    draftConvId,
    lang,
  ])

  useEffect(() => {
    if (!isOpen || !userId) return
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadConversations()
    })
    return () => {
      active = false
    }
  }, [isOpen, userId, loadConversations])

  useEffect(() => {
    if (!isOpen || !selectedConvId || selectedConvId.startsWith('draft:')) {
      let cancelled = false
      void Promise.resolve().then(() => {
        if (!cancelled) {
          setMessages([])
          setLoadingMsgs(false)
          setIsVisitorTyping(false)
        }
      })
      return () => {
        cancelled = true
      }
    }

    let active = true
    const convId = selectedConvId
    let typingChannel: ReturnType<typeof supabase.channel> | null = null

    queueMicrotask(() => {
      if (active) setLoadingMsgs(true)
    })

    const activeConv = conversationsRef.current.find((c) => c.id === convId)
    const isCurrentOwner = activeConv?.owner_user_id === userId

    void Promise.all([
      supabase
        .from('chat_messages')
        .select(
          'id, conversation_id, sender_type, original_text, original_lang, translated_text, translated_lang, was_translated, created_at'
        )
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true }),
      ...(isCurrentOwner
        ? [
            supabase
              .from('chat_messages')
              .update({ read_by_owner: true })
              .eq('conversation_id', convId)
              .eq('read_by_owner', false),
            supabase
              .from('chat_conversations')
              .update({ unread_by_owner: 0 })
              .eq('id', convId),
          ]
        : []),
    ])
      .then(([msgsRes]) => {
        if (!active) return

        if (!msgsRes.error && msgsRes.data) {
          setMessages(msgsRes.data as OwnerChatMessage[])
        }

        if (isCurrentOwner) {
          let clearedUnread = false
          setConversations((prev) => {
            const current = prev.find((c) => c.id === convId)
            if (!current || Math.max(0, Number(current.unread_by_owner ?? 0)) === 0) {
              return prev
            }
            clearedUnread = true
            return prev.map((c) =>
              c.id === convId ? { ...c, unread_by_owner: 0 } : c
            )
          })
          if (clearedUnread && typeof window !== 'undefined') {
            window.dispatchEvent(new Event('youbit:activity-sync'))
          }
        }
      })
      .finally(() => {
        if (active) setLoadingMsgs(false)
      })

    let channelSubscribed = false

    const channel = supabase
      .channel(`chat-conv-${convId}`, {
        config: { broadcast: { ack: false, self: false } },
      })
      .on('broadcast', { event: 'typing' }, (payload: { payload?: unknown }) => {
        if (!active) return
        const data = (payload?.payload ?? payload) as {
          conversationId?: string
          senderType?: string
          isTyping?: boolean
        }
        const convInList = conversationsRef.current.find((c) => c.id === convId)
        const currentIsOwner = convInList
          ? convInList.owner_user_id === userId
          : true
        const expectedRemoteSenderType = currentIsOwner ? 'visitor' : 'owner'

        if (
          data?.conversationId !== convId ||
          data?.senderType !== expectedRemoteSenderType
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
      .subscribe((status: string) => {
        if (!active) return
        channelSubscribed = status === 'SUBSCRIBED'
      })

    typingChannel = Object.assign(channel, {
      get isSubscribed() {
        return channelSubscribed
      },
    })
    ownerTypingChannelRef.current = typingChannel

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
  }, [isOpen, selectedConvId, supabase, userId])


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
        (payload: { new: unknown }) => {
          const incoming = payload.new as OwnerChatMessage
          if (!incoming?.id || !incoming?.conversation_id) return

          const knownConv = conversationsRef.current.find(
            (c) => c.id === incoming.conversation_id
          )
          if (!knownConv && incoming.conversation_id !== selectedConvId) {
            if (isLoadingConvsRef.current) {
              pendingReloadRef.current = true
            } else {
              void loadConversations()
            }
            return
          }

          const preview = (
            incoming.translated_text ||
            incoming.original_text ||
            ''
          ).slice(0, 140)
          const isCurrentOpenConv = incoming.conversation_id === selectedConvId

          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== incoming.conversation_id) return c
              const isOwner = c.owner_user_id === userId
              const shouldIncrementUnread =
                isOwner &&
                incoming.sender_type === 'visitor' &&
                !isCurrentOpenConv &&
                c.status !== 'blocked'

              return {
                ...c,
                last_message_preview: preview || c.last_message_preview,
                last_message_at: incoming.created_at || new Date().toISOString(),
                unread_by_owner: shouldIncrementUnread
                  ? Math.max(0, Number(c.unread_by_owner ?? 0)) + 1
                  : isCurrentOpenConv && isOwner
                    ? 0
                    : c.unread_by_owner,
              }
            })
          )

          if (isCurrentOpenConv) {
            setMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
            )
            if (incoming.sender_type === 'visitor') {
              if (visitorTypingTimeoutRef.current) {
                clearTimeout(visitorTypingTimeoutRef.current)
                visitorTypingTimeoutRef.current = null
              }
              setIsVisitorTyping(false)
              if (knownConv?.owner_user_id === userId) {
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
          } else if (!isLoadingConvsRef.current) {
            void loadConversations()
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_conversations',
        },
        (payload: { new: unknown }) => {
          const updated = payload.new as Partial<OwnerChatConversationSummary> & {
            id?: string
            owner_user_id?: string | null
            visitor_user_id?: string | null
          }
          if (!updated?.id) return
          const matchesExisting = conversationsRef.current.some(
            (c) => c.id === updated.id
          )
          const matchesUser =
            updated.owner_user_id === userId ||
            updated.visitor_user_id === userId
          if (!matchesExisting && !matchesUser) return

          setConversations((prev) => {
            const exists = prev.some((c) => c.id === updated.id)
            if (!exists) {
              if (isLoadingConvsRef.current) {
                pendingReloadRef.current = true
              } else {
                void loadConversations()
              }
              return prev
            }
            return prev.map((c) =>
              c.id === updated.id
                ? {
                    ...c,
                    last_message_preview:
                      updated.last_message_preview !== undefined
                        ? updated.last_message_preview
                        : c.last_message_preview,
                    last_message_at:
                      updated.last_message_at !== undefined
                        ? updated.last_message_at
                        : c.last_message_at,
                    unread_by_owner:
                      updated.unread_by_owner !== undefined
                        ? updated.unread_by_owner
                        : c.unread_by_owner,
                    archived_at:
                      updated.archived_at !== undefined
                        ? updated.archived_at
                        : c.archived_at,
                    status:
                      updated.status !== undefined ? updated.status : c.status,
                  }
                : c
            )
          })
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_conversations',
        },
        (payload: { new: unknown }) => {
          const inserted = payload.new as Partial<OwnerChatConversationSummary> & {
            id?: string
            owner_user_id?: string | null
            visitor_user_id?: string | null
          }
          if (
            inserted?.owner_user_id !== userId &&
            inserted?.visitor_user_id !== userId
          ) {
            return
          }
          if (isLoadingConvsRef.current) {
            pendingReloadRef.current = true
          } else {
            void loadConversations()
          }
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

  const activeConversations = useMemo(
    () => conversations.filter((c) => !c.archived_at),
    [conversations]
  )

  const archivedConversations = useMemo(
    () => conversations.filter((c) => Boolean(c.archived_at)),
    [conversations]
  )

  const pendingConversationsCount = useMemo(
    () =>
      activeConversations.filter((c) => {
        const isOwner = c.owner_user_id === userId
        return (
          isOwner &&
          c.status !== 'blocked' &&
          Math.max(0, Number(c.unread_by_owner ?? 0)) > 0
        )
      }).length,
    [activeConversations, userId]
  )

  useEffect(() => {
    if (!contextMenu) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    const handleClickOutside = () => setContextMenu(null)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('click', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('click', handleClickOutside)
    }
  }, [contextMenu])

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const baseList =
      listFilter === 'archived' ? archivedConversations : activeConversations

    const searched = baseList.filter((c) => {
      if (!q) return true
      const name = (c.visitor_name || '').toLowerCase()
      const preview = (c.last_message_preview || '').toLowerCase()
      const visitorLang = (c.visitor_language || '').toLowerCase()
      return name.includes(q) || preview.includes(q) || visitorLang.includes(q)
    })

    if (listFilter === 'archived') {
      return [...searched].sort((a, b) => {
        const aTime = a.archived_at ? new Date(a.archived_at).getTime() : 0
        const bTime = b.archived_at ? new Date(b.archived_at).getTime() : 0
        return bTime - aTime
      })
    }

    return [...searched].sort((a, b) => {
      const aIsOwner = a.owner_user_id === userId
      const bIsOwner = b.owner_user_id === userId
      const aUnread =
        aIsOwner && a.status !== 'blocked'
          ? Math.max(0, Number(a.unread_by_owner ?? 0))
          : 0
      const bUnread =
        bIsOwner && b.status !== 'blocked'
          ? Math.max(0, Number(b.unread_by_owner ?? 0))
          : 0
      const aPending = aUnread > 0 ? 1 : 0
      const bPending = bUnread > 0 ? 1 : 0
      if (aPending !== bPending) return bPending - aPending

      const aLast = a.last_message_at ? new Date(a.last_message_at).getTime() : 0
      const bLast = b.last_message_at ? new Date(b.last_message_at).getTime() : 0
      return bLast - aLast
    })
  }, [activeConversations, archivedConversations, listFilter, searchQuery, userId])

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  )

  const handleSelectConversation = (convId: string) => {
    const targetConv = conversationsRef.current.find((c) => c.id === convId)
    const isCurrentOwner = targetConv?.owner_user_id === userId
    const hadUnread =
      Boolean(isCurrentOwner) && Math.max(0, Number(targetConv?.unread_by_owner ?? 0)) > 0

    setSelectedConvId(convId)
    setMobileShowThread(true)
    setFeedback(null)
    setInviteFeedback(null)

    if (hadUnread) {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread_by_owner: 0 } : c))
      )
      void supabase
        .from('chat_conversations')
        .update({ unread_by_owner: 0 })
        .eq('id', convId)
        .eq('owner_user_id', userId)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('youbit:activity-sync'))
      }
    }
  }

  const inviteButtonState: InviteButtonState = useMemo(() => {
    const targetId = selectedConversation?.visitor_user_id
    if (
      !selectedConversation ||
      !targetId ||
      targetId === userId ||
      selectedConversation.visitor_relation === 'in_agenda'
    ) {
      return 'hidden'
    }
    if (sendingInviteForUserId === targetId) return 'sending'
    if (pendingSentUserIds.has(targetId)) return 'pending_sent'
    if (pendingReceivedUserIds.has(targetId)) return 'pending_received'
    return 'can_invite'
  }, [
    selectedConversation,
    userId,
    sendingInviteForUserId,
    pendingSentUserIds,
    pendingReceivedUserIds,
  ])

  const handleInviteToConnect = async () => {
    const targetId = selectedConversation?.visitor_user_id
    if (
      !userId ||
      !targetId ||
      targetId === userId ||
      inviteButtonState !== 'can_invite'
    ) {
      return
    }

    setSendingInviteForUserId(targetId)
    setInviteFeedback(null)

    const { error } = await supabase.from('connection_requests').insert({
      requester_id: userId,
      recipient_id: targetId,
      source: 'chat',
      status: 'pending',
    })

    setSendingInviteForUserId(null)

    if (error) {
      if (error.code === '23505') {
        setPendingSentUserIds((prev) => new Set(prev).add(targetId))
        setInviteFeedback(
          lang === 'es'
            ? 'Ya tienes una invitación pendiente con este usuario.'
            : 'You already have a pending invitation with this user.'
        )
      } else {
        setInviteFeedback(
          lang === 'es'
            ? 'No se pudo enviar la invitación.'
            : 'Could not send invitation.'
        )
      }
      return
    }

    setPendingSentUserIds((prev) => new Set(prev).add(targetId))
    setInviteFeedback(
      lang === 'es' ? 'Invitación enviada.' : 'Invitation sent.'
    )

    const notifyChannel = supabase.channel(`owner-activity-feed-${targetId}`)
    notifyChannel.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        void notifyChannel.send({
          type: 'broadcast',
          event: 'new_owner_activity',
          payload: { source: 'connection_request', requesterId: userId },
        })
        setTimeout(() => {
          void supabase.removeChannel(notifyChannel)
        }, 400)
      }
    })

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('youbit:activity-sync'))
    }
  }

  const emitOwnerTyping = (isTyping: boolean) => {
    if (!selectedConvId || selectedConvId.startsWith('draft:')) return
    const activeConv = conversationsRef.current.find(
      (c) => c.id === selectedConvId
    )
    const localSenderType: 'owner' | 'visitor' =
      activeConv && activeConv.owner_user_id !== userId ? 'visitor' : 'owner'

    const payload = {
      conversationId: selectedConvId,
      senderType: localSenderType,
      isTyping,
      sentAt: Date.now(),
    }

    const activeChannel = ownerTypingChannelRef.current as
      | (ReturnType<typeof supabase.channel> & { isSubscribed?: boolean })
      | null

    if (activeChannel?.isSubscribed) {
      void activeChannel.send({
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
        conversationId: selectedConvId,
        senderType: localSenderType,
        isTyping,
      }),
    }).catch(() => {})
  }

  const handleQuickIntentClick = (intent: ComposerIntent) => {
    const nextIntent = selectedIntent === intent ? null : intent
    setSelectedIntent(nextIntent)
    setPolishPreview(null)

    const snippets: Record<ComposerIntent, { es: string; en: string }> = {
      accept: { es: 'Gracias, me parece bien y acepto.', en: 'Thanks, that works for me and I accept.' },
      decline: { es: 'Gracias por escribir, esta vez no podré.', en: 'Thanks for reaching out, I will not be able to make it.' },
      request_info: { es: '¿Podrías compartirme un poco más de información?', en: 'Could you share a bit more information?' },
      propose_time: { es: '¿Te encaja si lo vemos esta semana?', en: 'Would it work to discuss this later this week?' },
    }

    if (nextIntent && !replyText.trim()) {
      setReplyText(snippets[nextIntent][lang])
    }
  }

  const handlePolishPreview = async () => {
    const draft = replyText.trim()
    if (!draft || !selectedConversation || selectedConversation.id.startsWith('draft:') || polishing) {
      return
    }

    setPolishing(true)
    setFeedback(null)

    try {
      const recentContext = messages.slice(-2).map((m) => ({
        sender_type: m.sender_type === 'owner' ? 'owner' : 'visitor',
        text: m.original_text,
      }))

      const res = await fetch('/api/chat/polish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedConversation.id,
          text: draft,
          tone,
          length,
          quickIntent: selectedIntent,
          sourceLang: selectedConversation.owner_language || lang,
          targetLang: selectedConversation.visitor_language || selectedConversation.owner_language || lang,
          recentContext,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setFeedback(data?.error || chatT.chatPolishError)
        return
      }

      setPolishPreview({
        draftText: typeof data?.draftText === 'string' ? data.draftText : draft,
        previewText: typeof data?.previewText === 'string' ? data.previewText : draft,
        targetLang: typeof data?.targetLang === 'string' ? data.targetLang : 'en',
        appliedTone: tone,
        appliedLength: length,
      })
    } catch {
      setFeedback(chatT.chatPolishError)
    } finally {
      setPolishing(false)
    }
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
    if (!cleanText || !userId || !selectedConvId || !selectedConversation || sendingReply) {
      return
    }
    if (selectedConversation.status === 'blocked') return

    const isSendingAsOwner = selectedConversation.owner_user_id === userId
    
    setSendingReply(true)
    setFeedback(null)

    lastOwnerTypingSentRef.current = 0
    emitOwnerTyping(false)

    const isDraftConv = selectedConvId.startsWith('draft:')

    try {
      const payload = isSendingAsOwner
        ? {
            ownerUserId: userId,
            ...(isDraftConv ? {} : { conversationId: selectedConvId }),
            senderType: 'owner' as const,
            text: cleanText,
          }
        : {
            ownerUserId: selectedConversation.owner_user_id,
            visitorUserId: userId,
            ...(isDraftConv ? {} : { conversationId: selectedConvId }),
            senderType: 'visitor' as const,
            text: cleanText,
          }

      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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

      const resolvedConvId: string =
        typeof data?.conversationId === 'string' && data.conversationId
          ? data.conversationId
          : selectedConvId

      let createdMsg: OwnerChatMessage | null = null
      if (data?.message) {
        createdMsg = {
          ...(data.message as OwnerChatMessage),
          conversation_id: resolvedConvId,
        }
        setMessages((prev) =>
          prev.some((m) => m.id === createdMsg!.id) ? prev : [...prev, createdMsg!]
        )
      }

      if (resolvedConvId !== selectedConvId) {
        setSelectedConvId(resolvedConvId)
      }

      setReplyText('')
      setPolishPreview(null)
      setSelectedIntent(null)
      const nextPreview = createdMsg
        ? (createdMsg.translated_text || createdMsg.original_text || cleanText).slice(0, 140)
        : cleanText.slice(0, 140)
      const nextTimestamp = createdMsg?.created_at || new Date().toISOString()

      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConvId || c.id === resolvedConvId
            ? {
                ...c,
                id: resolvedConvId,
                last_message_preview: nextPreview,
                last_message_at: nextTimestamp,
                unread_by_owner: isSendingAsOwner ? 0 : c.unread_by_owner,
              }
            : c
        )
      )
      if (resolvedConvId !== selectedConvId) {
        void loadConversations()
      }
      if (!isSendingAsOwner && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('youbit:activity-sync'))
      }
      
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

  const handleToggleArchive = async (conv: OwnerChatConversationSummary) => {
    if (!userId) return
    const currentlyArchived = Boolean(conv.archived_at)
    const nextArchivedAt = currentlyArchived ? null : new Date().toISOString()

    setContextMenu(null)
    setInviteFeedback(null)
    setConversations((prev) =>
      prev.map((item) =>
        item.id === conv.id ? { ...item, archived_at: nextArchivedAt } : item
      )
    )

    const { error } = await supabase
    .from('chat_conversations')
    .update({ archived_at: nextArchivedAt })
    .eq('id', conv.id)
    .eq('owner_user_id', userId)

  if (error) {
    setInviteFeedback(
      chatT.chatArchiveErrorFeedback ||
        (lang === 'es'
          ? 'No se pudo actualizar el estado de archivado.'
          : 'Could not update archive status.')
    )
    await loadConversations()
    return
  }

  setInviteFeedback(
    currentlyArchived
      ? chatT.chatUnarchiveSuccessFeedback ||
          (lang === 'es' ? 'Chat desarchivado.' : 'Chat unarchived.')
      : chatT.chatArchiveSuccessFeedback ||
          (lang === 'es' ? 'Chat archivado.' : 'Chat archived.')
  )
  await loadConversations()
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
    listFilter === 'archived'
      ? chatT.chatArchivedTabLabel ||
        (lang === 'es' ? 'Archivados' : 'Archived')
      : mode === 'pending' && pendingConversationsCount > 0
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
            onClick={handleCloseModal}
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
                  {lang === 'es' ? 'Todas' : 'All'} ({activeConversations.length})
                </button>
                <button
                  type="button"
                  onClick={() => setListFilter('archived')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    listFilter === 'archived'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-950/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  {chatT.chatArchivedTabLabel ||
                    (lang === 'es' ? 'Archivados' : 'Archived')}{' '}
                  ({archivedConversations.length})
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
                  {listFilter === 'archived'
                    ? chatT.chatNoArchivedConversations ||
                      (lang === 'es'
                        ? 'No hay conversaciones archivadas.'
                        : 'No archived conversations.')
                    : lang === 'es'
                      ? 'No hay conversaciones todavía.'
                      : 'No conversations yet.'}
                </p>
              ) : (
                filteredConversations.map((conv) => {
                  const isSelected = conv.id === selectedConvId
                  const isOwner = conv.owner_user_id === userId
                  const unread =
                    isOwner && conv.status !== 'blocked'
                      ? Math.max(0, Number(conv.unread_by_owner ?? 0))
                      : 0
                  const isBlocked = conv.status === 'blocked'
                  const displayName =
                    conv.counterpart_name ||
                    conv.visitor_name ||
                    (isOwner
                      ? lang === 'es'
                        ? 'Visitante'
                        : 'Visitor'
                      : chatT.chatCounterpartOwnerFallback)
                  const counterpartLangBadge = isOwner
                    ? conv.visitor_language
                    : conv.owner_language

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectConversation(conv.id)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        const menuWidth = 176
                        const menuHeight = 44
                        const safeX = Math.min(
                          e.clientX,
                          window.innerWidth - menuWidth - 12
                        )
                        const safeY = Math.min(
                          e.clientY,
                          window.innerHeight - menuHeight - 12
                        )
                        setContextMenu({
                          convId: conv.id,
                          x: Math.max(12, safeX),
                          y: Math.max(12, safeY),
                        })
                      }}
                      className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-slate-800/90'
                          : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <ParticipantAvatarWithBadge
                        name={displayName}
                        avatarUrl={conv.visitor_avatar_url}
                        relation={conv.visitor_relation}
                        lang={lang}
                        chatT={chatT}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-white truncate">
                            {displayName}
                          </span>
                          {counterpartLangBadge && (
                            <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                              {counterpartLangBadge}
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
              {(() => {
                  const selectedIsOwner =
                    selectedConversation.owner_user_id === userId
                  const selectedDisplayName =
                    selectedConversation.counterpart_name ||
                    selectedConversation.visitor_name ||
                    (selectedIsOwner
                      ? lang === 'es'
                        ? 'Visitante'
                        : 'Visitor'
                      : chatT.chatCounterpartOwnerFallback)
                  const pairLanguagesLabel = selectedIsOwner
                    ? `${selectedConversation.owner_language || 'es'} ↔ ${selectedConversation.visitor_language || 'en'}`
                    : `${selectedConversation.visitor_language || 'es'} ↔ ${selectedConversation.owner_language || 'nl'}`

                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900/70 shrink-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => setMobileShowThread(false)}
                          className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer shrink-0"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{chatT.chatBackToListButton}</span>
                        </button>

                        <ParticipantAvatarWithBadge
                          name={selectedDisplayName}
                          avatarUrl={selectedConversation.visitor_avatar_url}
                          relation={selectedConversation.visitor_relation}
                          lang={lang}
                          chatT={chatT}
                          size="md"
                        />

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs sm:text-sm font-semibold text-white truncate">
                              {selectedDisplayName}
                            </p>
                            {(() => {
                              const meta = getRelationMeta(
                                selectedConversation.visitor_relation,
                                lang,
                                chatT
                              )
                              return (
                                <span
                                  className={`text-[10px] font-medium px-2 py-0.5 rounded-md border shrink-0 ${meta.pillClass}`}
                                >
                                  {meta.label}
                                </span>
                              )
                            })()}
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md border bg-slate-800/90 text-slate-300 border-slate-700 shrink-0">
                              {selectedIsOwner
                                ? chatT.chatRoleOwnerBadge
                                : chatT.chatRoleVisitorBadge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 uppercase">
                            {pairLanguagesLabel}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {inviteButtonState === 'can_invite' && (
                          <button
                            type="button"
                            onClick={() => void handleInviteToConnect()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600/20 text-blue-300 border border-blue-500/40 hover:bg-blue-600/30 transition-colors cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'es'
                                ? 'Invitar a Conectar'
                                : 'Invite to Connect'}
                            </span>
                          </button>
                        )}

                        {inviteButtonState === 'sending' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'es' ? 'Enviando...' : 'Sending...'}
                            </span>
                          </span>
                        )}

                        {inviteButtonState === 'pending_sent' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'es'
                                ? 'Invitación pendiente'
                                : 'Invitation pending'}
                            </span>
                          </span>
                        )}

                        {inviteButtonState === 'pending_received' && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'es' ? 'Te invitó a conectar' : 'Invited you'}
                            </span>
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleToggleBlock()}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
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
                    </div>
                  )
                })()}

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
                    (() => {
                      const threadIsOwner =
                        selectedConversation.owner_user_id === userId
                      const threadCounterpartName =
                        selectedConversation.counterpart_name ||
                        selectedConversation.visitor_name ||
                        (threadIsOwner
                          ? lang === 'es'
                            ? 'Visitante'
                            : 'Visitor'
                          : chatT.chatCounterpartOwnerFallback)

                      return messages.map((msg) => {
                        const isMine =
                          (threadIsOwner && msg.sender_type === 'owner') ||
                          (!threadIsOwner && msg.sender_type === 'visitor')
                        const showTranslatedPrimary =
                          !isMine &&
                          Boolean(msg.was_translated && msg.translated_text)
                        const primaryText = showTranslatedPrimary
                          ? msg.translated_text!
                          : msg.original_text
                        const primaryLangCode = showTranslatedPrimary
                          ? msg.translated_lang
                          : msg.original_lang

                        return (
                          <div
                            key={msg.id}
                            className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-1.5 ${
                              isMine
                                ? 'ml-auto bg-blue-600/25 border border-blue-500/35 text-slate-100'
                                : 'mr-auto bg-slate-800/95 border border-slate-700/70 text-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
                              <span>
                                {isMine
                                  ? lang === 'es'
                                    ? 'Tú'
                                    : 'You'
                                  : threadCounterpartName}
                              </span>
                            <span className="uppercase">
                              {isMine
                                ? `${msg.original_lang || ''} → ${msg.translated_lang || ''}`
                                : msg.translated_lang || msg.original_lang || ''}
                            </span>
                          </div>

                          <p
                            dir={
                              isRtlLanguageCode(primaryLangCode) ? 'rtl' : 'ltr'
                            }
                            className="whitespace-pre-wrap break-words leading-relaxed"
                          >
                            {primaryText}
                          </p>

                          {!isMine &&
                            msg.was_translated &&
                            msg.translated_text && (
                              <p className="text-[11px] text-slate-400 border-t border-slate-700/60 pt-1">
                                {lang === 'es' ? 'Original' : 'Original'}:{' '}
                                {msg.original_text}
                              </p>
                            )}

                          {isMine &&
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
                    })()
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
                  <div className="flex items-center gap-3">
                    {inviteFeedback && (
                      <p className="text-[11px] text-blue-300">{inviteFeedback}</p>
                    )}
                    {feedback && <p className="text-xs text-rose-400">{feedback}</p>}
                  </div>
                </div>

                {/* Asistente de redacción (solo consola del dueño en conversaciones persistidas) */}
                {selectedConversation.owner_user_id === userId &&
                  !selectedConversation.id.startsWith('draft:') && (
                    <div className="border-t border-slate-800 bg-slate-900/70 px-3 py-2 space-y-2 shrink-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAssistant((prev) => !prev)}
                          aria-expanded={showAssistant}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-blue-300 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{chatT.chatComposerToggleButton}</span>
                        </button>

                        <button
                          type="button"
                          disabled={
                            polishing ||
                            !replyText.trim() ||
                            selectedConversation.status === 'blocked'
                          }
                          onClick={() => void handlePolishPreview()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <span>
                            {polishing ? chatT.chatPolishingButton : chatT.chatPolishButton}
                          </span>
                        </button>
                      </div>

                      {showAssistant && (
                        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-400 mr-1">
                              {chatT.chatComposerToneLabel}:
                            </span>
                            {(
                              [
                                ['professional', chatT.chatToneProfessional],
                                ['friendly', chatT.chatToneFriendly],
                                ['formal', chatT.chatToneFormal],
                                ['direct', chatT.chatToneDirect],
                                ['empathetic', chatT.chatToneEmpathetic],
                              ] as const
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() => {
                                  setTone(value)
                                  setPolishPreview(null)
                                }}
                                className={`px-2.5 py-1 min-h-[32px] rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                                  tone === value
                                    ? 'bg-blue-600 text-white border-blue-500'
                                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-[11px] text-slate-400">
                              <span>{chatT.chatComposerLengthLabel}:</span>
                              <select
                                value={length}
                                onChange={(e) => {
                                  setLength(e.target.value as ComposerLength)
                                  setPolishPreview(null)
                                }}
                                className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
                              >
                                <option value="short">{chatT.chatLengthShort}</option>
                                <option value="normal">{chatT.chatLengthNormal}</option>
                                <option value="detailed">{chatT.chatLengthDetailed}</option>
                              </select>
                            </label>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-slate-400">
                                {chatT.chatQuickIntentsLabel}:
                              </span>
                              {(
                                [
                                  ['accept', chatT.chatIntentAccept],
                                  ['decline', chatT.chatIntentDecline],
                                  ['request_info', chatT.chatIntentRequestInfo],
                                  ['propose_time', chatT.chatIntentProposeTime],
                                ] as const
                              ).map(([intentKey, label]) => (
                                <button
                                  key={intentKey}
                                  type="button"
                                  onClick={() => handleQuickIntentClick(intentKey)}
                                  className={`px-2 py-1 rounded-lg text-[11px] border transition-colors cursor-pointer ${
                                    selectedIntent === intentKey
                                      ? 'bg-blue-600/25 text-blue-200 border-blue-500/50'
                                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                                  }`}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {polishPreview && (
                        <div className="rounded-xl bg-blue-950/30 border border-blue-500/35 p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-blue-300 font-medium">
                            <span>{chatT.chatPreviewTitle}</span>
                            <span className="uppercase">
                              {polishPreview.appliedTone} · {polishPreview.appliedLength}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[11px] text-slate-400">
                              {chatT.chatPreviewDraftLabel}:
                            </p>
                            <p className="text-slate-100 whitespace-pre-wrap break-words">
                              {polishPreview.draftText}
                            </p>
                          </div>
                          <div className="space-y-1 border-t border-blue-500/20 pt-1.5">
                            <p className="text-[11px] text-slate-400">
                              {chatT.chatPreviewTargetLabel} ({polishPreview.targetLang.toUpperCase()}):
                            </p>
                            <p className="text-blue-200 whitespace-pre-wrap break-words">
                              {polishPreview.previewText}
                            </p>
                          </div>
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setPolishPreview(null)}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                            >
                              {chatT.chatDiscardPreviewButton}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyText(polishPreview.draftText)
                                setPolishPreview(null)
                              }}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                            >
                              {chatT.chatApplyDraftButton}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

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
                        if (polishPreview) setPolishPreview(null)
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
      {contextMenu && (() => {
          const targetConv = conversations.find((c) => c.id === contextMenu.convId)
          if (!targetConv) return null
          const isArchived = Boolean(targetConv.archived_at)
          return (
            <div
              role="menu"
              style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[120] w-44 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl py-1"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleToggleArchive(targetConv)}
                className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {isArchived
                  ? chatT.chatUnarchiveChatAction ||
                    (lang === 'es' ? 'Desarchivar chat' : 'Unarchive chat')
                  : chatT.chatArchiveChatAction ||
                    (lang === 'es' ? 'Archivar chat' : 'Archive chat')}
              </button>
            </div>
          )
        })()}
    </div>,
    document.body
  )
}