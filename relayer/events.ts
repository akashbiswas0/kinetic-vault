import { parseAbiItem } from "viem";
import { publicClient } from "./contract";
import { CONFIG } from "./config";

// Event emitted by your contract when unwrap() is called
// Confirm the exact event signature on Etherscan:
// https://sepolia.etherscan.io/address/0x358ef9Ac...#events
export const UNWRAP_EVENT = parseAbiItem(
  "event UnwrapRequested(bytes32 indexed ctHandle, address indexed user)",
);

export interface UnwrapEvent {
  ctHandle: string;
  user: string;
  txHash: string;
  block: bigint;
}

// Fetch historical events — catches any missed during downtime
export async function getHistoricalUnwrapEvents(): Promise<UnwrapEvent[]> {
  try {
    const latestBlock = await publicClient.getBlockNumber();
    const fromBlock =
      latestBlock > BigInt(CONFIG.historyBlocks)
        ? latestBlock - BigInt(CONFIG.historyBlocks)
        : 0n;

    const logs = await publicClient.getLogs({
      address: CONFIG.cusdtAddress as `0x${string}`,
      event: UNWRAP_EVENT,
      fromBlock,
      toBlock: latestBlock,
    });

    return logs.map((log) => ({
      ctHandle: (log.args as any).ctHandle as string,
      user: (log.args as any).user as string,
      txHash: log.transactionHash ?? "",
      block: log.blockNumber ?? 0n,
    }));
  } catch (err: any) {
    console.warn(`[Events] Could not fetch historical events: ${err.message}`);
    return [];
  }
}

// Watch for new events in real-time
export function watchUnwrapEvents(onEvent: (event: UnwrapEvent) => void): void {
  let lastScannedBlock: bigint | null = null;
  let isPolling = false;

  const pollLogs = async (): Promise<void> => {
    if (isPolling) return;
    isPolling = true;

    try {
      const latestBlock = await publicClient.getBlockNumber();
      const fromBlock =
        lastScannedBlock === null
          ? latestBlock > 0n
            ? latestBlock - 1n
            : 0n
          : lastScannedBlock + 1n;

      if (fromBlock <= latestBlock) {
        const logs = await publicClient.getLogs({
          address: CONFIG.cusdtAddress as `0x${string}`,
          event: UNWRAP_EVENT,
          fromBlock,
          toBlock: latestBlock,
        });

        for (const log of logs) {
          onEvent({
            ctHandle: (log.args as any).ctHandle as string,
            user: (log.args as any).user as string,
            txHash: log.transactionHash ?? "",
            block: log.blockNumber ?? 0n,
          });
        }
      }

      lastScannedBlock = latestBlock;
    } catch (err: any) {
      console.error(`[Events] Watch error: ${err.message}`);
    } finally {
      isPolling = false;
    }
  };

  void pollLogs();
  setInterval(() => {
    void pollLogs();
  }, CONFIG.pollInterval);
}
