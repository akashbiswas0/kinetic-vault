import { createPublicClient, formatUnits, http } from "viem";
import { sepolia } from "viem/chains";

import { CUSDT_ABI, USDT_ABI } from "./abis";
import { getOwnerWalletSigner } from "./client";
import { getOwnerWalletAccount, getSmartWalletAccount } from "./client";
export type WalletBalanceTarget = "owner" | "smart";

type AccountLike = {
  getAddress: () => Promise<string>;
  getBalance: () => Promise<unknown>;
  getTokenBalances: (tokens: string[]) => Promise<Record<string, unknown>>;
};

type CusdtDecryptCacheEntry = {
  lastHandle: `0x${string}` | null;
  lastValue: number;
  nextAllowedAt: number;
  failureCount: number;
  pending: boolean;
  lastError: boolean;
  inFlight: Promise<number> | null;
};

const ZERO_HANDLE =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
const CUSDT_CACHE = new Map<string, CusdtDecryptCacheEntry>();

export function invalidateCusdtBalanceCache(userAddress?: string) {
  if (!userAddress) {
    CUSDT_CACHE.clear();
    return;
  }

  CUSDT_CACHE.delete(userAddress.toLowerCase());
}

async function getAccountForTarget(
  target: WalletBalanceTarget,
): Promise<AccountLike> {
  return target === "smart"
    ? ((await getSmartWalletAccount(0)) as unknown as AccountLike)
    : ((await getOwnerWalletAccount(0)) as unknown as AccountLike);
}

function normalizeBalance(value: unknown, decimals = 18) {
  if (typeof value === "bigint") {
    return formatUnits(value, decimals);
  }

  if (typeof value === "string") {
    try {
      return formatUnits(BigInt(value), decimals);
    } catch {
      return value;
    }
  }

  return "0";
}

export async function getWalletAddress(): Promise<string> {
  const account = await getOwnerWalletAccount(0);
  return (await account.getAddress()).toLowerCase();
}

export async function getSmartAccountAddress(): Promise<string> {
  const account = await getSmartWalletAccount(0);
  return (await account.getAddress()).toLowerCase();
}

export async function getCusdtBalance(userAddress: string): Promise<number> {
  if (typeof window === "undefined") {
    return 0;
  }

  const cusdtAddress = process.env.NEXT_PUBLIC_CUSDT_CONTRACT;
  if (!cusdtAddress) {
    return 0;
  }

  const { decryptMyBalance } = await import("@/lib/zama/encrypt");

  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? "/api/rpc"),
  });

  const handle = (await publicClient.readContract({
    address: cusdtAddress as `0x${string}`,
    abi: CUSDT_ABI,
    functionName: "confidentialBalanceOf",
    args: [userAddress as `0x${string}`],
  })) as `0x${string}`;

  const cacheKey = userAddress.toLowerCase();
  const existing =
    CUSDT_CACHE.get(cacheKey) ??
    ({
      lastHandle: null,
      lastValue: 0,
      nextAllowedAt: 0,
      failureCount: 0,
      pending: false,
      lastError: false,
      inFlight: null,
    } as CusdtDecryptCacheEntry);

  if (!handle || handle === ZERO_HANDLE) {
    CUSDT_CACHE.set(cacheKey, {
      ...existing,
      lastHandle: handle ?? null,
      lastValue: 0,
      nextAllowedAt: 0,
      failureCount: 0,
      pending: false,
      lastError: false,
      inFlight: null,
    });
    return 0;
  }

  const now = Date.now();
  const handleChanged = existing.lastHandle !== handle;

  if (existing.inFlight) {
    return await existing.inFlight;
  }

  if (!handleChanged && now < existing.nextAllowedAt) {
    return existing.lastValue;
  }

  if (!handleChanged && existing.failureCount === 0) {
    return existing.lastValue;
  }

  const decryptPromise = (async () => {
    try {
      const signer = getOwnerWalletSigner(0);
      const amount = await decryptMyBalance(
        handle,
        cusdtAddress,
        userAddress,
        signer,
      );
      CUSDT_CACHE.set(cacheKey, {
        lastHandle: handle,
        lastValue: amount,
        nextAllowedAt: Date.now() + 30_000,
        failureCount: 0,
        pending: false,
        lastError: false,
        inFlight: null,
      });
      return amount;
    } catch (error) {
      const previousFailures = existing.failureCount;
      const failureCount = previousFailures + 1;
      const errorMsg = error instanceof Error ? error.message : String(error);

      // Classify error: readiness is transient, others are potentially terminal
      const isReadinessDelay =
        errorMsg.includes("Ciphertext not ready") ||
        errorMsg.includes("readiness_check_timed_out") ||
        errorMsg.includes("gateway");
      const isRateLimit =
        errorMsg.includes("429") || errorMsg.includes("rate_limited");

      // Readiness errors use shorter backoff (3s base) than others (5s base)
      const baseBackoffMs = isReadinessDelay ? 3_000 : 5_000;
      const backoffMs = Math.min(
        baseBackoffMs * 2 ** Math.min(failureCount - 1, 6),
        15 * 60_000,
      );

      CUSDT_CACHE.set(cacheKey, {
        ...existing,
        lastHandle: handle,
        nextAllowedAt: Date.now() + backoffMs,
        failureCount,
        pending: isReadinessDelay || isRateLimit,
        lastError: !isReadinessDelay && !isRateLimit,
        inFlight: null,
      });

      console.error(
        `[getCusdtBalance] decrypt failed (readiness=${isReadinessDelay}):`,
        error,
      );
      return existing.lastValue;
    }
  })();

  CUSDT_CACHE.set(cacheKey, {
    ...existing,
    inFlight: decryptPromise,
  });

  return await decryptPromise;
}

