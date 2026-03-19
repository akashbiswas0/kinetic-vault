import { v } from 'convex/values'

import { mutation, query } from './_generated/server'

type UserRecord = {
  username: string
}

export const upsertUser = mutation({
  args: {
    address: v.string(),
    username: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedAddress = args.address.toLowerCase()
    const username = args.username.trim()

    const existing = await ctx.db
      .query('users')
      .withIndex('by_address', (q) => q.eq('address', normalizedAddress))
      .first()

    if (existing) {
      if (existing.username !== username) {
        await ctx.db.patch(existing._id, { username })
      }
      return existing._id
    }

    return await ctx.db.insert('users', {
      address: normalizedAddress,
      username,
      createdAt: Date.now(),
    })
  },
})

export const getUserByAddress = query({
  args: { address: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('users')
      .withIndex('by_address', (q) => q.eq('address', args.address.toLowerCase()))
      .first()
  },
})

export const getAllUsers = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query('users').collect()
    return users.sort((a: UserRecord, b: UserRecord) =>
      a.username.localeCompare(b.username)
    )
  },
})
