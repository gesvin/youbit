// components/BottomNav.tsx
'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { User, Bell, LayoutGrid, Settings } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { translations, getInitialLanguage } from '@/lib/i18n'

export default function BottomNav() {
  const pathname = usePathname()
  const supabase = useMemo(() => createClient(), [])
  const [lang, setLang] = useState<'es' | 'en'>('es')
  const [pendingCount, setPendingCount] = useState<number>(0)
  const [userId, setUserId] = useState<string | null>(null)

  useEffect(() => {
    const readLangFromCookie = (): 'es' | 'en' | null => {
      if (typeof document === 'undefined') return null
      const rows = document.cookie.split('; ')
      for (const prefix of ['youbit_dash_lang=', 'youbit_lang=']) {
        const match = rows.find((row) => row.startsWith(prefix))
        const value = match?.split('=')[1]
        if (value === 'es' || value === 'en') return value
      }
      return null
    }

    const resolveCurrentLang = (): 'es' | 'en' => {
      const cookieLang = readLangFromCookie()
      if (cookieLang) {
        try {
          window.localStorage.setItem('youbit_dash_lang', cookieLang)
        } catch {
          // Ignora errores de almacenamiento
        }
        return cookieLang
      }
      return getInitialLanguage()
    }

    setLang(resolveCurrentLang())

    const syncLang = (event?: Event) => {
      const customDetail =
        event && 'detail' in event
          ? (event as CustomEvent<'es' | 'en'>).detail
          : undefined
      if (customDetail === 'es' || customDetail === 'en') {
        setLang(customDetail)
        return
      }
      setLang(resolveCurrentLang())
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

  const fetchPendingCount = useCallback(
    async (targetUserId: string) => {
      const [chatsRes, incomingInvitesRes, bridgeInvitesRes] = await Promise.all([
        supabase
          .from('chat_conversations')
          .select('unread_by_owner')
          .eq('owner_user_id', targetUserId)
          .gt('unread_by_owner', 0)
          .neq('status', 'blocked'),
        supabase
          .from('connection_requests')
          .select('id')
          .eq('recipient_id', targetUserId)
          .eq('status', 'pending'),
        supabase
          .from('bridge_participants')
          .select('id')
          .eq('user_id', targetUserId)
          .eq('status', 'pending'),
      ])

      const unreadChatsTotal = !chatsRes.error
        ? (chatsRes.data ?? []).reduce(
            (acc: number, row: { unread_by_owner?: number | null }) =>
              acc + Math.max(0, Number(row.unread_by_owner ?? 0)),
            0
          )
        : 0
      const incomingPendingTotal = !incomingInvitesRes.error
        ? (incomingInvitesRes.data ?? []).length
        : 0
      const bridgePendingTotal = !bridgeInvitesRes.error
        ? (bridgeInvitesRes.data ?? []).length
        : 0

      if (chatsRes.error && incomingInvitesRes.error && bridgeInvitesRes.error) {
        return
      }

      setPendingCount(unreadChatsTotal + incomingPendingTotal + bridgePendingTotal)
    },
    [supabase]
  )

  useEffect(() => {
    if (pathname === '/login') return

    let active = true

    supabase.auth.getUser().then(({ data }: { data: { user: { id: string } | null } }) => {
      if (!active) return
      const uid = data.user?.id ?? null
      setUserId(uid)
      if (uid) {
        void fetchPendingCount(uid)
      } else {
        setPendingCount(0)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, session: { user?: { id?: string } | null } | null) => {
      if (!active) return
      const uid = session?.user?.id ?? null
      setUserId(uid)
      if (uid) {
        void fetchPendingCount(uid)
      } else {
        setPendingCount(0)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [pathname, supabase, fetchPendingCount])

  useEffect(() => {
    if (pathname === '/login' || !userId) return

    void fetchPendingCount(userId)

    const refreshCount = () => {
      void fetchPendingCount(userId)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshCount()
      }
    }

    const channel = supabase
      .channel(`bottom-nav-activity-badge-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_conversations',
          filter: `owner_user_id=eq.${userId}`,
        },
        refreshCount
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'connection_requests',
          filter: `recipient_id=eq.${userId}`,
        },
        refreshCount
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bridge_participants',
          filter: `user_id=eq.${userId}`,
        },
        refreshCount
      )
      .subscribe()

    const activityFeedChannel = supabase
      .channel(`owner-activity-feed-${userId}`)
      .on('broadcast', { event: 'new_owner_activity' }, refreshCount)
      .subscribe()

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', refreshCount)
    window.addEventListener('online', refreshCount)
    window.addEventListener('youbit:activity-sync', refreshCount)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', refreshCount)
      window.removeEventListener('online', refreshCount)
      window.removeEventListener('youbit:activity-sync', refreshCount)
      void supabase.removeChannel(channel)
      void supabase.removeChannel(activityFeedChannel)
    }
  }, [pathname, userId, supabase, fetchPendingCount])

  if (pathname === '/login') return null

  const t = translations[lang]

  const navItems = [
    { name: t.navProfile, href: '/dashboard/profile', icon: User, badge: 0 },
    {
      name: t.navActivity,
      href: '/dashboard/activity',
      icon: Bell,
      badge: pendingCount,
    },
    { name: t.navApps, href: '/dashboard/apps', icon: LayoutGrid, badge: 0 },
    { name: t.navSettings, href: '/dashboard/settings', icon: Settings, badge: 0 },
  ]

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 p-3 bg-slate-950/80 backdrop-blur-md border-t border-slate-800/50">
      <nav
        aria-label="Primary navigation"
        className="max-w-md mx-auto flex items-center justify-around"
      >
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`)

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition-all ${
                isActive
                  ? 'text-blue-500 font-semibold scale-105'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="relative inline-flex">
                <Icon className="w-5 h-5" />
                {item.badge > 0 && (
                  <span className=" -top-1.5 -right-2.5 absolute min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center leading-none">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-medium">{item.name}</span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}