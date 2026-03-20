import 'server-only'

export async function getTxHistory(address: string, limit = 5) {
  const baseUrl =
    process.env.WDK_INDEXER_BASE_URL ?? process.env.NEXT_PUBLIC_WDK_INDEXER_BASE_URL
  const apiKey = process.env.WDK_INDEXER_API_KEY

  if (!baseUrl) {
    throw new Error('WDK indexer base URL is not configured.')
  }

  const url = new URL('/api/v1/transfers', baseUrl)
  url.searchParams.set('address', address.toLowerCase())
  url.searchParams.set('limit', String(limit))

  const response = await fetch(url.toString(), {
    headers: apiKey
      ? {
          'x-api-key': apiKey,
        }
      : undefined,
    cache: 'no-store',
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`WDK indexer request failed: ${response.status} ${text}`)
  }

  return await response.json()
}
