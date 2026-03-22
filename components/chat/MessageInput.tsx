'use client'

import { useState } from 'react'
import { useMutation } from 'convex/react'

import { api } from '@/convex/_generated/api'
import { Id } from '@/convex/_generated/dataModel'
import { useAgent } from '@/hooks/useAgent'
import type { PaymentExecutionTarget } from '@/store/agentStore'
import { useWalletStore } from '@/store/walletStore'

type ToolArgs = Record<string, unknown>

type AgentDecision =
  | {
      status: 'tool_call_needed'
      toolName: string
      toolArgs: ToolArgs
      assistantMessage: string
    }
  | {
      status: 'done'
      reply: string
    }
  | {
      status: 'error'
      error: string
    }

function parsePaymentIntent(content: string) {
  const match = content.match(
    /send\s+(\d+(?:\.\d+)?)\s+usd[t]?\s+to\s+(0x[a-fA-F0-9]{40})/i
  )

  if (!match) {
    return null
  }

  return {
    amount: Number(match[1]),
    to: match[2],
    privacyMode: /\bprivate(?:ly)?\b/i.test(content) ? 'private' : 'normal' as
      | 'normal'
      | 'private',
  }
}

function isConfirmMessage(content: string) {
  return /^(?:@kinetic\s*)?(confirm|yes|proceed|send it|do it)\b/i.test(
    content.trim()
  )
}

function isCancelMessage(content: string) {
  return /^(?:@kinetic\s*)?(cancel|stop|never mind)\b/i.test(content.trim())
}

async function loadWalletFns() {
  return await import('@/lib/wdk/wallet')
}

async function loadTransactionFns() {
  return await import('@/lib/wdk/transaction')
}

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

async function finalizeAgentReply({
  toolName,
  toolArgs,
  toolResult,
  conversationHistory,
  userMessage,
}: {
  toolName: string
  toolArgs?: ToolArgs
  toolResult: unknown
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>
  userMessage: string
}) {
  const response = await fetch('/api/agent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      toolName,
      toolArgs,
      toolResult,
      conversationHistory,
      userMessage,
    }),
  })

  if (!response.ok) {
    throw new Error('Unable to generate the agent response.')
  }

  return (await response.json()) as { reply: string }
}

async function getAgentDecision({
  conversationHistory,
  userMessage,
}: {
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>
  userMessage: string
}) {
  const response = await fetch('/api/agent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      phase: 'decision',
      conversationHistory,
      userMessage,
    }),
  })

  const data = (await response.json()) as AgentDecision

  if (!response.ok || data.status === 'error') {
    throw new Error(
      data.status === 'error'
        ? data.error
        : 'Unable to plan the agent response.'
    )
  }

  return data
}

