import * as dotenv from "dotenv";
dotenv.config();

function required(key: string): string {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
}

export const CONFIG = {
  relayerKey: required("RELAYER_PRIVATE_KEY"),
  sepoliaRpc:
    process.env.SEPOLIA_RPC_URL ??
    "https://ethereum-sepolia-rpc.publicnode.com",
  gatewayUrl:
    process.env.ZAMA_GATEWAY_URL ?? "https://relayer.testnet.zama.cloud",
  cusdtAddress:
    process.env.CUSDT_ADDRESS ?? "0x358ef9Acb08De6957394Ff5b8e3BBB387B7B7854",

  // Timing
  waitBeforePoll: 15_000, // wait 15s before first Gateway poll (KMS needs time)
  pollInterval: 5_000, // poll every 5s
  maxPolls: 24, // 24 × 5s = 2 min max wait
  historyBlocks: 200, // scan last 200 blocks for missed events on startup
} as const;
