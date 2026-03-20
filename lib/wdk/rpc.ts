export function getSepoliaRpcUrl() {
  const rpcUrl = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL

  if (!rpcUrl) {
    throw new Error('NEXT_PUBLIC_SEPOLIA_RPC_URL is not configured.')
  }

  // Route browser-side chain reads through Next so public RPC CORS does not
  // break WDK balance checks and relayer-side chain calls.
  if (typeof window !== 'undefined') {
    return new URL('/api/rpc', window.location.origin).toString()
  }

  return rpcUrl
}
