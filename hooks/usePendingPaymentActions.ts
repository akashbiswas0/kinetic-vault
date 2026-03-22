"use client";

import { useState } from "react";
import { useMutation } from "convex/react";

import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useAgent } from "@/hooks/useAgent";
import type { PaymentExecutionTarget } from "@/store/agentStore";

async function loadTransactionFns() {
  return await import("@/lib/wdk/transaction");
}

async function debugLog(event: string, details: Record<string, unknown>) {
  try {
    await fetch("/api/debug", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event,
        details,
        at: new Date().toISOString(),
      }),
    });
  } catch {
    // Best-effort logging only.
  }
}

export function usePendingPaymentActions(roomId: string) {
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const { pendingTx, addToHistory, setPendingTx } = useAgent(roomId);
  const sendMessage = useMutation(api.messages.sendMessage);
  const updateMessage = useMutation(api.messages.updateMessage);

  async function handleConfirmPayment(
    txOverride?: {
      roomId: string;
      to: string;
      amount: number;
      privacyMode: "normal" | "private";
      executionTarget?: PaymentExecutionTarget;
      quoteMessage?: string;
      balanceSummary?: {
        eth: string;
        usdt: string;
      };
    } | null,
  ) {
    const currentTx = txOverride ?? pendingTx;

    if (!currentTx) {
      return;
    }

    let executionTarget: PaymentExecutionTarget = "owner_wallet";
    if (currentTx.privacyMode === "private") {
      if (currentTx.executionTarget) {
        executionTarget = currentTx.executionTarget;
      } else {
        const { resolvePrivateExecutionTarget } = await loadTransactionFns();
        const resolution = await resolvePrivateExecutionTarget(
          currentTx.amount,
        );
        executionTarget = resolution.executionTarget ?? "owner_wallet";
      }
    }

    setIsSubmittingPayment(true);
    await debugLog("payment_confirm_clicked", {
      roomId,
      to: currentTx.to,
      amount: currentTx.amount,
      privacyMode: currentTx.privacyMode,
      executionTarget,
      balances: currentTx.balanceSummary ?? null,
      source: txOverride ? "inferred_message" : "pending_state",
    });
    await debugLog("payment_submit_plan", {
      roomId,
      mode: currentTx.privacyMode,
      steps:
        currentTx.privacyMode === "private"
          ? [
              "approve_reset_if_needed",
              "approve_usdt_if_needed",
              "wrap_usdt",
              "confidential_transfer",
            ]
          : ["erc20_transfer"],
      executionTarget,
      to: currentTx.to,
      amount: currentTx.amount,
    });

    const pendingMessageId = await sendMessage({
      roomId: roomId as Id<"rooms">,
      senderAddress: "agent",
      content:
        currentTx.privacyMode === "private"
          ? `Wrapping ${currentTx.amount} USDT → cUSDT and transferring confidentially to ${currentTx.to.slice(0, 8)}...${currentTx.to.slice(-6)} from your owner wallet. Sequential approve, wrap, and transfer steps are being submitted now.`
          : `Submitting ${currentTx.amount} USDT to ${currentTx.to.slice(0, 8)}...${currentTx.to.slice(-6)} from your owner wallet.`,
      type: "tx_pending",
      txTo: currentTx.to,
      txAmountHidden: currentTx.privacyMode === "private",
    });

    try {
      const { sendPayment } = await loadTransactionFns();
      const toolResult = await sendPayment(
        currentTx.to,
        currentTx.amount,
        currentTx.privacyMode,
        executionTarget,
      );
      const successMessage =
        currentTx.privacyMode === "private"
          ? `Private payment executed. ${currentTx.amount} USDT wrapped and ${currentTx.amount} cUSDT transferred confidentially to ${currentTx.to}. The recipient received cUSDT (must unwrap to get USDT back). The amount is hidden on-chain and gas was paid by your owner wallet.`
          : `Payment executed. ${currentTx.amount} USDT sent to ${currentTx.to}. This was a normal on-chain transfer from your owner wallet.`;

      await updateMessage({
        messageId: pendingMessageId,
        content: successMessage,
        type: "tx_confirmed",
        txHash: toolResult.hash,
        txTo: currentTx.to,
        txAmountHidden: currentTx.privacyMode === "private",
      });

      addToHistory({
        role: "assistant",
        content: successMessage,
      });
      setPendingTx(null);

      await debugLog("payment_submitted", {
        roomId,
        to: currentTx.to,
        amount: currentTx.amount,
        privacyMode: currentTx.privacyMode,
        executionTarget,
        hash: toolResult.hash,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Payment failed while submitting.";

      await updateMessage({
        messageId: pendingMessageId,
        content: message,
        type: "agent_response",
        txTo: currentTx.to,
        txAmountHidden: currentTx.privacyMode === "private",
      });

      await debugLog("payment_submit_failed", {
        roomId,
        to: currentTx.to,
        amount: currentTx.amount,
        privacyMode: currentTx.privacyMode,
        executionTarget,
        message,
      });
    } finally {
      setIsSubmittingPayment(false);
    }
  }

  async function handleCancelPayment(
    txOverride?: {
      roomId: string;
      to: string;
      amount: number;
      privacyMode: "normal" | "private";
      executionTarget?: PaymentExecutionTarget;
      quoteMessage?: string;
      balanceSummary?: {
        eth: string;
        usdt: string;
      };
    } | null,
  ) {
    const currentTx = txOverride ?? pendingTx;

    if (!currentTx) {
      return;
    }

    const cancellationMessage =
      "Payment cancelled. I can re-quote it whenever you are ready.";

    await sendMessage({
      roomId: roomId as Id<"rooms">,
      senderAddress: "agent",
      content: cancellationMessage,
      type: "agent_response",
      txTo: currentTx.to,
      txAmountHidden: true,
    });

    addToHistory({
      role: "assistant",
      content: cancellationMessage,
    });
    setPendingTx(null);

    await debugLog("payment_cancelled", {
      roomId,
      to: currentTx.to,
      amount: currentTx.amount,
      privacyMode: currentTx.privacyMode,
      source: txOverride ? "inferred_message" : "pending_state",
    });
  }

  return {
    pendingTx,
    isSubmittingPayment,
    handleConfirmPayment,
    handleCancelPayment,
  };
}
