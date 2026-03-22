# WDK Chat Payment Agent

Real-time chat app for private Sepolia USDT payments triggered by mentioning `@kinetic`.

## Stack

- Next.js App Router with TypeScript
- Tailwind CSS v4
- Convex for realtime rooms and messages
- WDK for wallet, smart account, and swap flows
- OpenRouter with `openai/gpt-4.1-mini`
- Zama `@zama-fhe/relayer-sdk` for encrypted transfer amounts

## Setup

1. Copy `.env.example` to `.env.local` and fill in the Convex, RPC, OpenRouter, WDK indexer, and Zama values.
2. Install dependencies with `npm install`.
3. Start Convex with `npx convex dev` so the `convex/_generated` files are created.
4. Run the app with `npm run dev`.

## Notes

- `send_payment` is gated behind an explicit confirmation modal in the UI.
- The WDK indexer API key stays server-side through `/app/api/tx-history/route.ts`.
- The current payment flow assumes whole-number USDT amounts for the encrypted transfer payload. If your confidential token contract expects base units, adjust the amount encoding in [lib/zama/encrypt.ts](/Users/akash/wdk-fhe/lib/zama/encrypt.ts) and [lib/wdk/transaction.ts](/Users/akash/wdk-fhe/lib/wdk/transaction.ts).
- On March 21, 2026, `@tetherto/wdk-mcp-toolkit` returned `404 Not Found` from the npm registry during validation, so this repo pins it from GitHub instead of `npmjs.org`.
- On March 22, 2026, the Zama browser integration was updated to `@zama-fhe/relayer-sdk` with the public Sepolia relayer and contract addresses.
- WDK and fhEVM package APIs may still need light adaptation after `npm install`, depending on the exact beta versions resolved in your environment.
