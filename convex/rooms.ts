import { v } from 'convex/values'

import { mutation, query } from './_generated/server'

type RoomRecord = {
  members: string[]
  createdAt: number
}

function getDirectRoomKey(memberA: string, memberB: string) {
  return [memberA.toLowerCase(), memberB.toLowerCase()].sort().join(':')
}

function getShortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

export const createDirectRoom = mutation({
  args: {
    memberA: v.string(),
    memberB: v.string(),
  },
  handler: async (ctx, args) => {
    const memberA = args.memberA.toLowerCase()
    const memberB = args.memberB.toLowerCase()
    const directRoomKey = getDirectRoomKey(memberA, memberB)

    const existing = await ctx.db
      .query('rooms')
      .withIndex('by_direct_room_key', (q) => q.eq('directRoomKey', directRoomKey))
      .first()

    if (existing) {
      return existing._id
    }

    const otherUser = await ctx.db
      .query('users')
      .withIndex('by_address', (q) => q.eq('address', memberB))
      .first()

    return await ctx.db.insert('rooms', {
      name: otherUser?.username ?? getShortAddress(memberB),
      isGroup: false,
      members: [memberA, memberB],
      directRoomKey,
      createdAt: Date.now(),
    })
  },
})

export const createGroupRoom = mutation({
  args: {
    name: v.string(),
    members: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const members = [
      ...new Set(args.members.map((member: string) => member.toLowerCase())),
    ]

    return await ctx.db.insert('rooms', {
      name: args.name.trim(),
      isGroup: true,
      members,
      directRoomKey: '',
      createdAt: Date.now(),
    })
  },
})

export const getRoomsForUser = query({
  args: { address: v.string() },
  handler: async (ctx, args) => {
    const normalizedAddress = args.address.toLowerCase()
    const rooms = await ctx.db.query('rooms').collect()

    return rooms
      .filter((room: RoomRecord) => room.members.includes(normalizedAddress))
      .sort((a: RoomRecord, b: RoomRecord) => b.createdAt - a.createdAt)
  },
})

export const getRoom = query({
  args: { roomId: v.id('rooms') },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.roomId)
  },
})
