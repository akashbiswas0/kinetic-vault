'use client'

import { useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { useQuery } from 'convex/react'

import { api } from '@/convex/_generated/api'
import { Doc, Id } from '@/convex/_generated/dataModel'
import { usePendingPaymentActions } from '@/hooks/usePendingPaymentActions'
import type { PaymentExecutionTarget } from '@/store/agentStore'
import { useSidebarStore } from '@/store/sidebarStore'

import { MessageBubble } from './MessageBubble'
import { MessageInput } from './MessageInput'

async function debugLog(event: string, details: Record<string, unknown>) {
  try {
    await fetch('/api/debug', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event,
        details,
        at: new Date().toISOString(),
      }),
    })
  } catch {
    // Best-effort logging only.
  }
}

function parsePaymentIntentFromText(content: string) {
  const directMatch = content.match(
    /send\s+(\d+(?:\.\d+)?)\s+usd[t]?\s+to\s+(0x[a-fA-F0-9]{40})(?:\s+privately)?/i
  )
  const privateBeforeToMatch = content.match(
    /send\s+(\d+(?:\.\d+)?)\s+usd[t]?\s+privately\s+to\s+(0x[a-fA-F0-9]{40})/i
  )
  const match = privateBeforeToMatch ?? directMatch

  if (!match) {
    return null
  }

  return {
    amount: Number(match[1]),
    to: match[2],
    privacyMode: /\bprivate(?:ly)?\b/i.test(content)
      ? ('private' as const)
      : ('normal' as const),
  }
}

function isConfirmationPrompt(content: string) {
  return /(please confirm|awaiting your confirmation|click "confirm payment"|type "confirm"|confirm sending|ready to send)/i.test(
    content
  )
}

function parseExecutionTargetFromAgentMessage(
  content: string
): PaymentExecutionTarget | undefined {
  if (/sponsored smart account/i.test(content)) {
    return 'smart_account'
  }

  if (/owner wallet/i.test(content)) {
    return 'owner_wallet'
  }

  return undefined
}

function inferPendingPaymentFromMessage(message?: Doc<'messages'> | null) {
  if (!message || message.senderAddress !== 'agent') {
    return null
  }

  const match = message.content.match(
    /(?:please confirm(?: you want)? to send|confirm sending|ready to send)\s+(\d+(?:\.\d+)?)\s+usd[t]?(?:\s+privately)?\s+to\s+(0x[a-fA-F0-9]{40})/i
  )

  if (!match) {
    return null
  }

  return {
    roomId: message.roomId,
    amount: Number(match[1]),
    to: match[2],
    privacyMode: /\bprivate(?:ly)?\b/i.test(message.content)
      ? ('private' as const)
      : ('normal' as const),
    executionTarget: parseExecutionTargetFromAgentMessage(message.content),
    quoteMessage: message.content,
  }
}

function findLatestConfirmablePaymentMessage(messages?: Doc<'messages'>[]) {
  if (!messages?.length) {
    return null
  }

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]

    if (message.senderAddress !== 'agent') {
      continue
    }

    if (
      message.type === 'tx_confirmed' ||
      /payment cancelled/i.test(message.content) ||
      /payment executed/i.test(message.content)
    ) {
      return null
    }

    const inferredPayment = inferPendingPaymentFromMessage(message)
    if (inferredPayment) {
      return {
        messageId: message._id,
        pendingTx: inferredPayment,
        source: 'agent_message',
      }
    }

    if (!isConfirmationPrompt(message.content)) {
      continue
    }

    for (let previousIndex = index - 1; previousIndex >= 0; previousIndex -= 1) {
      const previousMessage = messages[previousIndex]

      if (previousMessage.senderAddress === 'agent') {
        continue
      }

      const priorUserIntent = parsePaymentIntentFromText(previousMessage.content)
      if (!priorUserIntent) {
        continue
      }

      return {
        messageId: message._id,
        pendingTx: {
          roomId: message.roomId,
          amount: priorUserIntent.amount,
          to: priorUserIntent.to,
          privacyMode: priorUserIntent.privacyMode,
          executionTarget: parseExecutionTargetFromAgentMessage(message.content),
          quoteMessage: message.content,
        },
        source: 'prior_user_message',
      }
    }
  }

  return null
}

