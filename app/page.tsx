'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

import { useWallet } from '@/hooks/useWallet'

export default function Home() {
  const router = useRouter()
  const { hydrated, isReady } = useWallet()

  useEffect(() => {
    if (!hydrated) {
      return
    }

    router.replace(isReady ? '/chat' : '/onboarding')
  }, [hydrated, isReady, router])

  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
      Loading wallet...
    </div>
  )
}
