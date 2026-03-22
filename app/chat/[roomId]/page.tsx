'use client'

import { useParams } from 'next/navigation'

import { ChatWindow } from '@/components/chat/ChatWindow'

export default function RoomPage() {
  const params = useParams<{ roomId: string }>()

  return <ChatWindow roomId={params.roomId} />
}
