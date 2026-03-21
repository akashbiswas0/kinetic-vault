export interface WalletBalances {
  eth: string
  usdt: string
}

export interface TxQuote {
  feasible: boolean
  gasSponsored: boolean
  message: string
}

export interface TxResult {
  hash: string
}
