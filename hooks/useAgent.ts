'use client'

import { useMemo } from 'react'

import { useAgentStore } from '@/store/agentStore'
import type { PaymentExecutionTarget } from '@/store/agentStore'

const EMPTY_HISTORY: Array<{ role: 'user' | 'assistant'; content: string }> = []

export function useAgent(roomId: string) {
  const conversationHistoryForRoom = useAgentStore(
    (state) => state.histories[roomId]
  )
  const pendingTx = useAgentStore((state) => state.pendingTxByRoom[roomId] ?? null)
  const addToHistory = useAgentStore((state) => state.addToHistory)
  const setPendingTx = useAgentStore((state) => state.setPendingTx)
  const clearHistory = useAgentStore((state) => state.clearHistory)

  const conversationHistory = conversationHistoryForRoom ?? EMPTY_HISTORY

  return useMemo(
    () => ({
      conversationHistory,
      pendingTx,
      addToHistory: (message: { role: 'user' | 'assistant'; content: string }) =>
        addToHistory(roomId, message),
      setPendingTx: (tx: {
        roomId: string
        to: string
        amount: number
        privacyMode: 'normal' | 'private'
        executionTarget?: PaymentExecutionTarget
        quoteMessage?: string
        balanceSummary?: {
          eth: string
          usdt: string
        }
      } | null) => setPendingTx(roomId, tx),
      clearHistory: () => clearHistory(roomId),
    }),
    [
      addToHistory,
      clearHistory,
      conversationHistory,
      pendingTx,
      roomId,
      setPendingTx,
    ]
  )
}
