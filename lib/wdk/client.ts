import WDK from '@tetherto/wdk'
import VeloraSwap from '@tetherto/wdk-protocol-swap-velora-evm'
import WalletManagerEvm from '@tetherto/wdk-wallet-evm'
import WalletManagerEvmErc4337 from '@tetherto/wdk-wallet-evm-erc-4337'
import { HDNodeWallet, JsonRpcProvider } from 'ethers'

import { getSepoliaRpcUrl } from './rpc'
import { useWalletStore } from '@/store/walletStore'

type WdkLike = {
  registerWallet: (
    network: string,
    manager: unknown,
    config: Record<string, unknown>
  ) => WdkLike
  registerProtocol: (
    network: string,
    name: string,
    protocol: unknown,
    config: Record<string, unknown>
  ) => WdkLike
}

type WdkConstructor = new (seedPhrase: string) => WdkLike
type SponsoredSmartWalletConfig = {
  chainId: number
  provider: string
  bundlerUrl: string
  entryPointAddress: string
  safeModulesVersion: string
  paymasterUrl: string
  isSponsored: true
}

let wdkInstance: WdkLike | null = null

function getPersistedSeedPhrase() {
  if (typeof window === 'undefined') {
    return null
  }

  const storeSeedPhrase = useWalletStore.getState().seedPhrase
  if (storeSeedPhrase) {
    return storeSeedPhrase
  }

  try {
    const rawPersistedWallet = window.localStorage.getItem('wdk-wallet')
    if (!rawPersistedWallet) {
      return null
    }

    const parsedPersistedWallet = JSON.parse(rawPersistedWallet) as {
      state?: {
        seedPhrase?: string | null
      }
    }

    return parsedPersistedWallet.state?.seedPhrase ?? null
  } catch {
    return null
  }
}

function getChainId() {
  return Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? '11155111')
}

function getEntryPointAddress() {
  return '0x0000000071727De22E5E9d8BAf0edAc6f37da032'
}

function getSafeModulesVersion() {
  return '0.3.0'
}

function getBundlerUrl() {
  const bundlerUrl = process.env.NEXT_PUBLIC_BUNDLER_URL

  if (!bundlerUrl) {
    throw new Error('Missing NEXT_PUBLIC_BUNDLER_URL.')
  }

  return bundlerUrl
}

function getRuntimeSeedPhrase() {
  const persistedSeedPhrase = getPersistedSeedPhrase()

  if (!persistedSeedPhrase) {
    throw new Error('WDK not initialized. Create or import a wallet first.')
  }

  return persistedSeedPhrase
}

function getOwnerDerivationPath(index = 0) {
  return `m/44'/60'/0'/0/${index}`
}

function getOwnerWalletConfig() {
  return {
    provider: getSepoliaRpcUrl(),
  }
}

function getSmartWalletConfig() {
  const bundlerUrl = getBundlerUrl()

  return {
    chainId: getChainId(),
    provider: getSepoliaRpcUrl(),
    bundlerUrl,
    entryPointAddress: getEntryPointAddress(),
    safeModulesVersion: getSafeModulesVersion(),
    paymasterUrl: bundlerUrl,
    isSponsored: true as const,
  } satisfies SponsoredSmartWalletConfig
}

export function initWDK(seedPhrase: string) {
  const rpcUrl = getSepoliaRpcUrl()
  const bundlerUrl = getBundlerUrl()
  const chainId = getChainId()

  if (!rpcUrl) {
    throw new Error(
      'Missing NEXT_PUBLIC_SEPOLIA_RPC_URL.'
    )
  }

  const WdkManager = WDK as unknown as WdkConstructor

  const instance = new WdkManager(seedPhrase)
    .registerWallet('sepolia', WalletManagerEvm as unknown, {
      provider: rpcUrl,
    })
    .registerWallet('sepolia-aa', WalletManagerEvmErc4337 as unknown, {
      chainId,
      provider: rpcUrl,
      bundlerUrl,
      entryPointAddress: getEntryPointAddress(),
      safeModulesVersion: getSafeModulesVersion(),
      paymasterUrl: bundlerUrl,
      isSponsored: true,
    })
    .registerProtocol('sepolia', 'swap-velora', VeloraSwap as unknown, {
      provider: rpcUrl,
    })

  wdkInstance = instance
  return wdkInstance
}

export function ensureWDKInitialized() {
  if (wdkInstance) {
    return wdkInstance
  }

  return initWDK(getRuntimeSeedPhrase())
}

export function getWDK() {
  return ensureWDKInitialized()
}

export function isWDKInitialized() {
  return wdkInstance !== null
}

export async function getOwnerWalletAccount(index = 0) {
  const manager = new (WalletManagerEvm as typeof WalletManagerEvm)(
    getRuntimeSeedPhrase(),
    getOwnerWalletConfig()
  )

  return await manager.getAccount(index)
}

export async function getSmartWalletAccount(index = 0) {
  const manager = new (WalletManagerEvmErc4337 as typeof WalletManagerEvmErc4337)(
    getRuntimeSeedPhrase(),
    getSmartWalletConfig()
  )

  return await manager.getAccount(index)
}

export function getOwnerWalletSigner(index = 0) {
  const provider = new JsonRpcProvider(getSepoliaRpcUrl())
  return HDNodeWallet
    .fromPhrase(getRuntimeSeedPhrase(), undefined, getOwnerDerivationPath(index))
    .connect(provider)
}
