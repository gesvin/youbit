'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Bell, MessageSquare, ArrowUpRight, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { translations, getInitialLanguage } from '@/lib/i18n'
import { getChatTranslations } from '@/plugins/multilingual-chat/i18n'
import OwnerChatConsoleModal, {
  type OwnerChatConversationSummary,
} from '@/plugins/multilingual-chat/OwnerChatConsoleModal'

interface IncomingConnectionRequest {
  id: string
  requester_id: string
  recipient_id: string
  source: string | null
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  requester: {
    id: string
    username: string | null
    full_name: string | null
    avatar_url: string | null
  } | null
}

interface BridgeUserProfile {
  id: string
  username: string | null
  full_name: string | null
  avatar_url: string | null
}

interface BridgeParticipantItem {
  user_id: string
  status: 'pending' | 'accepted' | 'rejected'
  alreadyInContacts: boolean
  profile: BridgeUserProfile | null
}

interface IncomingBridgeInvite {
  id: string
  bridge_id: string
  user_id: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at?: string
  bridge: {
    id: string
    connector_id: string
    context_note: string | null
    connector: BridgeUserProfile | null
  } | null
  participants: BridgeParticipantItem[]
  connectorAlreadyInContacts: boolean
}

function formatUserLabel(profile: BridgeUserProfile | null | undefined, fallback = 'Usuario'): string {
  if (!profile) return fallback
  if (profile.full_name?.trim()) return profile.full_name.trim()
  if (profile.username?.trim()) return `@${profile.username.trim()}`
  return fallback
}