export function MessageInput({
  roomId,
  pendingTx,
  onConfirmPayment,
  onCancelPayment,
}: {
  roomId: string
  pendingTx: {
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
  } | null
  onConfirmPayment: () => Promise<void> | void
  onCancelPayment: () => Promise<void> | void
}) {
  const [text, setText] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)

  const address = useWalletStore((state) => state.address)
  const { conversationHistory, addToHistory, setPendingTx } =
    useAgent(roomId)

  const sendMessage = useMutation(api.messages.sendMessage)
  const updateMessage = useMutation(api.messages.updateMessage)

  const isAgentMention = text.toLowerCase().includes('@kinetic')

  async function preparePendingPayment(args: {
    thinkingMsgId: Id<'messages'>
    to: string
    amount: number
    privacyMode: 'normal' | 'private'
    userMessage: string
  }) {
    const { getBalances } = await loadWalletFns()
    const { quotePayment, resolvePrivateExecutionTarget } =
      await loadTransactionFns()

    type BalancesDict = { eth: string; usdt: string; cusdt: string; cusdtPending?: boolean; cusdtError?: boolean };
    let balanceTarget: 'owner' | 'smart' = 'owner'
    let balances: BalancesDict = await getBalances('owner')
    let executionTarget: PaymentExecutionTarget = 'owner_wallet'
    let ownerBalances: BalancesDict | null = null
    let smartBalances: BalancesDict | null = null

    if (args.privacyMode === 'private') {
      const resolution = await resolvePrivateExecutionTarget(args.amount)
      ownerBalances = resolution.owner
      smartBalances = resolution.smart

      if (!resolution.executionTarget) {
        const privateInsufficientMessage = `Private transfer cannot proceed yet. Your owner wallet has ${resolution.owner.usdt} USDT and ${resolution.owner.eth} ETH. Private transfers now run from the owner wallet only, so add enough USDT and Sepolia ETH there and retry.`

        await updateMessage({
          messageId: args.thinkingMsgId,
          content: privateInsufficientMessage,
          type: 'agent_response',
        })

        addToHistory({
          role: 'assistant',
          content: privateInsufficientMessage,
        })

        await debugLog('payment_blocked_insufficient_funds', {
          roomId,
          to: args.to,
          amount: args.amount,
          privacyMode: args.privacyMode,
          ownerBalances: resolution.owner,
          smartBalances: resolution.smart,
        })

        return
      }

      executionTarget = resolution.executionTarget
      balanceTarget = executionTarget === 'smart_account' ? 'smart' : 'owner'
      balances =
        executionTarget === 'smart_account'
          ? resolution.smart
          : resolution.owner
    }

    const usdtBalance = Number.parseFloat(balances.usdt)
    const ethBalance = Number.parseFloat(balances.eth)

    await debugLog('payment_precheck', {
      roomId,
      to: args.to,
      amount: args.amount,
      privacyMode: args.privacyMode,
      balanceTarget,
      balances,
      executionTarget,
      ownerBalances,
      smartBalances,
    })

    if (!Number.isFinite(usdtBalance) || usdtBalance < args.amount) {
      const insufficientFundsMessage =
        args.privacyMode === 'private'
          ? `Private transfer needs more owner-wallet USDT. The owner wallet currently has ${balances.usdt} USDT and ${balances.eth} ETH.`
          : ethBalance > 0
            ? `Insufficient owner-wallet USDT balance. Your owner wallet currently has ${balances.usdt} USDT and ${balances.eth} ETH. Top up USDT or ask @kinetic to swap some ETH to USDT first.`
            : `Insufficient owner-wallet balance. Your owner wallet currently has ${balances.usdt} USDT and ${balances.eth} ETH, so this payment cannot proceed yet.`

      await updateMessage({
        messageId: args.thinkingMsgId,
        content: insufficientFundsMessage,
        type: 'agent_response',
      })

      addToHistory({
        role: 'assistant',
        content: insufficientFundsMessage,
      })

      await debugLog('payment_blocked_insufficient_funds', {
        roomId,
        to: args.to,
        amount: args.amount,
        balanceTarget,
        balances,
      })

      return
    }

    if (
      executionTarget === 'owner_wallet' &&
      (!Number.isFinite(ethBalance) || ethBalance <= 0)
    ) {
      const noGasMessage =
        args.privacyMode === 'private'
          ? `Private transfer cannot proceed from the owner wallet yet because it has ${balances.usdt} USDT but no Sepolia ETH for gas. Add Sepolia ETH to the owner wallet and retry.`
          : `Normal transfer cannot proceed yet because your owner wallet has ${balances.usdt} USDT but no Sepolia ETH for gas. Add Sepolia ETH and retry.`

      await updateMessage({
        messageId: args.thinkingMsgId,
        content: noGasMessage,
        type: 'agent_response',
      })

      addToHistory({
        role: 'assistant',
        content: noGasMessage,
      })

      await debugLog('payment_blocked_no_gas', {
        roomId,
        to: args.to,
        amount: args.amount,
        privacyMode: args.privacyMode,
        executionTarget,
        balances,
        ownerBalances,
        smartBalances,
      })

      return
    }

    const quoteResult = await quotePayment(
      args.to,
      args.amount,
      args.privacyMode,
      executionTarget
    )

    if (!quoteResult.feasible) {
      await updateMessage({
        messageId: args.thinkingMsgId,
        content: quoteResult.message,
        type: 'agent_response',
      })

      addToHistory({
        role: 'assistant',
        content: quoteResult.message,
      })

      await debugLog('payment_blocked_quote_failed', {
        roomId,
        to: args.to,
        amount: args.amount,
        balanceTarget,
        executionTarget,
        quoteResult,
      })

      return
    }

    const confirmationMessage =
      args.privacyMode === 'private'
        ? `Ready to send ${args.amount} USDT privately to ${args.to}. Click "Confirm payment" below or type "confirm". This will use your owner wallet to submit approve, wrap, and confidential transfer as sequential transactions with the amount hidden on-chain. Your owner wallet will pay Sepolia ETH for gas.`
        : `Ready to send ${args.amount} USDT to ${args.to}. Click "Confirm payment" below or type "confirm". This will be a normal on-chain transfer from your owner wallet and uses your Sepolia ETH for gas.`

    setPendingTx({
      roomId,
      to: args.to,
      amount: args.amount,
      privacyMode: args.privacyMode,
      executionTarget,
      quoteMessage: quoteResult.message,
      balanceSummary: balances,
    })

    await updateMessage({
      messageId: args.thinkingMsgId,
      content: confirmationMessage,
      type: 'agent_response',
    })

    addToHistory({
      role: 'assistant',
      content: confirmationMessage,
    })

    await debugLog('payment_ready_for_confirmation', {
      roomId,
      to: args.to,
      amount: args.amount,
      privacyMode: args.privacyMode,
      balanceTarget,
      balances,
      quoteResult,
      executionTarget,
    })
  }

  async function executeWdkTool(toolName: string, toolArgs: ToolArgs) {
    try {
      switch (toolName) {
        case 'get_balance': {
          const { getBalances } = await loadWalletFns()
          return {
            owner: await getBalances('owner'),
            smart: await getBalances('smart'),
          }
        }
        case 'quote_transaction': {
          const { quotePayment } = await loadTransactionFns()
          return await quotePayment(
            String(toolArgs.to ?? ''),
            Number(toolArgs.amount ?? 0),
            /\bprivate(?:ly)?\b/i.test(String(toolArgs.privacyMode ?? ''))
              ? 'private'
              : 'normal'
          )
        }
        case 'swap_eth_to_usdt': {
          const { swapEthToUsdt } = await loadTransactionFns()
          return await swapEthToUsdt(Number(toolArgs.ethAmount ?? 0))
        }
        case 'get_tx_history': {
          const query = new URLSearchParams({
            address: address ?? '',
            limit: String(Number(toolArgs.limit ?? 5)),
          })

          const response = await fetch(`/api/tx-history?${query.toString()}`)
          if (!response.ok) {
            throw new Error('Unable to fetch transaction history.')
          }

          return await response.json()
        }
        default:
          return { error: `Unknown tool: ${toolName}` }
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Tool execution failed.'

      await debugLog('agent_tool_execution_failed', {
        roomId,
        toolName,
        toolArgs,
        message,
      })

      throw error
    }
  }

  async function handleDisallowedSendToolCall(args: {
    thinkingMsgId: Id<'messages'>
    toolArgs: ToolArgs
    userMessage: string
  }) {
    const to = String(args.toolArgs.to ?? '')
    const amount = Number(args.toolArgs.amount ?? 0)
    await preparePendingPayment({
      thinkingMsgId: args.thinkingMsgId,
      to,
      amount,
      privacyMode: /\bprivate(?:ly)?\b/i.test(args.userMessage)
        ? 'private'
        : 'normal',
      userMessage: args.userMessage,
    })
  }

  async function handleSend() {
    if (!text.trim() || !address || isProcessing) {
      return
    }

    const content = text.trim()
    setText('')

    if (pendingTx && isConfirmMessage(content)) {
      await sendMessage({
        roomId: roomId as Id<'rooms'>,
        senderAddress: address,
        content,
        type: 'text',
      })
      await onConfirmPayment()
      return
    }

    if (pendingTx && isCancelMessage(content)) {
      await sendMessage({
        roomId: roomId as Id<'rooms'>,
        senderAddress: address,
        content,
        type: 'text',
      })
      await onCancelPayment()
      return
    }

    await sendMessage({
      roomId: roomId as Id<'rooms'>,
      senderAddress: address,
      content,
      type: 'text',
    })

    if (!content.toLowerCase().includes('@kinetic')) {
      return
    }

    setIsProcessing(true)
    await debugLog('agent_message_received', {
      roomId,
      from: address,
      content,
    })
    addToHistory({ role: 'user', content })
    const parsedPaymentIntent = parsePaymentIntent(content)
    const thinkingMsgId = await sendMessage({
      roomId: roomId as Id<'rooms'>,
      senderAddress: 'agent',
      content: 'Thinking...',
      type: 'agent_thinking',
    })

    try {
      const result = await getAgentDecision({
        conversationHistory,
        userMessage: content,
      })

      await debugLog('agent_decision', {
        roomId,
        decision: result,
      })

      if (result.status === 'tool_call_needed') {
        if (result.toolName === 'send_payment') {
          await handleDisallowedSendToolCall({
            thinkingMsgId,
            toolArgs: (result.toolArgs ?? {}) as ToolArgs,
            userMessage: content,
          })
          return
        }

        const toolArgs = (result.toolArgs ?? {}) as ToolArgs
        const toolResult = await executeWdkTool(result.toolName ?? '', toolArgs)
        const quoteToolResult = toolResult as {
          feasible?: boolean
          message?: string
        }
        if (
          result.toolName === 'quote_transaction' &&
          quoteToolResult.feasible
        ) {
          await preparePendingPayment({
            thinkingMsgId,
            to: String(toolArgs.to ?? ''),
            amount: Number(toolArgs.amount ?? 0),
            privacyMode: /\bprivate(?:ly)?\b/i.test(content)
              ? 'private'
              : 'normal',
            userMessage: content,
          })
          return
        }

        const finalData = await finalizeAgentReply({
          toolName: result.toolName ?? '',
          toolArgs,
          toolResult,
          conversationHistory,
          userMessage: content,
        })

        await updateMessage({
          messageId: thinkingMsgId,
          content: finalData.reply,
          type: 'agent_response',
        })

        addToHistory({
          role: 'assistant',
          content: finalData.reply,
        })

        await debugLog('agent_tool_result', {
          roomId,
          toolName: result.toolName,
          toolArgs,
          toolResult,
        })
      } else if (result.status === 'done' && result.reply) {
        if (parsedPaymentIntent) {
          await preparePendingPayment({
            thinkingMsgId,
            to: parsedPaymentIntent.to,
            amount: parsedPaymentIntent.amount,
            privacyMode: parsedPaymentIntent.privacyMode,
            userMessage: content,
          })
          return
        }

        // If the LLM's text reply looks like it's claiming to send a payment
        // (e.g. "Sending 10 USDT... now") but no tool was actually called,
        // and there is already an active pending payment awaiting confirmation,
        // execute the real payment instead of displaying a false success message.
        const looksLikeSending =
          /\b(sending|processing|submitting|transferring)\b.{0,60}\b(usdt|payment|transfer)\b/i.test(
            result.reply
          )
        if (pendingTx && looksLikeSending) {
          await debugLog('agent_fake_send_intercepted', {
            roomId,
            reply: result.reply,
            pendingTx: {
              to: pendingTx.to,
              amount: pendingTx.amount,
              privacyMode: pendingTx.privacyMode,
            },
          })
          // Remove the orphaned "Thinking..." bubble before the real
          // payment flow creates its own status message.
          await updateMessage({
            messageId: thinkingMsgId,
            content: 'Executing confirmed payment...',
            type: 'agent_response',
          })
          await onConfirmPayment()
          return
        }

        await updateMessage({
          messageId: thinkingMsgId,
          content: result.reply,
          type: 'agent_response',
        })

        addToHistory({
          role: 'assistant',
          content: result.reply,
        })

        await debugLog('agent_text_reply', {
          roomId,
          reply: result.reply,
        })
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to process the agent message.'

      await updateMessage({
        messageId: thinkingMsgId,
        content: message,
        type: 'agent_response',
      })

      await debugLog('agent_error', {
        roomId,
        message,
      })
    } finally {
      setIsProcessing(false)
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void handleSend()
    }
  }

  return (
    <>
      <div className="glass-panel p-2 rounded-2xl flex flex-col gap-2 border border-outline-variant/10 shadow-2xl relative w-full z-10 transition-all focus-within:ring-1 focus-within:ring-primary/50 bg-surface-container-low">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isProcessing}
            placeholder="Explain what to send or '@kinetic send 10 USDT...'"
            className="flex-1 bg-transparent border-none text-on-surface px-3 py-2 font-body text-sm sm:text-base focus:outline-none focus:ring-0 placeholder-on-surface-variant/50 font-medium"
          />
          <button
            type="button"
            disabled={!text.trim() || isProcessing}
            onClick={() => void handleSend()}
            className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center transition-colors duration-300 disabled:opacity-50 disabled:hover:bg-primary/10 disabled:hover:text-primary hover:bg-primary hover:text-on-primary shrink-0"
          >
            {isProcessing ? (
              <span className="material-symbols-outlined shrink-0 animate-spin text-[20px]" style={{fontVariationSettings: "'FILL' 1"}}>sync</span>
            ) : (
              <span className="material-symbols-outlined shrink-0" style={{fontVariationSettings: "'FILL' 1"}}>arrow_upward</span>
            )}
          </button>
        </div>
        <div className="flex items-center justify-between px-3 pb-2">
          <div className="flex items-center gap-3">
            <div 
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md border border-outline-variant/10 cursor-pointer transition-colors ${
                text.toLowerCase().includes('private') ? 'bg-primary/20 hover:bg-primary/30' : 'bg-surface-container-low hover:bg-surface-container-high text-on-surface-variant'
              }`}
              onClick={() => {
                if (!text.toLowerCase().includes('private')) {
                  setText((prev) => prev ? `${prev} privately` : 'send privately ')
                } else {
                  setText((prev) => prev.replace(/\s?privately/gi, ''))
                }
              }}
            >
              <div className={`w-[6px] h-[6px] rounded-full transition-colors ${text.toLowerCase().includes('private') ? 'bg-primary shadow-[0_0_8px_rgba(63,255,139,0.8)]' : 'bg-on-surface-variant'}`}></div>
              <span className={`text-[9px] font-label uppercase tracking-widest font-bold ${text.toLowerCase().includes('private') ? 'text-primary' : ''}`}>Priv mode</span>
            </div>
            
            {isAgentMention ? (
              <div className="text-[10px] text-primary/80 font-label tracking-wide uppercase flex items-center gap-1 animate-pulse">
                <span className="material-symbols-outlined text-[12px]">smart_toy</span>
                @kinetic active
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}
