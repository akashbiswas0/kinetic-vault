import { create } from 'zustand'

interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
}

export type PaymentExecutionTarget = 'owner_wallet' | 'smart_account'

interface PendingTx {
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
}

interface AgentState {
  histories: Record<string, ConversationMessage[]>
  pendingTxByRoom: Record<string, PendingTx | null>
  addToHistory: (roomId: string, msg: ConversationMessage) => void
  setPendingTx: (roomId: string, tx: PendingTx | null) => void
  clearHistory: (roomId: string) => void
}

export const useAgentStore = create<AgentState>((set) => ({
  histories: {},
  pendingTxByRoom: {},
  addToHistory: (roomId, msg) =>
    set((state) => ({
      histories: {
        ...state.histories,
        [roomId]: [...(state.histories[roomId] ?? []), msg].slice(-20),
      },
    })),
  setPendingTx: (roomId, tx) =>
    set((state) => ({
      pendingTxByRoom: {
        ...state.pendingTxByRoom,
        [roomId]: tx,
      },
    })),
  clearHistory: (roomId) =>
    set((state) => ({
      histories: {
        ...state.histories,
        [roomId]: [],
      },
    })),
}))
