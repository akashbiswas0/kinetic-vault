'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from 'convex/react'

import { api } from '@/convex/_generated/api'
import { Doc } from '@/convex/_generated/dataModel'
import { useWalletStore } from '@/store/walletStore'

export default function ChatPage() {
  const router = useRouter()
  const address = useWalletStore((state) => state.address)
  const rooms = useQuery(
    api.rooms.getRoomsForUser,
    address ? { address } : 'skip'
  ) as Doc<'rooms'>[] | undefined

  useEffect(() => {
    if (rooms?.length) {
      router.replace(`/chat/${rooms[0]._id}`)
    }
  }, [rooms, router])

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-2xl rounded-[2rem] border border-white/10 bg-[var(--panel)] p-8 text-center shadow-2xl shadow-black/20">
        <p className="text-xs uppercase tracking-[0.28em] text-blue-300/80">Ready</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          Create your first room
        </h1>
        <p className="mt-4 text-sm leading-6 text-[var(--muted)]">
          Use the sidebar to create a group room or start a direct message from the people list.
          As soon as a room exists, this page will open it automatically.
        </p>
        <div className="mt-6 rounded-2xl border border-dashed border-white/10 px-5 py-5 text-left text-sm text-slate-300">
          <p className="font-medium text-slate-100">What works now</p>
          <p className="mt-2">Group rooms are stored in Convex and appear live in the room list.</p>
          <p className="mt-2">Direct chats are also backed by Convex and reuse the same message feed.</p>
          <p className="mt-2">
            Once you open a room, the chat window stays available even if there are no messages yet.
          </p>
        </div>
      </div>
    </div>
  )
}
