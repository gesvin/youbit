// components/ConnectRequestButton.tsx
'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { UserPlus, Clock, Check, XCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase'

interface ConnectRequestButtonProps {
  targetUserId: string
  targetUsername: string
  source?: 'qr' | 'profile_link'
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
}: ConnectRequestButtonProps) {
  const supabase = useMemo(() => createClient(), [])
  const [state, setState] = useState<RelationState>('loading')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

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
          ? 'Ya tienes una invitación pendiente con este usuario.'
          : 'No se pudo enviar la invitación.'
      )
      if (error.code === '23505') {
        setState('pending_sent')
      }
      return
    }

    setState('pending_sent')
    setFeedback(`Invitación enviada a @${targetUsername}.`)

    const notifyChannel = supabase.channel(`owner-activity-feed-${targetUserId}`)
    notifyChannel.subscribe((status) => {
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
    return (
      <a
        href="/login"
        className="w-full py-2.5 px-4 bg-slate-900/90 hover:bg-slate-800 text-slate-200 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-slate-700/70 transition-all"
      >
        <UserPlus className="w-4 h-4 text-blue-400 shrink-0" />
        <span>Inicia sesión para conectar</span>
      </a>
    )
  }

  if (state === 'connected') {
    return (
      <div className="w-full py-2.5 px-4 bg-emerald-500/10 text-emerald-300 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-emerald-500/30">
        <Check className="w-4 h-4 shrink-0" />
        <span>En tu agenda de contactos</span>
      </div>
    )
  }

  if (state === 'pending_sent') {
    return (
      <div className="w-full py-2.5 px-4 bg-amber-500/10 text-amber-300 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-amber-500/30">
        <Clock className="w-4 h-4 shrink-0" />
        <span>Invitación pendiente</span>
      </div>
    )
  }

  if (state === 'pending_received') {
    return (
      <a
        href="/dashboard/activity"
        className="w-full py-2.5 px-4 bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 text-xs font-medium rounded-xl flex items-center justify-center gap-2 border border-blue-500/30 transition-all"
      >
        <Clock className="w-4 h-4 shrink-0" />
        <span>Te envió invitación — Revisar en Actividad</span>
      </a>
    )
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        disabled={submitting}
        onClick={() => void handleSendInvite()}
        className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 border border-blue-500/40 disabled:opacity-50 transition-all cursor-pointer"
      >
        <UserPlus className="w-4 h-4 text-blue-400 shrink-0" />
        <span>{submitting ? 'Enviando invitación...' : 'Enviar invitación de conexión'}</span>
      </button>
      {feedback && (
        <p className="text-[11px] text-slate-300 flex items-center justify-center gap-1">
          {feedback.includes('No se pudo') && <XCircle className="w-3.5 h-3.5 text-rose-400" />}
          <span>{feedback}</span>
        </p>
      )}
    </div>
  )
}