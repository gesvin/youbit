// app/dashboard/page.tsx
'use client'

import React from 'react'
import Link from 'next/link'
import { BookUser, ArrowUpRight } from 'lucide-react'
import Logo from '@/components/Logo'

export default function DashboardPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-start p-6 bg-[#0F172A] text-white pb-24">
      <div className="w-full max-w-md space-y-6 pt-6">
        <div className="flex justify-center mb-2">
          <Logo size="sm" variant="light" />
        </div>

        <div className="bg-[#1E293B] p-6 rounded-2xl shadow-lg border border-slate-800 space-y-4">
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-center text-white">
              Mi Perfil
            </h1>
            <p className="text-sm text-slate-400 text-center">
              Gestiona tu identidad digital y tus accesos principales.
            </p>
          </div>

          <Link
            href="/dashboard/contacts"
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <BookUser className="w-4 h-4" />
              <span>Agenda</span>
            </span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </main>
  )
}