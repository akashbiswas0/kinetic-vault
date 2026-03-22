"use client";

import { useEffect } from "react";

import {
  ensureWDKInitialized,
  initWDK,
  isWDKInitialized,
} from "@/lib/wdk/client";
import { getBalances } from "@/lib/wdk/wallet";
import { useWalletStore } from "@/store/walletStore";

let refreshStatus: {
  inFlight: Promise<any> | null;
  lastRateLimitTime: number;
  rateLimitBackoffMs: number;
  pendingRetryCount: number;
  pendingRetryTimer: ReturnType<typeof setTimeout> | null;
} = {
  inFlight: null,
  lastRateLimitTime: 0,
  rateLimitBackoffMs: 5000,
  pendingRetryCount: 0,
  pendingRetryTimer: null,
};

export function useWallet() {
  const seedPhrase = useWalletStore((state) => state.seedPhrase);
  const address = useWalletStore((state) => state.address);
  const balances = useWalletStore((state) => state.balances);
  const hydrated = useWalletStore((state) => state.hydrated);
  const setBalances = useWalletStore((state) => state.setBalances);

  async function refreshBalances() {
    if (!address || !seedPhrase) {
      return;
    }

    if (refreshStatus.inFlight) {
      return await refreshStatus.inFlight;
    }

    const now = Date.now();
    if (
      now <
      refreshStatus.lastRateLimitTime + refreshStatus.rateLimitBackoffMs
    ) {
      console.debug("[useWallet] Rate limit backoff active, skipping refresh.");
      return;
    }

    refreshStatus.inFlight = (async () => {
      try {
        const nextBalances = await getBalances("owner");
        setBalances(nextBalances);
        // Reset backoff on success
        refreshStatus.rateLimitBackoffMs = 5000;

        if (nextBalances?.cusdtPending) {
          const retryDelays = [3000, 6000, 12000, 20000, 30000];
          if (
            !refreshStatus.pendingRetryTimer &&
            refreshStatus.pendingRetryCount < retryDelays.length
          ) {
            const delay = retryDelays[refreshStatus.pendingRetryCount] ?? 30000;
            refreshStatus.pendingRetryCount += 1;
            refreshStatus.pendingRetryTimer = setTimeout(() => {
              refreshStatus.pendingRetryTimer = null;
              void refreshBalances();
            }, delay);
          }
        } else {
          refreshStatus.pendingRetryCount = 0;
          if (refreshStatus.pendingRetryTimer) {
            clearTimeout(refreshStatus.pendingRetryTimer);
            refreshStatus.pendingRetryTimer = null;
          }
        }

        return nextBalances;
      } catch (e) {
        const errorMsg = e instanceof Error ? e.message : String(e);
        const isReadinessDelay =
          errorMsg.includes("503") ||
          errorMsg.includes("not ready") ||
          errorMsg.includes("readiness_check_timed_out") ||
          errorMsg.includes("gateway");
        if (
          errorMsg.includes("429") ||
          errorMsg.includes("Too Many Requests") ||
          errorMsg.includes("rate_limited")
        ) {
          console.warn(
            `[useWallet] Relayer rate limited. Backing off for ${refreshStatus.rateLimitBackoffMs / 1000}s.`,
          );
          refreshStatus.lastRateLimitTime = Date.now();
          refreshStatus.rateLimitBackoffMs = Math.min(
            refreshStatus.rateLimitBackoffMs * 2,
            120_000,
          );
        } else if (isReadinessDelay) {
          console.warn("[useWallet] Decrypt readiness pending. Retrying soon.");
          refreshStatus.lastRateLimitTime = Date.now();
          refreshStatus.rateLimitBackoffMs = 3000;
        } else {
          console.error("[useWallet] Failed to refresh balances:", e);
        }
        return null;
      } finally {
        refreshStatus.inFlight = null;
      }
    })();

    return await refreshStatus.inFlight;
  }

  useEffect(() => {
    if (seedPhrase && !isWDKInitialized()) {
      initWDK(seedPhrase);
    }
  }, [seedPhrase]);

  useEffect(() => {
    if (hydrated && seedPhrase && !isWDKInitialized()) {
      ensureWDKInitialized();
    }
  }, [hydrated, seedPhrase]);

  useEffect(() => {
    let isActive = true;
    if (address && seedPhrase) {
      const fetchBalances = async () => {
        await refreshBalances();
        if (!isActive) {
          return;
        }
      };
      void fetchBalances();
      const interval = setInterval(fetchBalances, 60000);
      return () => {
        isActive = false;
        clearInterval(interval);
        if (refreshStatus.pendingRetryTimer) {
          clearTimeout(refreshStatus.pendingRetryTimer);
          refreshStatus.pendingRetryTimer = null;
        }
      };
    }
  }, [address, seedPhrase, setBalances]);

  return {
    address,
    balances,
    refreshBalances,
    hydrated,
    isReady: Boolean(seedPhrase && address),
  };
}
