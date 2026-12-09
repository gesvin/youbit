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
    connector: {
      id: string
      username: string | null
      full_name: string | null
      avatar_url: string | null
    } | null
  } | null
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
    setLang(getInitialLanguage())
  }, [])

  const loadPendingActivity = useCallback(
    async (uid: string, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
      }

      const [chatsRes, invitesRes, bridgesRes] = await Promise.all([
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
          .select(
            'id, bridge_id, user_id, status, bridge:bridge_id(id, connector_id, context_note, connector:connector_id(id, username, full_name, avatar_url))'
          )
          .eq('user_id', uid)
          .eq('status', 'pending'),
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

      if (!bridgesRes.error && bridgesRes.data) {
        const normalizedBridges = (bridgesRes.data as any[]).map((row) => {
          const rawBridge = Array.isArray(row.bridge) ? row.bridge[0] ?? null : row.bridge ?? null
          const rawConnector = rawBridge
            ? Array.isArray(rawBridge.connector)
              ? rawBridge.connector[0] ?? null
              : rawBridge.connector ?? null
            : null
          return {
            ...row,
            bridge: rawBridge ? { ...rawBridge, connector: rawConnector } : null,
          }
        }) as IncomingBridgeInvite[]
        setBridgeInvites(normalizedBridges)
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
        responded_at: new Date().toISOString(),
      })
      .eq('id', invite.id)
      .eq('user_id', userId)

    if (updateError) {
      setProcessingInviteId(null)
      void loadPendingActivity(userId, { silent: true })
      return
    }

    const connectorId = invite.bridge?.connector_id
    if (connectorId && connectorId !== userId) {
      const { data: existingConn } = await supabase
        .from('connections')
        .select('id')
        .eq('user_id', userId)
        .eq('contact_id', connectorId)
        .maybeSingle()

      if (!existingConn) {
        await supabase.from('connections').insert({
          user_id: userId,
          contact_id: connectorId,
          source: 'bridge',
        })
      }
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
        responded_at: new Date().toISOString(),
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
    supabase.auth.getUser().then(({ data }) => {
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

    const feedChannel = supabase
      .channel(`owner-activity-feed-${userId}`)
      .on('broadcast', { event: 'new_owner_activity' }, syncFromIncoming)
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
      void supabase.removeChannel(feedChannel)
    }
  }, [userId, supabase, loadPendingActivity])

  const t = translations[lang]
  const chatT = getChatTranslations(lang)

  const handleOpenPendingChat = (convId: string) => {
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
                    const connectorName =
                      invite.bridge?.connector?.full_name ||
                      (invite.bridge?.connector?.username
                        ? `@${invite.bridge.connector.username}`
                        : 'Usuario')
                    const contextNote = invite.bridge?.context_note?.trim() || ''
                    const isBusy = processingInviteId === invite.id

                    return (
                      <div
                        key={invite.id}
                        className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex items-start justify-between gap-3 shadow-md"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30 shrink-0">
                              {t.bridgeActivityBadgeLabel}
                            </span>
                            <p className="text-sm font-semibold text-white truncate">
                              {t.bridgeProposedByLabel}: {connectorName}
                            </p>
                          </div>
                          {invite.bridge?.connector?.username && (
                            <p className="text-xs text-slate-400 truncate">
                              @{invite.bridge.connector.username}
                            </p>
                          )}
                          {contextNote && (
                            <p className="text-xs text-slate-300 leading-relaxed pt-0.5">
                              “{contextNote}”
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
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