import { CONFIG } from "./config";
import { pollGateway } from "./gateway";
import { callFinalizeUnwrap, getRelayerBalance, account } from "./contract";
import {
  getHistoricalUnwrapEvents,
  watchUnwrapEvents,
  UnwrapEvent,
} from "./events";

// Track processed events to avoid double-processing
const processed = new Set<string>();

async function handleUnwrapEvent(event: UnwrapEvent): Promise<void> {
  // Deduplicate — same ctHandle could appear in history + live watch
  const key = `${event.ctHandle}-${event.txHash}`;
  if (processed.has(key)) return;
  processed.add(key);

  console.log(`\n${"═".repeat(55)}`);
  console.log(`[UNWRAP DETECTED]`);
  console.log(`  User:     ${event.user}`);
  console.log(`  ctHandle: ${event.ctHandle}`);
  console.log(`  TX:       ${event.txHash}`);
  console.log(`  Block:    ${event.block}`);
  console.log(`${"═".repeat(55)}`);

  // Wait for KMS to start processing before first poll
  console.log(
    `\n  Waiting ${CONFIG.waitBeforePoll / 1000}s for KMS to process...`,
  );
  await new Promise((r) => setTimeout(r, CONFIG.waitBeforePoll));

  // Poll Gateway until KMS proof is ready
  const result = await pollGateway(event.ctHandle, CONFIG.cusdtAddress);

  if (!result) {
    console.error(`  FAILED: Could not get KMS proof for ${event.ctHandle}`);
    console.error(
      `  User's USDT remains locked. Manual intervention required.`,
    );
    // Remove from processed so it can be retried
    processed.delete(key);
    return;
  }

  // Call finalizeUnwrap with the KMS proof
  await callFinalizeUnwrap(
    event.ctHandle,
    result.burntAmountCleartext,
    result.decryptionProof,
  );

  console.log(`\n  USDT restored to user ${event.user}`);
}

async function main(): Promise<void> {
  console.log(`\n${"═".repeat(55)}`);
  console.log(`  ConfidentialUSDT Relayer`);
  console.log(`${"═".repeat(55)}`);
  console.log(`  Contract:  ${CONFIG.cusdtAddress}`);
  console.log(`  Relayer:   ${account.address}`);
  console.log(`  Gateway:   ${CONFIG.gatewayUrl}`);

  const balance = await getRelayerBalance();
  console.log(`  ETH bal:   ${balance} ETH`);

  if (parseFloat(balance) < 0.01) {
    console.warn(`\n  WARNING: Low ETH balance!`);
    console.warn(`  Get Sepolia ETH: https://sepoliafaucet.com`);
    console.warn(`  Send to: ${account.address}`);
  }

  console.log(`${"═".repeat(55)}\n`);

  // Catch any unwrap events missed while relayer was offline
  console.log(
    `[Startup] Scanning last ${CONFIG.historyBlocks} blocks for missed events...`,
  );
  const historical = await getHistoricalUnwrapEvents();

  if (historical.length > 0) {
    console.log(
      `[Startup] Found ${historical.length} historical event(s) — processing...`,
    );
    for (const event of historical) {
      await handleUnwrapEvent(event);
    }
  } else {
    console.log(`[Startup] No historical events found.`);
  }

  // Start watching for real-time events
  console.log(`\n[Relayer] Watching for new UnwrapRequested events...\n`);

  watchUnwrapEvents((event) => {
    // Handle without blocking the event loop
    handleUnwrapEvent(event).catch((err) => {
      console.error(`[Relayer] Unhandled error for ${event.ctHandle}:`, err);
    });
  });

  // Keep process alive
  process.on("SIGINT", () => {
    console.log("\n[Relayer] Shutting down...");
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("[Relayer] Fatal error:", err);
  process.exit(1);
});