export default function ActivityPage() {
  const supabase = useMemo(() => createClient(), [])
  const [lang, setLang] = useState<'es' | 'en'>('es')
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [pendingChats, setPendingChats] = useState<OwnerChatConversationSummary[]>([])
  const [activeConvId, setActiveConvId] = useState<string | null>(null)
  const [isConsoleOpen, setIsConsoleOpen] = useState(false)
  const [incomingInvites, setIncomingInvites] = useState<IncomingConnectionRequest[]>([])
  const [bridgeInvites, setBridgeInvites] = useState<IncomingBridgeInvite[]>([])
  const [processingInviteId, setProcessingInviteId] = useState<string | null>(null)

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

  const loadPendingActivity = useCallback(
    async (uid: string, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
      }

      const [chatsRes, invitesRes, myParticipantsRes, myConnectionsRes] = await Promise.all([
        supabase
          .from('chat_conversations')
          .select(
            'id, owner_user_id, visitor_name, visitor_language, owner_language, last_message_preview, last_message_at, unread_by_owner, status'
          )
          .eq('owner_user_id', uid)
          .gt('unread_by_owner', 0)
          .neq('status', 'blocked')
          .order('last_message_at', { ascending: false }),
        supabase
          .from('connection_requests')
          .select(
            'id, requester_id, recipient_id, source, status, created_at, requester:requester_id(id, username, full_name, avatar_url)'
          )
          .eq('recipient_id', uid)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
        supabase
          .from('bridge_participants')
          .select('id, bridge_id, user_id, status')
          .eq('user_id', uid)
          .eq('status', 'pending'),
        supabase
          .from('connections')
          .select('contact_id')
          .eq('user_id', uid),
      ])

      if (!chatsRes.error && chatsRes.data) {
        setPendingChats(chatsRes.data as OwnerChatConversationSummary[])
      }
      if (!invitesRes.error && invitesRes.data) {
        const normalized = (invitesRes.data as any[]).map((row) => ({
          ...row,
          requester: Array.isArray(row.requester) ? row.requester[0] ?? null : row.requester ?? null,
        })) as IncomingConnectionRequest[]
        setIncomingInvites(normalized)
      }

      if (!options?.silent) {
        setLoading(false)
      }

      const contactIdsSet = new Set<string>(
        (!myConnectionsRes.error && myConnectionsRes.data ? myConnectionsRes.data : [])
          .map((row: any) => row.contact_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
      )

      if (!myParticipantsRes.error && myParticipantsRes.data) {
        const rawInvites = myParticipantsRes.data as Array<{
          id: string
          bridge_id: string
          user_id: string
          status: 'pending' | 'accepted' | 'rejected'
        }>

        if (rawInvites.length === 0) {
          setBridgeInvites([])
        } else {
          const bridgeIds = Array.from(
            new Set(rawInvites.map((item) => item.bridge_id).filter(Boolean))
          )

          const [bridgesDataRes, allParticipantsRes] = await Promise.all([
            supabase
              .from('bridges')
              .select('id, connector_id, context_note')
              .in('id', bridgeIds),
            supabase
              .from('bridge_participants')
              .select('bridge_id, user_id, status')
              .in('bridge_id', bridgeIds),
          ])

          const bridgesMap = new Map<
            string,
            { id: string; connector_id: string; context_note: string | null }
          >()
          if (!bridgesDataRes.error && bridgesDataRes.data) {
            for (const b of bridgesDataRes.data as any[]) {
              if (b?.id && b?.connector_id) {
                bridgesMap.set(b.id, {
                  id: b.id,
                  connector_id: b.connector_id,
                  context_note: b.context_note ?? null,
                })
              }
            }
          }

          const participantsByBridge = new Map<
            string,
            Array<{ user_id: string; status: 'pending' | 'accepted' | 'rejected' }>
          >()
          const profileUserIds = new Set<string>()

          for (const b of bridgesMap.values()) {
            profileUserIds.add(b.connector_id)
          }

          if (!allParticipantsRes.error && allParticipantsRes.data) {
            for (const p of allParticipantsRes.data as any[]) {
              if (p?.bridge_id && p?.user_id) {
                const list = participantsByBridge.get(p.bridge_id) ?? []
                list.push({
                  user_id: p.user_id,
                  status: p.status ?? 'pending',
                })
                participantsByBridge.set(p.bridge_id, list)
                profileUserIds.add(p.user_id)
              }
            }
          }

          const profilesMap = new Map<string, BridgeUserProfile>()
          if (profileUserIds.size > 0) {
            const { data: profilesData, error: profilesErr } = await supabase
              .from('profiles')
              .select('id, username, full_name, avatar_url')
              .in('id', Array.from(profileUserIds))

            if (!profilesErr && profilesData) {
              for (const prof of profilesData as any[]) {
                if (prof?.id) {
                  profilesMap.set(prof.id, {
                    id: prof.id,
                    username: prof.username ?? null,
                    full_name: prof.full_name ?? null,
                    avatar_url: prof.avatar_url ?? null,
                  })
                }
              }
            }
          }

          const enriched: IncomingBridgeInvite[] = rawInvites.map((inv) => {
            const bridgeInfo = bridgesMap.get(inv.bridge_id) ?? null
            const connectorProfile = bridgeInfo
              ? profilesMap.get(bridgeInfo.connector_id) ?? null
              : null
            const otherParticipants = (participantsByBridge.get(inv.bridge_id) ?? [])
              .filter((p) => p.user_id !== uid)
              .map((p) => ({
                user_id: p.user_id,
                status: p.status,
                alreadyInContacts: contactIdsSet.has(p.user_id),
                profile: profilesMap.get(p.user_id) ?? null,
              }))

            const connectorAlreadyInContacts = bridgeInfo
              ? bridgeInfo.connector_id === uid || contactIdsSet.has(bridgeInfo.connector_id)
              : true

            return {
              id: inv.id,
              bridge_id: inv.bridge_id,
              user_id: inv.user_id,
              status: inv.status,
              bridge: bridgeInfo
                ? {
                    ...bridgeInfo,
                    connector: connectorProfile,
                  }
                : null,
              participants: otherParticipants,
              connectorAlreadyInContacts,
            }
          })

          setBridgeInvites(enriched)
        }
      }
    },
    [supabase]
  )

  const handleAcceptInvite = async (requestId: string) => {
    if (!userId || processingInviteId) return
    setProcessingInviteId(requestId)
    setIncomingInvites((prev) => prev.filter((item) => item.id !== requestId))

    const { error } = await supabase.rpc('accept_connection_request', {
      p_request_id: requestId,
    })

    setProcessingInviteId(null)
    if (error) {
      void loadPendingActivity(userId, { silent: true })
      return
    }

    void loadPendingActivity(userId, { silent: true })
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('youbit:activity-sync'))
    }
  }

  const handleRejectInvite = async (requestId: string) => {
    if (!userId || processingInviteId) return
    setProcessingInviteId(requestId)
    setIncomingInvites((prev) => prev.filter((item) => item.id !== requestId))

    const { error } = await supabase
      .from('connection_requests')
      .update({
        status: 'rejected',
        responded_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .eq('recipient_id', userId)

    setProcessingInviteId(null)
    if (error) {
      void loadPendingActivity(userId, { silent: true })
    }
  }

  const handleAcceptBridgeInvite = async (invite: IncomingBridgeInvite) => {
    if (!userId || processingInviteId) return
    setProcessingInviteId(invite.id)
    setBridgeInvites((prev) => prev.filter((item) => item.id !== invite.id))

    const { error: updateError } = await supabase
      .from('bridge_participants')
      .update({
        status: 'accepted',
        updated_at: new Date().toISOString(),
      })
      .eq('id', invite.id)
      .eq('user_id', userId)

    if (updateError) {
      setProcessingInviteId(null)
      void loadPendingActivity(userId, { silent: true })
      return
    }

    const { data: existingRows } = await supabase
      .from('connections')
      .select('contact_id')
      .eq('user_id', userId)

    const existingContactIds = new Set<string>(
      (existingRows ?? [])
        .map((row: any) => row.contact_id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
    )

    const candidateContactIds = new Set<string>()
    if (invite.bridge?.connector_id && invite.bridge.connector_id !== userId) {
      candidateContactIds.add(invite.bridge.connector_id)
    }
    for (const p of invite.participants) {
      if (p.user_id && p.user_id !== userId) {
        candidateContactIds.add(p.user_id)
      }
    }

    const rowsToInsert = Array.from(candidateContactIds)
      .filter((contactId) => !existingContactIds.has(contactId))
      .map((contactId) => ({
        user_id: userId,
        contact_id: contactId,
        source: 'bridge',
      }))

    if (rowsToInsert.length > 0) {
      await supabase.from('connections').insert(rowsToInsert)
    }

    setProcessingInviteId(null)
    void loadPendingActivity(userId, { silent: true })
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('youbit:activity-sync'))
    }
  }

  const handleRejectBridgeInvite = async (participantId: string) => {
    if (!userId || processingInviteId) return
    setProcessingInviteId(participantId)
    setBridgeInvites((prev) => prev.filter((item) => item.id !== participantId))

    const { error } = await supabase
      .from('bridge_participants')
      .update({
        status: 'rejected',
        updated_at: new Date().toISOString(),
      })
      .eq('id', participantId)
      .eq('user_id', userId)

    setProcessingInviteId(null)
    if (error) {
      void loadPendingActivity(userId, { silent: true })
      return
    }

    void loadPendingActivity(userId, { silent: true })
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('youbit:activity-sync'))
    }
  }

  useEffect(() => {
    let active = true
    supabase.auth.getUser().then(({ data }: { data: { user: { id: string } | null } }) => {
      if (!active) return
      const uid = data.user?.id ?? null
      setUserId(uid)
      if (uid) {
        void loadPendingActivity(uid)
      } else {
        setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [supabase, loadPendingActivity])

  useEffect(() => {
    if (!userId) return

    const syncFromIncoming = () => {
      void loadPendingActivity(userId, { silent: true })
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('youbit:activity-sync'))
      }
    }

    const channel = supabase
      .channel(`owner-activity-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_conversations',
          filter: `owner_user_id=eq.${userId}`,
        },
        () => {
          void loadPendingActivity(userId, { silent: true })
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'connection_requests',
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          void loadPendingActivity(userId, { silent: true })
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bridge_participants',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void loadPendingActivity(userId, { silent: true })
        }
      )

      .subscribe()

    const handleLocalActivitySync = () => {
      if (activeConvId) {
        setPendingChats((prev) => prev.filter((c) => c.id !== activeConvId))
      }
      void loadPendingActivity(userId, { silent: true })
    }

    const feedChannel = supabase
      .channel(`owner-activity-feed-${userId}`)
      .on('broadcast', { event: 'new_owner_activity' }, syncFromIncoming)
      .subscribe()

    if (typeof window !== 'undefined') {
      window.addEventListener('youbit:activity-sync', handleLocalActivitySync)
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('youbit:activity-sync', handleLocalActivitySync)
      }
      void supabase.removeChannel(channel)
      void supabase.removeChannel(feedChannel)
    }
  }, [userId, activeConvId, supabase, loadPendingActivity])

  const t = translations[lang] as typeof translations.es & {
    bridgeDefaultContextNote?: string
    bridgeParticipantsLabel?: string
    bridgeAlreadyInContactsBadge?: string
    bridgeContactsConfirmationNotice?: string
  }
  const chatT = getChatTranslations(lang)

  const handleOpenPendingChat = (convId: string) => {
    setPendingChats((prev) => prev.filter((c) => c.id !== convId))
    setActiveConvId(convId)
    setIsConsoleOpen(true)
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-4 md:p-6 bg-[#0F172A] text-white pb-24">
      <div className="w-full max-w-2xl space-y-6 pt-4">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <Bell className="w-6 h-6 text-blue-400" />
              <span>{t.activityPageTitle}</span>
            </h1>
            <p className="text-sm text-slate-400">{t.activityPageSubtitle}</p>
          </div>

          {userId && (
            <button
              type="button"
              onClick={() => void loadPendingActivity(userId)}
              aria-label="Refresh activity"
              className="p-2 rounded-xl bg-[#1E293B] hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </header>

        {loading ? (
          <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-5 text-xs text-slate-400">
            {t.checkingSession}
          </div>
        ) : pendingChats.length === 0 && incomingInvites.length === 0 && bridgeInvites.length === 0 ? (
          <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-6 text-center space-y-1">
            <p className="text-sm font-medium text-slate-300">
              {t.activityEmptyState}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {bridgeInvites.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  {t.bridgeActivitySectionTitle} ({bridgeInvites.length})
                </h2>

                <div className="space-y-2.5">
                  {bridgeInvites.map((invite) => {
                    const connectorProfile = invite.bridge?.connector ?? null
                    const connectorName = formatUserLabel(connectorProfile, 'Usuario')
                    const contextNote =
                      invite.bridge?.context_note?.trim() ||
                      t.bridgeDefaultContextNote ||
                      (lang === 'es'
                        ? 'Invitación de puente compartida contigo en Youbit.'
                        : 'Bridge invitation shared with you on Youbit.')
                    const participantsLabel =
                      t.bridgeParticipantsLabel ||
                      (lang === 'es' ? 'Participantes del puente' : 'Bridge participants')
                    const alreadyInContactsLabel =
                      t.bridgeAlreadyInContactsBadge ||
                      (lang === 'es' ? 'Ya está en Agenda' : 'Already in Contacts')
                    const isBusy = processingInviteId === invite.id
                    const allParticipantsInContacts =
                      invite.participants.every((p) => p.alreadyInContacts)
                    const allBridgeContactsInAgenda =
                      invite.connectorAlreadyInContacts && allParticipantsInContacts
                    const someBridgeContactsInAgenda =
                      !allBridgeContactsInAgenda &&
                      (invite.connectorAlreadyInContacts ||
                        invite.participants.some((p) => p.alreadyInContacts))

                    const agendaClarificationText = allBridgeContactsInAgenda
                      ? t.bridgeContactsConfirmationNotice ||
                        (lang === 'es'
                          ? 'Ya tienes a todos los contactos de este puente en tu Agenda; aceptar solo registrará tu confirmación.'
                          : 'You already have all contacts from this bridge in your Contacts; accepting will only record your confirmation.')
                      : someBridgeContactsInAgenda
                        ? lang === 'es'
                          ? 'Ya tienes a algunos contactos de este puente en tu Agenda; aceptar agregará únicamente los contactos nuevos.'
                          : 'You already have some contacts from this bridge in your Contacts; accepting will only add new contacts.'
                        : null

                    return (
                      <div
                        key={invite.id}
                        className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 shadow-md"
                      >
                        <div className="min-w-0 space-y-2 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30 shrink-0">
                              {t.bridgeActivityBadgeLabel}
                            </span>
                            <p className="text-sm font-semibold text-white">
                              {t.bridgeProposedByLabel}: {connectorName}
                            </p>
                            {invite.connectorAlreadyInContacts && (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                {alreadyInContactsLabel}
                              </span>
                            )}
                          </div>

                          {connectorProfile?.username && (
                            <p className="text-xs text-slate-400 truncate">
                              @{connectorProfile.username}
                            </p>
                          )}

                          <p className="text-xs text-slate-300 leading-relaxed">
                            “{contextNote}”
                          </p>

                          {agendaClarificationText && (
                            <p className="text-[11px] text-slate-400 bg-slate-900/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                              {agendaClarificationText}
                            </p>
                          )}

                          {invite.participants.length > 0 && (
                            <div className="pt-1 space-y-1.5">
                              <p className="text-[11px] font-medium text-slate-400">
                                {participantsLabel}:
                              </p>
                              <ul className="space-y-1">
                                {invite.participants.map((participant) => {
                                  const participantLabel = formatUserLabel(
                                    participant.profile,
                                    'Usuario'
                                  )
                                  return (
                                    <li
                                      key={participant.user_id}
                                      className="flex items-center justify-between gap-2 text-xs bg-slate-900/70 border border-slate-800/80 rounded-xl px-3 py-1.5"
                                    >
                                      <span className="text-slate-200 truncate">
                                        {participantLabel}
                                        {participant.profile?.username ? (
                                          <span className="text-slate-400 ml-1">
                                            @{participant.profile.username}
                                          </span>
                                        ) : null}
                                      </span>
                                      {participant.alreadyInContacts && (
                                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                                          {alreadyInContactsLabel}
                                        </span>
                                      )}
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectBridgeInvite(invite.id)}
                            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {t.bridgeRejectButton}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAcceptBridgeInvite(invite)}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {t.bridgeAcceptButton}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}
            {incomingInvites.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  {lang === 'es' ? 'Invitaciones de conexión' : 'Connection requests'} ({incomingInvites.length})
                </h2>

                <div className="space-y-2.5">
                  {incomingInvites.map((invite) => {
                    const displayName =
                      invite.requester?.full_name ||
                      (invite.requester?.username ? `@${invite.requester.username}` : 'Usuario')
                    const isBusy = processingInviteId === invite.id

                    return (
                      <div
                        key={invite.id}
                        className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-md"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                          <p className="text-xs text-slate-400 truncate">
                            {invite.requester?.username ? `@${invite.requester.username} · ` : ''}
                            {invite.source === 'qr' ? 'Vía QR' : 'Vía perfil'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRejectInvite(invite.id)}
                            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {lang === 'es' ? 'Rechazar' : 'Decline'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAcceptInvite(invite.id)}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            {lang === 'es' ? 'Aceptar' : 'Accept'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            {pendingChats.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  {chatT.chatPendingConversationsLabel} ({pendingChats.length})
                </h2>

                <div className="space-y-2.5">
                  {pendingChats.map((chat) => (
                    <button
                      key={chat.id}
                      type="button"
                      onClick={() => handleOpenPendingChat(chat.id)}
                      className="w-full text-left bg-[#1E293B] hover:bg-slate-800/90 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-md transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-blue-400 shrink-0" />
                          <span className="text-sm font-semibold text-white truncate">
                            {chat.visitor_name || (lang === 'es' ? 'Visitante' : 'Visitor')}
                          </span>
                          {chat.visitor_language && (
                            <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                              {chat.visitor_language}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 truncate">
                          {chat.last_message_preview || chatT.chatNoMessagesInThread}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {Math.max(0, Number(chat.unread_by_owner ?? 0)) > 0 && (
                          <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
                            {chat.unread_by_owner}
                          </span>
                        )}
                        <ArrowUpRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
           
          </div>
        )}
      </div>

      {userId && (
        <OwnerChatConsoleModal
          isOpen={isConsoleOpen}
          onClose={() => {
            const closedConvId = activeConvId
            setIsConsoleOpen(false)
            setActiveConvId(null)
            if (closedConvId) {
              setPendingChats((prev) => prev.filter((c) => c.id !== closedConvId))
            }
            void loadPendingActivity(userId, { silent: true })
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('youbit:activity-sync'))
            }
          }}
          userId={userId}
          lang={lang}
          initialConversationId={activeConvId}
          mode="pending"
        />
      )}
    </main>
  )
}