function getPendingTxBalanceSummary(
  tx:
    | {
        roomId: Id<'rooms'>
        amount: number
        to: string
        privacyMode: 'normal' | 'private'
        executionTarget?: PaymentExecutionTarget
        quoteMessage: string
      }
    | {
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
  ) {
  return 'balanceSummary' in tx ? tx.balanceSummary : undefined
}

function getPendingTxExecutionTarget(
  tx:
    | {
        roomId: Id<'rooms'>
        amount: number
        to: string
        privacyMode: 'normal' | 'private'
        executionTarget?: PaymentExecutionTarget
        quoteMessage: string
      }
    | {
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
  ) {
  return 'executionTarget' in tx ? tx.executionTarget : undefined
}

export function ChatWindow({ roomId }: { roomId: string }) {
  const room = useQuery(api.rooms.getRoom, {
    roomId: roomId as Id<'rooms'>,
  }) as Doc<'rooms'> | null | undefined
  const messages = useQuery(
    api.messages.getMessages,
    roomId ? { roomId: roomId as Id<'rooms'> } : 'skip'
  ) as Doc<'messages'>[] | undefined
  const {
    pendingTx,
    isSubmittingPayment,
    handleConfirmPayment,
    handleCancelPayment,
  } = usePendingPaymentActions(roomId)

  const latestConfirmableAgentMessage = useMemo(
    () => findLatestConfirmablePaymentMessage(messages),
    [messages]
  )

  const actionablePendingTx =
    pendingTx ?? latestConfirmableAgentMessage?.pendingTx ?? null
  const actionableMessageId = latestConfirmableAgentMessage?.messageId ?? null

  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [
    messages?.length,
    actionablePendingTx?.amount,
    actionablePendingTx?.to,
    actionablePendingTx?.quoteMessage,
  ])

  useEffect(() => {
    void debugLog('pending_payment_render_state', {
      roomId,
      pendingTx: pendingTx
        ? {
            to: pendingTx.to,
            amount: pendingTx.amount,
            privacyMode: pendingTx.privacyMode,
          }
        : null,
      inferredPendingTx: actionablePendingTx && !pendingTx
        ? {
            to: actionablePendingTx.to,
            amount: actionablePendingTx.amount,
            privacyMode: actionablePendingTx.privacyMode,
            executionTarget: actionablePendingTx.executionTarget ?? null,
          }
        : null,
      actionableMessageId,
      inferenceSource: latestConfirmableAgentMessage?.source ?? null,
      messageCount: messages?.length ?? 0,
    })
  }, [
    actionableMessageId,
    actionablePendingTx,
    latestConfirmableAgentMessage?.source,
    messages?.length,
    pendingTx,
    roomId,
  ])

  return (
    <div className="flex h-full flex-col relative w-full overflow-hidden text-on-surface bg-surface">
      <div className="absolute inset-0 z-0 opacity-40 mix-blend-screen pointer-events-none bg-[url('https://www.transparenttextures.com/patterns/cubes.png')]" />
      
      <header className="h-[88px] absolute top-0 left-0 right-0 px-4 md:px-8 border-b border-outline-variant/10 flex items-center justify-between glass-panel z-50">
        <div className="flex items-center gap-4">
          <Link 
            href="/chat"
            className="w-10 h-10 shrink-0 rounded-full border border-outline-variant/10 flex items-center justify-center hover:bg-surface-variant transition-colors"
          >
            <span className="material-symbols-outlined font-light text-on-surface">arrow_back</span>
          </Link>
          <div className="min-w-0">
            <h2 className="font-headline text-xl font-bold text-on-surface">{room?.name ?? 'Loading...'}</h2>
            <p className="font-label text-[10px] text-primary uppercase tracking-widest font-bold flex items-center gap-1 mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
              {room?.isGroup ? 'Group' : 'Online'}
            </p>
          </div>
        </div>

        <button 
          type="button"
          onClick={() => useSidebarStore.getState().toggle()}
          className="md:hidden w-10 h-10 shrink-0 rounded-full border border-outline-variant/10 flex items-center justify-center hover:bg-surface-variant transition-colors"
        >
          <span className="material-symbols-outlined text-on-surface">menu</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 pt-[104px] pb-[120px] z-10 scroll-smooth">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          {messages?.length ? (
            messages.map((message) => (
              <div key={message._id}>
                <MessageBubble
                  message={message}
                  pendingPayment={
                    actionablePendingTx && actionableMessageId === message._id
                      ? {
                          amount: actionablePendingTx.amount,
                          to: actionablePendingTx.to,
                          privacyMode: actionablePendingTx.privacyMode,
                          executionTarget:
                            getPendingTxExecutionTarget(actionablePendingTx),
                          quoteMessage: actionablePendingTx.quoteMessage,
                          balanceSummary:
                            getPendingTxBalanceSummary(actionablePendingTx),
                          isSubmitting: isSubmittingPayment,
                          onCancel: () => void handleCancelPayment(actionablePendingTx),
                          onConfirm: () => void handleConfirmPayment(actionablePendingTx),
                        }
                      : null
                  }
                />
              </div>
            ))
          ) : (
            <div className="rounded-[2rem] border border-dashed border-outline-variant/20 bg-surface-container-low/50 px-6 py-12 text-center max-w-lg mx-auto mt-10 backdrop-blur-sm">
              <div className="w-16 h-16 rounded-full bg-secondary/10 flex items-center justify-center mx-auto mb-4 border border-secondary/20">
                <span className="material-symbols-outlined text-secondary text-2xl" style={{fontVariationSettings: "'FILL' 1"}}>chat</span>
              </div>
              <h3 className="text-xl font-headline font-bold text-on-surface mb-2">
                Say hello
              </h3>
              <p className="text-sm leading-relaxed text-on-surface-variant font-body">
                Start the conversation, or mention 
                <span className="mx-1 font-mono text-primary font-bold">@kinetic</span>
                to try the payment flow.
              </p>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 px-4 md:px-8 bg-gradient-to-t from-surface via-surface to-transparent pb-6 pt-12 z-50 pointer-events-none">
        <div className="mx-auto w-full max-w-4xl pointer-events-auto">
          <MessageInput
            roomId={roomId}
            pendingTx={actionablePendingTx}
            onConfirmPayment={() => void handleConfirmPayment(actionablePendingTx)}
            onCancelPayment={() => void handleCancelPayment(actionablePendingTx)}
          />
        </div>
      </div>
    </div>
  )
}
