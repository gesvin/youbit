// components/BottomNav.tsx
'use client'

import { useState, useEffect, useMemo } from 'react'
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

  useEffect(() => {
    setLang(getInitialLanguage())
  }, [])

  useEffect(() => {
    if (pathname === '/login') return

    let active = true
    let uid: string | null = null

    const fetchPendingCount = async (targetUserId: string) => {
      const { data } = await supabase
        .from('chat_conversations')
        .select('unread_by_owner')
        .eq('owner_user_id', targetUserId)
        .gt('unread_by_owner', 0)

      if (!active || !data) return
      const total = data.reduce(
        (acc, row) => acc + Math.max(0, Number(row.unread_by_owner ?? 0)),
        0
      )
      setPendingCount(total)
    }

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return
      uid = data.user?.id ?? null
      if (uid) {
        void fetchPendingCount(uid)
      } else {
        setPendingCount(0)
      }
    })

    const channel = supabase
      .channel('bottom-nav-activity-badge')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_conversations',
        },
        () => {
          if (uid) {
            void fetchPendingCount(uid)
          }
        }
      )
      .subscribe()

    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [pathname, supabase])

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