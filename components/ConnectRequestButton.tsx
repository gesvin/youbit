// components/ConnectRequestButton.tsx
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { UserPlus, Clock, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import { translations } from '@/lib/i18n'

interface ConnectRequestButtonProps {
  targetUserId: string
  targetUsername: string
  source?: 'qr' | 'profile_link'
  initialLang?: 'es' | 'en'
}

type RelationState =
  | 'loading'
  | 'guest'
  | 'self'
  | 'connected'
  | 'pending_sent'
  | 'pending_received'
  | 'can_invite'

export default function ConnectRequestButton({
  targetUserId,
  targetUsername,
  source = 'profile_link',
  initialLang = 'en',
}: ConnectRequestButtonProps) {
  const supabase = useMemo(() => createClient(), [])
  const [state, setState] = useState<RelationState>('loading')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [lang, setLang] = useState<'es' | 'en'>(initialLang)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    const readPublicOverride = (): 'es' | 'en' | null => {
      if (typeof document !== 'undefined') {
        const cookieMatch = document.cookie
          .split('; ')
          .find((row) => row.startsWith('youbit_public_lang='))
          ?.split('=')[1]
        if (cookieMatch === 'es' || cookieMatch === 'en') return cookieMatch
      }
      try {
        const saved = window.localStorage.getItem('youbit_public_lang')
        if (saved === 'es' || saved === 'en') return saved
      } catch {
        // Ignora restricciones de almacenamiento
      }
      return null
    }

    const syncLang = (event?: Event) => {
      const detail =
        event && 'detail' in event
          ? (event as CustomEvent<'es' | 'en'>).detail
          : undefined
      if (detail === 'es' || detail === 'en') {
        setLang(detail)
        return
      }
      setLang(readPublicOverride() ?? initialLang)
    }

    syncLang()
    window.addEventListener('youbit:public-lang-change', syncLang)
    window.addEventListener('storage', syncLang)
    return () => {
      window.removeEventListener('youbit:public-lang-change', syncLang)
      window.removeEventListener('storage', syncLang)
    }
  }, [initialLang])

  const t = translations?.[lang] ?? translations?.en

  useEffect(() => {
    let active = true

    async function resolveRelation() {
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!active) return
      if (!user) {
        setState('guest')
        return
      }

      setCurrentUserId(user.id)
      if (user.id === targetUserId) {
        setState('self')
        return
      }

      const { data: existingConn } = await supabase
        .from('connections')
        .select('id')
        .eq('user_id', user.id)
        .eq('contact_id', targetUserId)
        .maybeSingle()

      if (!active) return
      if (existingConn) {
        setState('connected')
        return
      }

      const { data: sentReq } = await supabase
        .from('connection_requests')
        .select('id, status')
        .eq('requester_id', user.id)
        .eq('recipient_id', targetUserId)
        .eq('status', 'pending')
        .maybeSingle()

      if (!active) return
      if (sentReq) {
        setState('pending_sent')
        return
      }

      const { data: receivedReq } = await supabase
        .from('connection_requests')
        .select('id, status')
        .eq('requester_id', targetUserId)
        .eq('recipient_id', user.id)
        .eq('status', 'pending')
        .maybeSingle()

      if (!active) return
      if (receivedReq) {
        setState('pending_received')
        return
      }

      setState('can_invite')
    }

    void resolveRelation()
    return () => {
      active = false
    }
  }, [supabase, targetUserId])

  const handleSendInvite = async () => {
    if (!currentUserId || submitting || state !== 'can_invite') return
    setSubmitting(true)
    setFeedback(null)

    const { error } = await supabase.from('connection_requests').insert({
      requester_id: currentUserId,
      recipient_id: targetUserId,
      source,
      status: 'pending',
    })

    setSubmitting(false)
    if (error) {
      setFeedback(
        error.code === '23505'
          ? (t?.connectInviteDuplicateFeedback ?? 'You already have a pending request with this user.')
          : (t?.connectInviteErrorFeedback ?? 'Could not send request.')
      )
      if (error.code === '23505') {
        setState('pending_sent')
      }
      return
    }

    setState('pending_sent')
    setFeedback(
      (t?.connectInviteSentFeedback ?? 'Request sent to @{username}.').replace(
        '{username}',
        targetUsername
      )
    )

    const notifyChannel = supabase.channel(`owner-activity-feed-${targetUserId}`)
    notifyChannel.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        void notifyChannel.send({
          type: 'broadcast',
          event: 'new_owner_activity',
          payload: { source: 'connection_request', requesterId: currentUserId },
        })
        setTimeout(() => {
          void supabase.removeChannel(notifyChannel)
        }, 400)
      }
    })
  }

  if (state === 'loading' || state === 'self') return null

  if (state === 'guest') {
    return null
  }

  if (state === 'connected') {
    return null
  }

  if (state === 'pending_sent') {
    return (
      <div className="w-full min-h-11 py-2.5 px-4 bg-amber-500/10 text-amber-300 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-amber-500/30">
        <Clock className="w-4 h-4 shrink-0"/>
        <span>{t?.connectPendingSent ?? 'Request pending'}</span>
      </div>
    )
  }

  if (state === 'pending_received') {
    return (
      <a
        href="/dashboard/activity"
        className="w-full min-h-11 py-2.5 px-4 bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-blue-500/30 transition-all"
      >
        <Clock className="w-4 h-4 shrink-0"/>
        <span>{t?.connectPendingReceived ?? 'Sent you a request — Review in Activity'}</span>
      </a>
    )
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={submitting}
        onClick={() => void handleSendInvite()}
        className="w-full min-h-11 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 border border-blue-500/40 disabled:opacity-50 transition-all cursor-pointer"
      >
        <UserPlus className="w-4 h-4 text-blue-400 shrink-0"/>
        <span>
          {submitting
            ? (t?.connectSendingInvite ?? 'Sending request...')
            : (t?.connectSendInvite ?? 'Send connection request')}
        </span>
      </button>
      {feedback && (
        <p className="text-[11px] text-slate-300 flex items-center justify-center gap-1">
          {(feedback.includes('No se pudo') || feedback.includes('Could not')) && (
            <XCircle className="w-3.5 h-3.5 text-rose-400"/>
          )}
          <span>{feedback}</span>
        </p>
      )}
    </div>
  )
}