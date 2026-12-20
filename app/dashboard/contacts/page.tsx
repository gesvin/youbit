// app/dashboard/contacts/page.tsx
'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  BookUser,
  Search,
  Save,
  ExternalLink,
  GitBranch,
  MessageSquare,
  Clock,
  Bell,
  Tag,
  StickyNote,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { translations, getInitialLanguage } from '@/lib/i18n'
import OwnerChatConsoleModal from '@/plugins/multilingual-chat/OwnerChatConsoleModal'

interface ContactProfile {
  id: string
  username: string | null
  full_name: string | null
  avatar_url: string | null
  bio: string | null
}

interface AgendaContactItem {
  connectionId: string
  contactId: string
  source: string | null
  privateNotes: string
  tagsText: string
  createdAt: string
  profile: ContactProfile
}

interface PendingRequestItem {
  id: string
  requesterId: string
  recipientId: string
  source: string | null
  status: 'pending' | 'accepted' | 'rejected'
  createdAt: string
  otherProfile: ContactProfile | null
}

type ActiveTab = 'contacts' | 'pending'

export default function ContactsPage() {
  const supabase = useMemo(() => createClient(), [])
  const [lang, setLang] = useState<'es' | 'en'>('es')
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<ActiveTab>('contacts')
  const [searchQuery, setSearchQuery] = useState('')

  const [contacts, setContacts] = useState<AgendaContactItem[]>([])
  const [incomingPending, setIncomingPending] = useState<PendingRequestItem[]>([])
  const [outgoingPending, setOutgoingPending] = useState<PendingRequestItem[]>([])

  const [savingId, setSavingId] = useState<string | null>(null)
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [activeChatConvId, setActiveChatConvId] = useState<string | null>(null)
  const [activeChatContact, setActiveChatContact] = useState<{
    id: string
    name: string
  } | null>(null)
  const [isChatConsoleOpen, setIsChatConsoleOpen] = useState(false)
  const [openingChatContactId, setOpeningChatContactId] = useState<string | null>(null)
  const [chatAvailabilityByContactId, setChatAvailabilityByContactId] = useState<
    Record<string, 'unknown' | 'enabled' | 'disabled'>
  >({})

  useEffect(() => {
    const readDashboardLang = (): 'es' | 'en' => {
      if (typeof document !== 'undefined') {
        const rows = document.cookie.split('; ')
        for (const prefix of ['youbit_dash_lang=', 'youbit_lang=']) {
          const match = rows.find((row) => row.startsWith(prefix))
          const cookieLang = match?.split('=')[1]
          if (cookieLang === 'es' || cookieLang === 'en') return cookieLang
        }
      }
      if (typeof window !== 'undefined') {
        try {
          const saved = window.localStorage.getItem('youbit_dash_lang')
          if (saved === 'es' || saved === 'en') return saved
        } catch {
          // Ignora errores de almacenamiento
        }
      }
      return getInitialLanguage()
    }

    setLang(readDashboardLang())

    const syncLang = (event?: Event) => {
      const detail =
        event && 'detail' in event
          ? (event as CustomEvent<'es' | 'en'>).detail
          : undefined
      if (detail === 'es' || detail === 'en') {
        setLang(detail)
        return
      }
      setLang(readDashboardLang())
    }

    window.addEventListener('youbit:dash-lang-change', syncLang)
    window.addEventListener('youbit:lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:dash-lang-change', syncLang)
      window.removeEventListener('youbit:lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => {
      setFeedback(null)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const t = translations[lang]

  const loadAgendaData = useCallback(
    async (uid: string, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
      }

      const [connRes, incomingRes, outgoingRes] = await Promise.all([
        supabase
          .from('connections')
          .select(
            'id, user_id, contact_id, source, private_notes, tags, created_at, profiles:contact_id(id, username, full_name, avatar_url, bio)'
          )
          .eq('user_id', uid)
          .order('created_at', { ascending: false }),
        supabase
          .from('connection_requests')
          .select(
            'id, requester_id, recipient_id, source, status, created_at, requester:requester_id(id, username, full_name, avatar_url, bio)'
          )
          .eq('recipient_id', uid)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
        supabase
          .from('connection_requests')
          .select(
            'id, requester_id, recipient_id, source, status, created_at, recipient:recipient_id(id, username, full_name, avatar_url, bio)'
          )
          .eq('requester_id', uid)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
      ])

      if (!connRes.error && connRes.data) {
        const mappedContacts: AgendaContactItem[] = (connRes.data as any[])
          .map((row) => {
            const prof = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
            if (!prof?.id) return null
            return {
              connectionId: row.id,
              contactId: row.contact_id,
              source: row.source ?? null,
              privateNotes: row.private_notes ?? '',
              tagsText: Array.isArray(row.tags) ? row.tags.join(', ') : '',
              createdAt: row.created_at,
              profile: prof as ContactProfile,
            }
          })
          .filter((item): item is AgendaContactItem => item !== null)
        setContacts(mappedContacts)
      }

      if (!incomingRes.error && incomingRes.data) {
        const mappedIncoming: PendingRequestItem[] = (incomingRes.data as any[]).map((row) => ({
          id: row.id,
          requesterId: row.requester_id,
          recipientId: row.recipient_id,
          source: row.source ?? null,
          status: row.status,
          createdAt: row.created_at,
          otherProfile: Array.isArray(row.requester)
            ? row.requester[0] ?? null
            : row.requester ?? null,
        }))
        setIncomingPending(mappedIncoming)
      }

      if (!outgoingRes.error && outgoingRes.data) {
        const mappedOutgoing: PendingRequestItem[] = (outgoingRes.data as any[]).map((row) => ({
          id: row.id,
          requesterId: row.requester_id,
          recipientId: row.recipient_id,
          source: row.source ?? null,
          status: row.status,
          createdAt: row.created_at,
          otherProfile: Array.isArray(row.recipient)
            ? row.recipient[0] ?? null
            : row.recipient ?? null,
        }))
        setOutgoingPending(mappedOutgoing)
      }

      if (!options?.silent) {
        setLoading(false)
      }
    },
    [supabase]
  )

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(({ data }: { data: { user: { id: string } | null } }) => {
      if (!active) return
      const uid = data.user?.id ?? null
      setUserId(uid)
      if (uid) {
        void loadAgendaData(uid)
      } else {
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [supabase, loadAgendaData])

  const handleFieldChange = (
    connectionId: string,
    field: 'privateNotes' | 'tagsText',
    value: string
  ) => {
    setContacts((prev) =>
      prev.map((item) =>
        item.connectionId === connectionId ? { ...item, [field]: value } : item
      )
    )
  }

  const handleSaveMetadata = async (item: AgendaContactItem) => {
    if (!userId || savingId) return
    setSavingId(item.connectionId)
    setFeedback(null)

    const parsedTags = Array.from(
      new Set(
        item.tagsText
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
      )
    )

    const { error } = await supabase
      .from('connections')
      .update({
        private_notes: item.privateNotes.trim() || null,
        tags: parsedTags.length > 0 ? parsedTags : null,
      })
      .eq('id', item.connectionId)
      .eq('user_id', userId)

    setSavingId(null)
    if (error) {
      setFeedback({ type: 'error', text: t.contactsMetaErrorMessage })
      return
    }

    setContacts((prev) =>
      prev.map((c) =>
        c.connectionId === item.connectionId
          ? { ...c, tagsText: parsedTags.join(', ') }
          : c
      )
    )
    setFeedback({ type: 'success', text: t.contactsMetaSavedMessage })
  }

  const handleAcceptRequest = async (requestId: string) => {
    if (!userId || processingRequestId) return
    setProcessingRequestId(requestId)
    setIncomingPending((prev) => prev.filter((r) => r.id !== requestId))

    const { error } = await supabase.rpc('accept_connection_request', {
      p_request_id: requestId,
    })

    setProcessingRequestId(null)
    if (error) {
      setFeedback({ type: 'error', text: t.contactsMetaErrorMessage })
    }
    void loadAgendaData(userId, { silent: true })
  }

  const checkContactChatPlugin = useCallback(
    async (targetContactId: string): Promise<boolean> => {
      if (!targetContactId) return false

      const { data, error } = await supabase
        .from('user_plugins')
        .select('status, config')
        .eq('user_id', targetContactId)
        .eq('plugin_id', 'multilingual_chat')
        .maybeSingle()

      if (error || !data) {
        setChatAvailabilityByContactId((prev) => ({
          ...prev,
          [targetContactId]: 'disabled',
        }))
        return false
      }

      const cfg =
        data.config && typeof data.config === 'object'
          ? (data.config as Record<string, unknown>)
          : {}
      const isActive = data.status === 'active' && cfg.visibility !== 'paused'

      setChatAvailabilityByContactId((prev) => ({
        ...prev,
        [targetContactId]: isActive ? 'enabled' : 'disabled',
      }))

      return isActive
    },
    [supabase]
  )

  const handleOpenContactChat = async (item: AgendaContactItem) => {
    if (!userId || openingChatContactId) return
    setOpeningChatContactId(item.contactId)
    setFeedback(null)

    try {
      const isPluginEnabled = await checkContactChatPlugin(item.contactId)
      if (!isPluginEnabled) {
        setFeedback({ type: 'error', text: t.contactsChatDisabledFeedback })
        return
      }

      const { data: existingConvs, error: convErr } = await supabase
        .from('chat_conversations')
        .select('id, status, last_message_at')
        .or(
          `and(owner_user_id.eq.${userId},visitor_user_id.eq.${item.contactId}),and(owner_user_id.eq.${item.contactId},visitor_user_id.eq.${userId})`
        )
        .neq('status', 'blocked')
        .order('last_message_at', { ascending: false })
        .limit(1)

      if (convErr) {
        setFeedback({ type: 'error', text: t.contactsChatErrorFeedback })
        return
      }

      const existingConvId =
        Array.isArray(existingConvs) && existingConvs[0]?.id
          ? String(existingConvs[0].id)
          : null
      const contactLabel =
        item.profile.full_name ||
        (item.profile.username ? `@${item.profile.username}` : 'Contacto')

      setActiveChatConvId(existingConvId)
      setActiveChatContact({ id: item.contactId, name: contactLabel })
      setIsChatConsoleOpen(true)
    } finally {
      setOpeningChatContactId(null)
    }
  }

  const handleRejectRequest = async (requestId: string) => {
    if (!userId || processingRequestId) return
    setProcessingRequestId(requestId)
    setIncomingPending((prev) => prev.filter((r) => r.id !== requestId))

    const { error } = await supabase
      .from('connection_requests')
      .update({
        status: 'rejected',
        responded_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('recipient_id', userId)

    setProcessingRequestId(null)
    if (error) {
      setFeedback({ type: 'error', text: t.contactsMetaErrorMessage })
      void loadAgendaData(userId, { silent: true })
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredContacts = useMemo(() => {
    if (!normalizedQuery) return contacts
    return contacts.filter((item) => {
      const nameMatch = item.profile.full_name?.toLowerCase().includes(normalizedQuery)
      const userMatch = item.profile.username?.toLowerCase().includes(normalizedQuery)
      const tagMatch = item.tagsText.toLowerCase().includes(normalizedQuery)
      const sourceMatch = item.source?.toLowerCase().includes(normalizedQuery)
      return Boolean(nameMatch || userMatch || tagMatch || sourceMatch)
    })
  }, [contacts, normalizedQuery])

  const totalPendingCount = incomingPending.length + outgoingPending.length

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-4 md:p-6 bg-[#0F172A] text-white pb-24">
      <div className="w-full max-w-2xl space-y-5 pt-4">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <BookUser className="w-6 h-6 text-blue-400" />
              <span>{t.contactsPageTitle}</span>
            </h1>
            <p className="text-sm text-slate-400">{t.contactsPageSubtitle}</p>
          </div>

          <Link
            href="/dashboard/activity"
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1E293B] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
          >
            <Bell className="w-3.5 h-3.5 text-blue-400" />
            <span>{t.contactsGoToActivityButton}</span>
          </Link>
        </header>

        {/* Pestañas: Contactos vs Pendientes */}
        <div
          role="tablist"
          aria-label={t.contactsPageTitle}
          className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#1E293B] border border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'contacts'}
            onClick={() => {
              setActiveTab('contacts')
              setFeedback(null)
            }}
            className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'contacts'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {t.contactsTabList} ({contacts.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pending'}
            onClick={() => {
              setActiveTab('pending')
              setFeedback(null)
            }}
            className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'pending'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {t.contactsTabPending} ({totalPendingCount})
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {loading ? (
          <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-5 text-xs text-slate-400">
            {t.checkingSession}
          </div>
        ) : activeTab === 'contacts' ? (
          <section className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  if (feedback?.type === 'error') setFeedback(null)
                }}
                placeholder={t.contactsSearchPlaceholder}
                aria-label={t.contactsSearchPlaceholder}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#1E293B] border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>

            {filteredContacts.length === 0 ? (
              <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
                {contacts.length === 0 ? t.contactsEmptyList : t.contactsEmptySearch}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredContacts.map((item) => {
                  const displayName =
                    item.profile.full_name ||
                    (item.profile.username ? `@${item.profile.username}` : 'Contacto')
                  const isSaving = savingId === item.connectionId

                  return (
                    <article
                      key={item.connectionId}
                      className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-md"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-full overflow-hidden bg-slate-900 border border-slate-700 shrink-0">
                            {item.profile.avatar_url ? (
                              <Image
                                src={item.profile.avatar_url}
                                alt={displayName}
                                width={44}
                                height={44}
                                className="w-full h-full object-cover"
                                unoptimized
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400">
                                {displayName.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {displayName}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-400">
                              {item.profile.username && (
                                <span className="text-blue-400 truncate">
                                  @{item.profile.username}
                                </span>
                              )}
                              {item.source && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[11px] text-slate-300">
                                  {t.contactsSourceLabel}: {item.source}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                          {item.profile.username && (
                            <Link
                              href={`/u/${item.profile.username}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors"
                            >
                              <span>{t.contactsViewProfileButton}</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                          <button
                            type="button"
                            disabled={
                              openingChatContactId === item.contactId ||
                              chatAvailabilityByContactId[item.contactId] === 'disabled'
                            }
                            onClick={() => void handleOpenContactChat(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 text-blue-300 text-xs font-medium border border-blue-500/30 transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>
                              {openingChatContactId === item.contactId
                                ? t.contactsChatOpeningButton
                                : chatAvailabilityByContactId[item.contactId] === 'disabled'
                                  ? t.contactsChatInactiveButton
                                  : t.contactsChatButton}
                            </span>
                          </button>
                          <Link
                            href="/dashboard/bridges"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-300 text-xs font-medium transition-colors"
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>{t.contactsCreateBridgeButton}</span>
                          </Link>
                        </div>
                      </div>

                      {item.profile.bio && (
                        <p className="text-xs text-slate-300 line-clamp-2">
                          {item.profile.bio}
                        </p>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-slate-800/80">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                            <StickyNote className="w-3.5 h-3.5 text-blue-400" />
                            <span>{t.contactsPrivateNotesLabel}</span>
                          </label>
                          <textarea
                            rows={2}
                            value={item.privateNotes}
                            onChange={(e) =>
                              handleFieldChange(
                                item.connectionId,
                                'privateNotes',
                                e.target.value
                              )
                            }
                            placeholder={t.contactsPrivateNotesPlaceholder}
                            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition-colors"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 text-blue-400" />
                            <span>{t.contactsTagsLabel}</span>
                          </label>
                          <input
                            type="text"
                            value={item.tagsText}
                            onChange={(e) =>
                              handleFieldChange(
                                item.connectionId,
                                'tagsText',
                                e.target.value
                              )
                            }
                            placeholder={t.contactsTagsPlaceholder}
                            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500 transition-colors"
                          />
                        </div>

                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleSaveMetadata(item)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>
                              {isSaving
                                ? t.contactsSavingMetaButton
                                : t.contactsSaveMetaButton}
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-5">
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {t.contactsIncomingPendingTitle} ({incomingPending.length})
              </h2>

              {incomingPending.length === 0 ? (
                <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 text-xs text-slate-400">
                  {t.contactsEmptyPending}
                </div>
              ) : (
                incomingPending.map((req) => {
                  const name =
                    req.otherProfile?.full_name ||
                    (req.otherProfile?.username ? `@${req.otherProfile.username}` : 'Usuario')
                  const busy = processingRequestId === req.id

                  return (
                    <div
                      key={req.id}
                      className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-md"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{name}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {req.otherProfile?.username ? `@${req.otherProfile.username} · ` : ''}
                          {req.source === 'qr' ? 'QR' : 'Perfil'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRejectRequest(req.id)}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {lang === 'es' ? 'Rechazar' : 'Decline'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAcceptRequest(req.id)}
                          className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          {lang === 'es' ? 'Aceptar' : 'Accept'}
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {t.contactsOutgoingPendingTitle} ({outgoingPending.length})
              </h2>

              {outgoingPending.length === 0 ? (
                <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 text-xs text-slate-400">
                  {t.contactsEmptyPending}
                </div>
              ) : (
                outgoingPending.map((req) => {
                  const name =
                    req.otherProfile?.full_name ||
                    (req.otherProfile?.username ? `@${req.otherProfile.username}` : 'Usuario')

                  return (
                    <div
                      key={req.id}
                      className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-md"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{name}</p>
                        {req.otherProfile?.username && (
                          <p className="text-xs text-blue-400 truncate">
                            @{req.otherProfile.username}
                          </p>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 text-xs font-medium shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{t.contactsPendingSentBadge}</span>
                      </span>
                    </div>
                  )
                })
              )}
            </div>
          </section>
        )}
      </div>

      {userId && (
        <OwnerChatConsoleModal
          isOpen={isChatConsoleOpen}
          onClose={() => {
            setIsChatConsoleOpen(false)
            setActiveChatConvId(null)
            setActiveChatContact(null)
          }}
          userId={userId}
          lang={lang}
          initialConversationId={activeChatConvId}
          initialCounterpartUserId={activeChatContact?.id ?? null}
          initialCounterpartName={activeChatContact?.name ?? null}
          mode="all"
        />
      )}
    </main>
  )
}