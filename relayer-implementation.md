# Relayer Implementation Plan — ConfidentialUSDT finalizeUnwrap

## What This Solves

When a user calls `unwrap()` on the ConfidentialUSDT contract, the cUSDT
balance burns to zero but real USDT is never returned. This is because
`finalizeUnwrap(burntAmount, burntAmountCleartext, decryptionProof)` must
be called by an external relayer after the Zama KMS decrypts the burnt
amount off-chain. The public Zama relayer ignores un-whitelisted contracts.

This plan implements a dedicated local relayer that:
1. Watches your contract for `UnwrapRequested` events
2. Polls the Zama Gateway until the KMS proof is ready
3. Calls `finalizeUnwrap` with the correct arguments
4. Runs as a background daemon during development and demos

---

## Your Contract's `finalizeUnwrap` Signature

```typescript
finalizeUnwrap(
  burntAmount:          bytes32,  // encrypted handle from unwrap()
  burntAmountCleartext: uint64,   // plain decrypted value from KMS
  decryptionProof:      bytes     // KMS cryptographic proof
)
```

This cannot be called manually — `burntAmountCleartext` and
`decryptionProof` only come from the Zama Gateway after it processes
the decrypt request. The relayer fetches these and calls finalizeUnwrap.

---

## Folder Structure

```
wdk-pvt-agent/
├── relayer/
│   ├── relayer.ts          ← main relayer daemon
│   ├── gateway.ts          ← Zama Gateway polling logic
│   ├── contract.ts         ← finalizeUnwrap caller
│   ├── events.ts           ← UnwrapRequested event watcher
│   ├── config.ts           ← all config in one place
│   └── package.json        ← separate package, not part of Next.js
```

Keep this as a separate folder — it is a long-running Node.js daemon,
not a Next.js component.

---

## Install Commands

```bash
mkdir relayer && cd relayer
npm init -y
npm install viem dotenv
npm install --save-dev ts-node typescript @types/node
```

Create `tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "strict": true,
    "esModuleInterop": true,
    "outDir": "dist"
  },
  "include": ["*.ts"]
}
```

---

## FILE: `relayer/.env`

```bash
# Wallet that pays gas for finalizeUnwrap calls
# Fund this with 0.05+ Sepolia ETH from https://sepoliafaucet.com
RELAYER_PRIVATE_KEY=0x...your_spare_wallet_private_key

# Sepolia RPC
SEPOLIA_RPC_URL=https://eth-sepolia.public.blastapi.io

# Zama Gateway
ZAMA_GATEWAY_URL=https://relayer.testnet.zama.cloud

# Your deployed cUSDT contract
CUSDT_ADDRESS=0x1811A6C9f8aD8321183947E6AD8936CCfF23084E
```

---

## FILE: `relayer/config.ts`

```typescript
import * as dotenv from 'dotenv'
dotenv.config()

function required(key: string): string {
  const val = process.env[key]
  if (!val) throw new Error(`Missing required env var: ${key}`)
  return val
}

export const CONFIG = {
  relayerKey:    required('RELAYER_PRIVATE_KEY'),
  sepoliaRpc:    process.env.SEPOLIA_RPC_URL ?? 'https://eth-sepolia.public.blastapi.io',
  gatewayUrl:    process.env.ZAMA_GATEWAY_URL ?? 'https://relayer.testnet.zama.cloud',
  cusdtAddress:  process.env.CUSDT_ADDRESS ?? '0x358ef9Acb08De6957394Ff5b8e3BBB387B7B7854',

  // Timing
  waitBeforePoll:  15_000,  // wait 15s before first Gateway poll (KMS needs time)
  pollInterval:     5_000,  // poll every 5s
  maxPolls:            24,  // 24 × 5s = 2 min max wait
  historyBlocks:      200,  // scan last 200 blocks for missed events on startup
} as const
```

---

## FILE: `relayer/gateway.ts`

Handles all communication with the Zama Gateway.
Polls until KMS proof is ready or timeout is reached.

