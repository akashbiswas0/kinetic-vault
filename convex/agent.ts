import { v } from 'convex/values'

import { getAgentDecision } from '../lib/agent/handler'

import type { Id } from './_generated/dataModel'
import { api } from './_generated/api'
import { action } from './_generated/server'

type ProcessAgentResult =
  | {
      status: 'tool_call_needed'
      thinkingMsgId: Id<'messages'>
      toolName: string
      toolArgs: Record<string, unknown>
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

export const processAgentMessage: ReturnType<typeof action> = action({
  args: {
    roomId: v.id('rooms'),
    senderAddress: v.string(),
    userMessage: v.string(),
    conversationHistory: v.array(
      v.object({
        role: v.union(v.literal('user'), v.literal('assistant')),
        content: v.string(),
      })
    ),
  },
  handler: async (ctx, args): Promise<ProcessAgentResult> => {
    const thinkingMsgId: Id<'messages'> = await ctx.runMutation(
      api.messages.sendMessage,
      {
      roomId: args.roomId,
      senderAddress: 'agent',
      content: 'Thinking...',
      type: 'agent_thinking',
      }
    )

    try {
      const decision = await getAgentDecision({
        conversationHistory: args.conversationHistory,
        userMessage: args.userMessage,
      })

      if (decision.kind === 'tool_call') {
        return {
          status: 'tool_call_needed',
          thinkingMsgId,
          toolName: decision.toolName,
          toolArgs: decision.toolArgs,
          assistantMessage: decision.assistantMessage,
        }
      }

      await ctx.runMutation(api.messages.updateMessage, {
        messageId: thinkingMsgId,
        content: decision.reply,
        type: 'agent_response',
      })

      return {
        status: 'done',
        reply: decision.reply,
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Something went wrong while processing the request.'

      await ctx.runMutation(api.messages.updateMessage, {
        messageId: thinkingMsgId,
        content: message,
        type: 'agent_response',
      })

      return {
        status: 'error',
        error: message,
      }
    }
  },
})
