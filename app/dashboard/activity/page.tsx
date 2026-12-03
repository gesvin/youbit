'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Bell, MessageSquare, ArrowUpRight, RefreshCw } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { translations, getInitialLanguage } from '@/lib/i18n'
import { getChatTranslations } from '@/plugins/multilingual-chat/i18n'
import OwnerChatConsoleModal, {
  type OwnerChatConversationSummary,
} from '@/plugins/multilingual-chat/OwnerChatConsoleModal'

export default function ActivityPage() {
  const supabase = useMemo(() => createClient(), [])
  const [lang, setLang] = useState<'es' | 'en'>('es')
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [pendingChats, setPendingChats] = useState<OwnerChatConversationSummary[]>([])
  const [activeConvId, setActiveConvId] = useState<string | null>(null)
  const [isConsoleOpen, setIsConsoleOpen] = useState(false)

  useEffect(() => {
    setLang(getInitialLanguage())
  }, [])

  const loadPendingActivity = useCallback(
    async (uid: string, options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true)
      }
      const { data, error } = await supabase
        .from('chat_conversations')
        .select(
          'id, owner_user_id, visitor_name, visitor_language, owner_language, last_message_preview, last_message_at, unread_by_owner, status'
        )
        .eq('owner_user_id', uid)
        .gt('unread_by_owner', 0)
        .neq('status', 'blocked')
        .order('last_message_at', { ascending: false })

      if (!error && data) {
        setPendingChats(data as OwnerChatConversationSummary[])
      }
      if (!options?.silent) {
        setLoading(false)
      }
    },
    [supabase]
  )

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
          void loadPendingActivity(userId)
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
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
        ) : pendingChats.length === 0 ? (
          <div className="bg-[#1E293B] border border-slate-800 rounded-2xl p-6 text-center space-y-1">
            <p className="text-sm font-medium text-slate-300">
              {t.activityEmptyState}
            </p>
          </div>
        ) : (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {chatT.chatPendingConversationsLabel} ({pendingChats.length})
            </h2>

            <div className="space-y-2.5">
              {pendingChats.map((conv) => (
                <div
                  key={conv.id}
                  className="bg-[#1E293B] border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-4 shadow-md"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-blue-400" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-white truncate">
                          {conv.visitor_name ||
                            (lang === 'es' ? 'Visitante' : 'Visitor')}
                        </p>
                        {conv.visitor_language && (
                          <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                            {conv.visitor_language}
                          </span>
                        )}
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                          {conv.unread_by_owner ?? 1}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 truncate">
                        {conv.last_message_preview || ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenPendingChat(conv.id)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <span>{t.activityReviewAction}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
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