"use client";

import { useState } from "react";

type RetryDecryptButtonProps = {
  onRetry: () => Promise<void>;
};

export function RetryDecryptButton({ onRetry }: RetryDecryptButtonProps) {
  const [isRetrying, setIsRetrying] = useState(false);

  async function handleRetry() {
    if (isRetrying) {
      return;
    }

    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleRetry()}
      disabled={isRetrying}
      className="mt-2 text-xs text-amber-100 underline underline-offset-2 transition hover:text-amber-50 disabled:opacity-50"
    >
      {isRetrying ? "Retrying..." : "Retry now"}
    </button>
  );
}
