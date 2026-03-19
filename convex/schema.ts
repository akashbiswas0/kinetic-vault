import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  users: defineTable({
    username: v.string(),
    address: v.string(),
    createdAt: v.number(),
  })
    .index('by_address', ['address'])
    .index('by_username', ['username']),

  rooms: defineTable({
    name: v.string(),
    isGroup: v.boolean(),
    members: v.array(v.string()),
    directRoomKey: v.string(),
    createdAt: v.number(),
  })
    .index('by_direct_room_key', ['directRoomKey'])
    .index('by_created_at', ['createdAt']),

  messages: defineTable({
    roomId: v.id('rooms'),
    senderAddress: v.string(),
    content: v.string(),
    type: v.union(
      v.literal('text'),
      v.literal('agent_thinking'),
      v.literal('agent_response'),
      v.literal('tx_confirmed'),
      v.literal('tx_pending')
    ),
    txHash: v.optional(v.string()),
    txTo: v.optional(v.string()),
    txAmountHidden: v.optional(v.boolean()),
    createdAt: v.number(),
  }).index('by_room_time', ['roomId', 'createdAt']),
})
