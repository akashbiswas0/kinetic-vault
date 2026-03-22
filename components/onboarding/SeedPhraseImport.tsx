'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation } from 'convex/react'

import { api } from '@/convex/_generated/api'
import { initWDK } from '@/lib/wdk/client'
import { getWalletAddress } from '@/lib/wdk/wallet'
import { useWalletStore } from '@/store/walletStore'

export function SeedPhraseImport() {
  const router = useRouter()
  const [phrase, setPhrase] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const setSeedPhrase = useWalletStore((state) => state.setSeedPhrase)
  const setAddress = useWalletStore((state) => state.setAddress)
  const upsertUser = useMutation(api.users.upsertUser)

  async function handleImport() {
    const normalizedPhrase = phrase.trim()
    const words = normalizedPhrase.split(/\s+/)

    if (words.length !== 12 && words.length !== 24) {
      setError('Seed phrase must contain 12 or 24 words.')
      return
    }

    if (!username.trim()) {
      setError('Choose a username before continuing.')
      return
    }

    setError('')
    setIsSubmitting(true)

    try {
      setSeedPhrase(normalizedPhrase)
      initWDK(normalizedPhrase)
      const address = await getWalletAddress()

      await upsertUser({
        address,
        username: username.trim(),
      })

      setAddress(address)

      router.replace('/chat')
    } catch {
      setError('The seed phrase could not be imported. Double-check the words and order.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 bg-surface text-on-surface">
      <header className="fixed top-0 w-full z-50 bg-[#0a0f13]/60 backdrop-blur-xl flex justify-between items-center px-6 h-16 shadow-[0_16px_32px_rgba(63,255,139,0.08)]">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-primary text-2xl">shield_lock</span>
          <span className="text-xl font-bold text-primary tracking-tighter font-headline">Kinetic Vault</span>
        </div>
      </header>

      <div className="w-full max-w-xl rounded-[2rem] border border-outline-variant/10 bg-surface-container-high p-8 shadow-2xl relative overflow-hidden mt-16">
        <div className="absolute -top-1/2 -right-1/2 w-64 h-64 bg-primary/10 rounded-full blur-[80px]"></div>
        
        <p className="relative z-10 text-xs uppercase tracking-[0.28em] text-primary/80 font-label font-bold">Import wallet</p>
        <h2 className="relative z-10 mt-2 text-3xl font-headline font-bold tracking-tight text-on-surface">Bring your seed phrase in</h2>
        <p className="relative z-10 mt-3 text-sm text-on-surface-variant font-body">
          This app uses the seed phrase as your wallet-based identity for chat and payments.
        </p>

        <textarea
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
          placeholder="Enter your 12 or 24 words..."
          rows={4}
          className="relative z-10 mt-6 w-full rounded-2xl border border-outline-variant/20 bg-surface-container px-4 py-4 font-mono text-sm text-on-surface outline-none transition focus:border-primary focus:ring-1 focus:ring-primary/50"
        />

        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="Username"
          className="relative z-10 mt-4 w-full rounded-2xl border border-outline-variant/20 bg-surface-container px-4 py-4 text-on-surface font-body outline-none transition focus:border-primary focus:ring-1 focus:ring-primary/50"
        />

        {error ? <p className="relative z-10 mt-4 text-sm font-label font-bold text-error">{error}</p> : null}

        <button
          type="button"
          disabled={isSubmitting}
          onClick={handleImport}
          className="relative z-10 mt-6 w-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-headline font-bold py-4 rounded-xl shadow-[0_8px_24px_rgba(63,255,139,0.15)] active:scale-95 transition-all text-sm uppercase tracking-widest disabled:opacity-50 disabled:active:scale-100"
        >
          {isSubmitting ? 'Importing...' : 'Import wallet'}
        </button>
      </div>
    </div>
  )
}