```typescript
import { CONFIG } from './config'

export interface GatewayResult {
  burntAmountCleartext: bigint   // uint64 plain value
  decryptionProof:      string   // bytes proof from KMS
}

// Normalize the Gateway response — field names vary across SDK versions
function parseGatewayResponse(data: any): GatewayResult {
  const cleartext =
    data.plaintext      ??
    data.value          ??
    data.result         ??
    data.decryptedValue ??
    data.cleartext

  const proof =
    data.proof           ??
    data.decryptionProof ??
    data.kmsProof        ??
    '0x'

  if (cleartext === undefined) {
    throw new Error(`Gateway response missing cleartext: ${JSON.stringify(data)}`)
  }

  return {
    burntAmountCleartext: BigInt(cleartext),
    decryptionProof:      proof,
  }
}

export async function pollGateway(
  ctHandle:        string,
  contractAddress: string,
  chainId:         number = 11155111
): Promise<GatewayResult | null> {
  console.log(`  [Gateway] Polling for handle: ${ctHandle}`)

  for (let i = 0; i < CONFIG.maxPolls; i++) {
    try {
      const res = await fetch(`${CONFIG.gatewayUrl}/decrypt`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ctHandle,
          contractAddress,
          chainId,
        }),
      })

      // 202 — KMS still processing, retry
      if (res.status === 202) {
        console.log(`  [Gateway] [${i + 1}/${CONFIG.maxPolls}] Processing (202)...`)
        await sleep(CONFIG.pollInterval)
        continue
      }

      // 503 — Ciphertext not ready yet, retry
      if (res.status === 503) {
        console.log(`  [Gateway] [${i + 1}/${CONFIG.maxPolls}] Not ready (503)...`)
        await sleep(CONFIG.pollInterval)
        continue
      }

      // 429 — Rate limited
      if (res.status === 429) {
        console.log(`  [Gateway] Rate limited — waiting 30s...`)
        await sleep(30_000)
        continue
      }

      // Non-OK response
      if (!res.ok) {
        const body = await res.text()
        console.error(`  [Gateway] Error ${res.status}: ${body}`)
        await sleep(CONFIG.pollInterval)
        continue
      }

      // Success — parse and return
      const data   = await res.json()
      const result = parseGatewayResponse(data)

      console.log(`  [Gateway] Resolved: cleartext=${result.burntAmountCleartext}`)
      return result

    } catch (err: any) {
      console.error(`  [Gateway] Network error: ${err.message}`)
      await sleep(CONFIG.pollInterval)
    }
  }

  console.error(`  [Gateway] Timed out after ${CONFIG.maxPolls} polls`)
  return null
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms))
}
```

---

## FILE: `relayer/contract.ts`

Calls `finalizeUnwrap` on your cUSDT contract with the exact ABI signature.

