import { v } from 'convex/values'

import { mutation, query } from './_generated/server'

const messageType = v.union(
  v.literal('text'),
  v.literal('agent_thinking'),
  v.literal('agent_response'),
  v.literal('tx_confirmed'),
  v.literal('tx_pending')
)

export const sendMessage = mutation({
  args: {
    roomId: v.id('rooms'),
    senderAddress: v.string(),
    content: v.string(),
    type: messageType,
    txHash: v.optional(v.string()),
    txTo: v.optional(v.string()),
    txAmountHidden: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert('messages', {
      ...args,
      senderAddress:
        args.senderAddress === 'agent'
          ? 'agent'
          : args.senderAddress.toLowerCase(),
      createdAt: Date.now(),
    })
  },
})

export const getMessages = query({
  args: { roomId: v.id('rooms') },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('messages')
      .withIndex('by_room_time', (q) => q.eq('roomId', args.roomId))
      .order('asc')
      .take(200)
  },
})

export const updateMessage = mutation({
  args: {
    messageId: v.id('messages'),
    content: v.string(),
    type: messageType,
    txHash: v.optional(v.string()),
    txTo: v.optional(v.string()),
    txAmountHidden: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { messageId, ...rest } = args
    await ctx.db.patch(messageId, rest)
  },
})
