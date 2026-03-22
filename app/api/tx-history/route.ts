import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'

import { getTxHistory } from '@/lib/wdk/indexer'

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get('address')
  const limitParam = request.nextUrl.searchParams.get('limit')
  const limit = limitParam ? Number(limitParam) : 5

  if (!address || !isAddress(address)) {
    return NextResponse.json({ error: 'Valid address is required.' }, { status: 400 })
  }

  try {
    const history = await getTxHistory(address, Number.isFinite(limit) ? limit : 5)
    return NextResponse.json(history)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to fetch transaction history.'

    return NextResponse.json({ error: message }, { status: 500 })
  }
}
