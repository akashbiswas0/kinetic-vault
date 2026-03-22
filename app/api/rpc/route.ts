import { NextRequest, NextResponse } from 'next/server'

function getUpstreamRpcUrl() {
  const rpcUrl =
    process.env.SEPOLIA_RPC_URL ?? process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL

  if (!rpcUrl) {
    throw new Error('SEPOLIA_RPC_URL or NEXT_PUBLIC_SEPOLIA_RPC_URL is not configured.')
  }

  return rpcUrl
}

export async function POST(request: NextRequest) {
  try {
    const upstreamRpcUrl = getUpstreamRpcUrl()
    const body = await request.text()

    const response = await fetch(upstreamRpcUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body,
    })

    const text = await response.text()

    return new NextResponse(text, {
      status: response.status,
      headers: {
        'Content-Type': 'application/json',
      },
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to proxy the Sepolia RPC request.'

    console.error(
      '[rpc-proxy] error',
      JSON.stringify({
        message,
      })
    )

    return NextResponse.json({ error: message }, { status: 500 })
  }
}
