import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    console.log('[wdk-debug]', JSON.stringify(body))
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[wdk-debug] failed to parse payload', error)
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}