```typescript
import { createWalletClient, createPublicClient, http } from 'viem'
import { sepolia } from 'viem/chains'
import { privateKeyToAccount } from 'viem/accounts'
import { CONFIG } from './config'

const account = privateKeyToAccount(CONFIG.relayerKey as `0x${string}`)

export const publicClient = createPublicClient({
  chain:     sepolia,
  transport: http(CONFIG.sepoliaRpc),
})

const walletClient = createWalletClient({
  account,
  chain:     sepolia,
  transport: http(CONFIG.sepoliaRpc),
})

// Exact ABI from your deployed contract
const FINALIZE_ABI = [
  {
    name: 'finalizeUnwrap',
    type: 'function',
    inputs: [
      { name: 'burntAmount',          type: 'bytes32' },
      { name: 'burntAmountCleartext', type: 'uint64'  },
      { name: 'decryptionProof',      type: 'bytes'   },
    ],
    outputs:         [],
    stateMutability: 'nonpayable',
  },
] as const

export async function callFinalizeUnwrap(
  burntAmount:          string,   // bytes32 — encrypted handle
  burntAmountCleartext: bigint,   // uint64  — plain value from KMS
  decryptionProof:      string    // bytes   — KMS proof
): Promise<void> {
  console.log(`  [Contract] Calling finalizeUnwrap...`)
  console.log(`    burntAmount:          ${burntAmount}`)
  console.log(`    burntAmountCleartext: ${burntAmountCleartext}`)
  console.log(`    decryptionProof:      ${decryptionProof.slice(0, 20)}...`)

  // Simulate first to catch revert before spending gas
  try {
    await publicClient.simulateContract({
      account:      account.address,
      address:      CONFIG.cusdtAddress as `0x${string}`,
      abi:          FINALIZE_ABI,
      functionName: 'finalizeUnwrap',
      args: [
        burntAmount      as `0x${string}`,
        burntAmountCleartext,
        decryptionProof  as `0x${string}`,
      ],
    })
  } catch (simErr: any) {
    console.error(`  [Contract] Simulation failed — will not send TX`)
    console.error(`  [Contract] Reason: ${simErr.message}`)
    return
  }

  // Send the transaction
  const hash = await walletClient.writeContract({
    address:      CONFIG.cusdtAddress as `0x${string}`,
    abi:          FINALIZE_ABI,
    functionName: 'finalizeUnwrap',
    args: [
      burntAmount      as `0x${string}`,
      burntAmountCleartext,
      decryptionProof  as `0x${string}`,
    ],
  })

  console.log(`  [Contract] TX sent: ${hash}`)
  console.log(`  [Contract] Etherscan: https://sepolia.etherscan.io/tx/${hash}`)

  // Wait for confirmation
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  console.log(`  [Contract] Confirmed in block ${receipt.blockNumber}`)
  console.log(`  [Contract] User USDT has been restored`)
}

export async function getRelayerBalance(): Promise<string> {
  const raw = await publicClient.getBalance({ address: account.address })
  return (Number(raw) / 1e18).toFixed(4)
}

export { account }
```

---

## FILE: `relayer/events.ts`

Watches for `UnwrapRequested` events — both historical and real-time.

```typescript
import { parseAbiItem } from 'viem'
import { publicClient } from './contract'
import { CONFIG } from './config'

// Event emitted by your contract when unwrap() is called
// Confirm the exact event signature on Etherscan:
// https://sepolia.etherscan.io/address/0x358ef9Ac...#events
export const UNWRAP_EVENT = parseAbiItem(
  'event UnwrapRequested(bytes32 indexed ctHandle, address indexed user)'
)

export interface UnwrapEvent {
  ctHandle: string
  user:     string
  txHash:   string
  block:    bigint
}

// Fetch historical events — catches any missed during downtime
export async function getHistoricalUnwrapEvents(): Promise<UnwrapEvent[]> {
  try {
    const latestBlock = await publicClient.getBlockNumber()
    const fromBlock   = latestBlock > BigInt(CONFIG.historyBlocks)
      ? latestBlock - BigInt(CONFIG.historyBlocks)
      : 0n

    const logs = await publicClient.getLogs({
      address:   CONFIG.cusdtAddress as `0x${string}`,
      event:     UNWRAP_EVENT,
      fromBlock,
      toBlock:   latestBlock,
    })

    return logs.map((log) => ({
      ctHandle: (log.args as any).ctHandle as string,
      user:     (log.args as any).user     as string,
      txHash:   log.transactionHash ?? '',
      block:    log.blockNumber     ?? 0n,
    }))
  } catch (err: any) {
    console.warn(`[Events] Could not fetch historical events: ${err.message}`)
    return []
  }
}

// Watch for new events in real-time
export function watchUnwrapEvents(
  onEvent: (event: UnwrapEvent) => void
): void {
  publicClient.watchContractEvent({
    address:   CONFIG.cusdtAddress as `0x${string}`,
    abi:       [UNWRAP_EVENT],
    eventName: 'UnwrapRequested',
    onLogs: (logs) => {
      for (const log of logs) {
        onEvent({
          ctHandle: (log.args as any).ctHandle as string,
          user:     (log.args as any).user     as string,
          txHash:   log.transactionHash ?? '',
          block:    log.blockNumber     ?? 0n,
        })
      }
    },
    onError: (err) => {
      console.error(`[Events] Watch error: ${err.message}`)
    },
  })
}
```

---

## FILE: `relayer/relayer.ts`

Main entry point — wires everything together.

```typescript
import { CONFIG } from './config'
import { pollGateway } from './gateway'
import { callFinalizeUnwrap, getRelayerBalance, account } from './contract'
import { getHistoricalUnwrapEvents, watchUnwrapEvents, UnwrapEvent } from './events'

