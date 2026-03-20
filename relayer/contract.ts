import { createWalletClient, createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { CONFIG } from "./config";

const account = privateKeyToAccount(CONFIG.relayerKey as `0x${string}`);

export const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(CONFIG.sepoliaRpc),
});

const walletClient = createWalletClient({
  account,
  chain: sepolia,
  transport: http(CONFIG.sepoliaRpc),
});

// Exact ABI from your deployed contract
const FINALIZE_ABI = [
  {
    name: "finalizeUnwrap",
    type: "function",
    inputs: [
      { name: "burntAmount", type: "bytes32" },
      { name: "burntAmountCleartext", type: "uint64" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

export async function callFinalizeUnwrap(
  burntAmount: string, // bytes32 — encrypted handle
  burntAmountCleartext: bigint, // uint64  — plain value from KMS
  decryptionProof: string, // bytes   — KMS proof
): Promise<void> {
  console.log(`  [Contract] Calling finalizeUnwrap...`);
  console.log(`    burntAmount:          ${burntAmount}`);
  console.log(`    burntAmountCleartext: ${burntAmountCleartext}`);
  console.log(`    decryptionProof:      ${decryptionProof.slice(0, 20)}...`);

  // Simulate first to catch revert before spending gas
  try {
    await publicClient.simulateContract({
      account: account.address,
      address: CONFIG.cusdtAddress as `0x${string}`,
      abi: FINALIZE_ABI,
      functionName: "finalizeUnwrap",
      args: [
        burntAmount as `0x${string}`,
        burntAmountCleartext,
        decryptionProof as `0x${string}`,
      ],
    });
  } catch (simErr: any) {
    console.error(`  [Contract] Simulation failed — will not send TX`);
    console.error(`  [Contract] Reason: ${simErr.message}`);
    return;
  }

  // Send the transaction
  const hash = await walletClient.writeContract({
    address: CONFIG.cusdtAddress as `0x${string}`,
    abi: FINALIZE_ABI,
    functionName: "finalizeUnwrap",
    args: [
      burntAmount as `0x${string}`,
      burntAmountCleartext,
      decryptionProof as `0x${string}`,
    ],
  });

  console.log(`  [Contract] TX sent: ${hash}`);
  console.log(
    `  [Contract] Etherscan: https://sepolia.etherscan.io/tx/${hash}`,
  );

  // Wait for confirmation
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`  [Contract] Confirmed in block ${receipt.blockNumber}`);
  console.log(`  [Contract] User USDT has been restored`);
}

export async function getRelayerBalance(): Promise<string> {
  const raw = await publicClient.getBalance({ address: account.address });
  return (Number(raw) / 1e18).toFixed(4);
}

export { account };
