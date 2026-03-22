'use client'

import { ConvexProvider, ConvexReactClient } from 'convex/react'
import { ReactNode } from 'react'

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL
const convexClient = convexUrl ? new ConvexReactClient(convexUrl) : null

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  if (!convexClient) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 text-center text-sm text-slate-300">
        Add <code className="mx-1 rounded bg-white/10 px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code>
        to start the app.
      </div>
    )
  }

  return <ConvexProvider client={convexClient}>{children}</ConvexProvider>
}