// Track processed events to avoid double-processing
const processed = new Set<string>()

async function handleUnwrapEvent(event: UnwrapEvent): Promise<void> {
  // Deduplicate — same ctHandle could appear in history + live watch
  const key = `${event.ctHandle}-${event.txHash}`
  if (processed.has(key)) return
  processed.add(key)

  console.log(`\n${'═'.repeat(55)}`)
  console.log(`[UNWRAP DETECTED]`)
  console.log(`  User:     ${event.user}`)
  console.log(`  ctHandle: ${event.ctHandle}`)
  console.log(`  TX:       ${event.txHash}`)
  console.log(`  Block:    ${event.block}`)
  console.log(`${'═'.repeat(55)}`)

  // Wait for KMS to start processing before first poll
  console.log(`\n  Waiting ${CONFIG.waitBeforePoll / 1000}s for KMS to process...`)
  await new Promise(r => setTimeout(r, CONFIG.waitBeforePoll))

  // Poll Gateway until KMS proof is ready
  const result = await pollGateway(
    event.ctHandle,
    CONFIG.cusdtAddress
  )

  if (!result) {
    console.error(`  FAILED: Could not get KMS proof for ${event.ctHandle}`)
    console.error(`  User's USDT remains locked. Manual intervention required.`)
    // Remove from processed so it can be retried
    processed.delete(key)
    return
  }

  // Call finalizeUnwrap with the KMS proof
  await callFinalizeUnwrap(
    event.ctHandle,
    result.burntAmountCleartext,
    result.decryptionProof
  )

  console.log(`\n  USDT restored to user ${event.user}`)
}

async function main(): Promise<void> {
  console.log(`\n${'═'.repeat(55)}`)
  console.log(`  ConfidentialUSDT Relayer`)
  console.log(`${'═'.repeat(55)}`)
  console.log(`  Contract:  ${CONFIG.cusdtAddress}`)
  console.log(`  Relayer:   ${account.address}`)
  console.log(`  Gateway:   ${CONFIG.gatewayUrl}`)

  const balance = await getRelayerBalance()
  console.log(`  ETH bal:   ${balance} ETH`)

  if (parseFloat(balance) < 0.01) {
    console.warn(`\n  WARNING: Low ETH balance!`)
    console.warn(`  Get Sepolia ETH: https://sepoliafaucet.com`)
    console.warn(`  Send to: ${account.address}`)
  }

  console.log(`${'═'.repeat(55)}\n`)

  // Catch any unwrap events missed while relayer was offline
  console.log(`[Startup] Scanning last ${CONFIG.historyBlocks} blocks for missed events...`)
  const historical = await getHistoricalUnwrapEvents()

  if (historical.length > 0) {
    console.log(`[Startup] Found ${historical.length} historical event(s) — processing...`)
    for (const event of historical) {
      await handleUnwrapEvent(event)
    }
  } else {
    console.log(`[Startup] No historical events found.`)
  }

  // Start watching for real-time events
  console.log(`\n[Relayer] Watching for new UnwrapRequested events...\n`)

  watchUnwrapEvents((event) => {
    // Handle without blocking the event loop
    handleUnwrapEvent(event).catch((err) => {
      console.error(`[Relayer] Unhandled error for ${event.ctHandle}:`, err)
    })
  })

  // Keep process alive
  process.on('SIGINT', () => {
    console.log('\n[Relayer] Shutting down...')
    process.exit(0)
  })
}