export async function getBalances(
  target: WalletBalanceTarget = "owner",
): Promise<{
  eth: string;
  usdt: string;
  cusdt: string;
  cusdtPending: boolean;
  cusdtError: boolean;
}> {
  const account = await getAccountForTarget(target);
  const walletAddress = await account.getAddress();
  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? "/api/rpc"),
  });

  let ethBalance: unknown = 0n;
  try {
    ethBalance = await account.getBalance();
  } catch {
    ethBalance = await publicClient.getBalance({
      address: walletAddress as `0x${string}`,
    });
  }

  const usdtAddress = process.env.NEXT_PUBLIC_USDT_CONTRACT;
  if (!usdtAddress) {
    return {
      eth: normalizeBalance(ethBalance),
      usdt: "0",
      cusdt: "0",
      cusdtPending: false,
      cusdtError: false,
    };
  }

  // Fetch USDT and cUSDT in parallel, but allow each to fail independently
  let usdtRaw = 0n;
  let cusdtAmount = 0;
  let cusdtPending = false;
  let cusdtError = false;

  try {
    usdtRaw = await (async () => {
      try {
        const tokenBalances = await account.getTokenBalances([usdtAddress]);

        // Attempt lookup with exact key first, then normalized (lowercase) key
        let balance = tokenBalances?.[usdtAddress];
        if (balance === undefined || balance === null) {
          balance = tokenBalances?.[usdtAddress.toLowerCase()];
        }

        // If still not found, force fallback to balanceOf contract call
        if (balance === undefined || balance === null) {
          console.warn(
            `[getBalances] Token balance lookup for ${usdtAddress} failed, falling back to balanceOf`,
          );
          return (await publicClient.readContract({
            address: usdtAddress as `0x${string}`,
            abi: USDT_ABI,
            functionName: "balanceOf",
            args: [walletAddress as `0x${string}`],
          })) as bigint;
        }

        return balance as bigint;
      } catch {
        // On any error, fallback to direct balanceOf call
        return (await publicClient.readContract({
          address: usdtAddress as `0x${string}`,
          abi: USDT_ABI,
          functionName: "balanceOf",
          args: [walletAddress as `0x${string}`],
        })) as bigint;
      }
    })();
  } catch (error) {
    console.error("[getBalances] Failed to fetch USDT balance:", error);
    usdtRaw = 0n;
  }

  // Fetch cUSDT independently so balance updates even if this fails
  try {
    cusdtAmount = await getCusdtBalance(walletAddress);
    const cacheEntry = CUSDT_CACHE.get(walletAddress.toLowerCase());
    cusdtPending = Boolean(
      cacheEntry &&
      cacheEntry.lastHandle &&
      cacheEntry.lastHandle !== ZERO_HANDLE &&
      cacheEntry.pending,
    );
    cusdtError = Boolean(
      cacheEntry &&
      cacheEntry.lastHandle &&
      cacheEntry.lastHandle !== ZERO_HANDLE &&
      cacheEntry.lastError,
    );
  } catch (error) {
    console.error("[getBalances] Failed to fetch cUSDT balance:", error);
    cusdtAmount = 0;
    const cacheEntry = CUSDT_CACHE.get(walletAddress.toLowerCase());
    cusdtPending = Boolean(
      cacheEntry &&
      cacheEntry.lastHandle &&
      cacheEntry.lastHandle !== ZERO_HANDLE &&
      cacheEntry.pending,
    );
    cusdtError = Boolean(
      cacheEntry &&
      cacheEntry.lastHandle &&
      cacheEntry.lastHandle !== ZERO_HANDLE &&
      cacheEntry.lastError,
    );
  }

  return {
    eth: normalizeBalance(ethBalance),
    usdt: normalizeBalance(usdtRaw, 6),
    cusdt: cusdtAmount.toFixed(6),
    cusdtPending,
    cusdtError,
  };
}
