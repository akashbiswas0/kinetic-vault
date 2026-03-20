import { CONFIG } from "./config";

export interface GatewayResult {
  burntAmountCleartext: bigint; // uint64 plain value
  decryptionProof: string; // bytes proof from KMS
}

// Normalize the Gateway response — field names vary across SDK versions
function parseGatewayResponse(data: any): GatewayResult {
  const cleartext =
    data.plaintext ??
    data.value ??
    data.result ??
    data.decryptedValue ??
    data.cleartext;

  const proof = data.proof ?? data.decryptionProof ?? data.kmsProof ?? "0x";

  if (cleartext === undefined) {
    throw new Error(
      `Gateway response missing cleartext: ${JSON.stringify(data)}`,
    );
  }

  return {
    burntAmountCleartext: BigInt(cleartext),
    decryptionProof: proof,
  };
}

export async function pollGateway(
  ctHandle: string,
  contractAddress: string,
  chainId: number = 11155111,
): Promise<GatewayResult | null> {
  console.log(`  [Gateway] Polling for handle: ${ctHandle}`);

  for (let i = 0; i < CONFIG.maxPolls; i++) {
    try {
      const res = await fetch(`${CONFIG.gatewayUrl}/decrypt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ctHandle,
          contractAddress,
          chainId,
        }),
      });

      // 202 — KMS still processing, retry
      if (res.status === 202) {
        console.log(
          `  [Gateway] [${i + 1}/${CONFIG.maxPolls}] Processing (202)...`,
        );
        await sleep(CONFIG.pollInterval);
        continue;
      }

      // 503 — Ciphertext not ready yet, retry
      if (res.status === 503) {
        console.log(
          `  [Gateway] [${i + 1}/${CONFIG.maxPolls}] Not ready (503)...`,
        );
        await sleep(CONFIG.pollInterval);
        continue;
      }

      // 429 — Rate limited
      if (res.status === 429) {
        console.log(`  [Gateway] Rate limited — waiting 30s...`);
        await sleep(30_000);
        continue;
      }

      // Non-OK response
      if (!res.ok) {
        const body = await res.text();
        console.error(`  [Gateway] Error ${res.status}: ${body}`);
        await sleep(CONFIG.pollInterval);
        continue;
      }

      // Success — parse and return
      const data = await res.json();
      const result = parseGatewayResponse(data);

      console.log(
        `  [Gateway] Resolved: cleartext=${result.burntAmountCleartext}`,
      );
      return result;
    } catch (err: any) {
      console.error(`  [Gateway] Network error: ${err.message}`);
      await sleep(CONFIG.pollInterval);
    }
  }

  console.error(`  [Gateway] Timed out after ${CONFIG.maxPolls} polls`);
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