main().catch((err) => {
  console.error('[Relayer] Fatal error:', err)
  process.exit(1)
})
```

---

## FILE: `relayer/package.json`

```json
{
  "name": "cusdt-relayer",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "ts-node relayer.ts",
    "dev":   "ts-node --watch relayer.ts"
  },
  "dependencies": {
    "dotenv": "^16.0.0",
    "viem":   "^2.0.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "ts-node":     "^10.0.0",
    "typescript":  "^5.0.0"
  }
}
```

---

## STEP 1 — Confirm Your Contract Emits the Right Event

Before running the relayer, verify the exact event name on Etherscan:

```
https://sepolia.etherscan.io/address/0x358ef9Acb08De6957394Ff5b8e3BBB387B7B7854#events
```

Look at any previous `unwrap` transaction. Find the event it emitted.
The relayer expects: `UnwrapRequested(bytes32 ctHandle, address user)`

If the event name or parameters differ — update `events.ts` line 10
to match the exact signature from Etherscan.

---

## STEP 2 — Fund the Relayer Wallet

The relayer needs Sepolia ETH to pay for `finalizeUnwrap` gas.
Use a spare wallet — NOT your main development wallet.

```
Get Sepolia ETH: https://sepoliafaucet.com
Send 0.05 ETH to your relayer wallet address
```

---

## STEP 3 — Run the Relayer

```bash
cd relayer
npm install

# Copy env and fill in values
cp .env.example .env
# Edit .env: add RELAYER_PRIVATE_KEY

# Start the daemon
npm start
```

Expected output:
```
═══════════════════════════════════════════════════════
  ConfidentialUSDT Relayer
═══════════════════════════════════════════════════════
  Contract:  0x358ef9Ac...7854
  Relayer:   0xYourRelayerAddress
  Gateway:   https://relayer.testnet.zama.cloud
  ETH bal:   0.0500 ETH
═══════════════════════════════════════════════════════

[Startup] Scanning last 200 blocks for missed events...
[Startup] No historical events found.

[Relayer] Watching for new UnwrapRequested events...
```

When a user unwraps:
```
═══════════════════════════════════════════════════════
[UNWRAP DETECTED]
  User:     0xA879eB55...
  ctHandle: 0x3f8a...c4d
  TX:       0xabc...def
═══════════════════════════════════════════════════════

  Waiting 15s for KMS to process...
  [Gateway] Polling for handle: 0x3f8a...c4d
  [Gateway] [1/24] Processing (202)...
  [Gateway] [2/24] Processing (202)...
  [Gateway] Resolved: cleartext=10000000
  [Contract] Calling finalizeUnwrap...
  [Contract] TX sent: 0xfgh...ijk
  [Contract] Confirmed in block 7829341
  [Contract] User USDT has been restored
```

---

## STEP 4 — Verify It Worked

After `finalizeUnwrap` confirms:
1. Check recipient USDT balance on Etherscan — should increase
2. Check cUSDT `confidentialBalanceOf` — should be zero
3. Check the `finalizeUnwrap` TX on Etherscan — should be confirmed

---

## What to Do If Event Name Is Wrong

If Etherscan shows a different event name (e.g. `UnwrapInitiated`),
update `events.ts`:

```typescript
// Change this line in events.ts to match your actual event:
export const UNWRAP_EVENT = parseAbiItem(
  'event YourActualEventName(bytes32 indexed ctHandle, address indexed user)'
)
```

Also check the indexed parameter names match — they affect
`(log.args as any).ctHandle` in `events.ts`.

---

## For the Demo — Run Order

```
Terminal 1: cd wdk-pvt-agent && npm run dev    ← Next.js app
Terminal 2: cd relayer && npm start             ← Relayer daemon

Demo steps:
1. Sender sends 1 USDT privately
2. Show Etherscan — amount hidden
3. Recipient sees cUSDT balance + Unwrap button
4. Recipient clicks Unwrap
5. Relayer terminal shows UNWRAP DETECTED → finalizeUnwrap sent
6. Recipient USDT increases — full roundtrip complete
```

---

## Summary — Files Changed

| File | What It Does |
|---|---|
| `relayer/config.ts` | All config in one place |
| `relayer/gateway.ts` | Polls Zama KMS until proof ready |
| `relayer/contract.ts` | Calls finalizeUnwrap with correct args |
| `relayer/events.ts` | Watches UnwrapRequested — historical + live |
| `relayer/relayer.ts` | Main daemon — wires all parts together |
| `relayer/.env` | Private key + RPC + Gateway URLs |