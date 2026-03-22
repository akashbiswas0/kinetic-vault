"use client";

import { Doc } from "@/convex/_generated/dataModel";
import type { PaymentExecutionTarget } from "@/store/agentStore";

import { PendingPaymentCard } from "./PendingPaymentCard";

type AgentChatMessage = Doc<"messages">;

export function AgentMessage({
  message,
  pendingPayment,
}: {
  message: AgentChatMessage;
  pendingPayment?: {
    amount: number;
    to: string;
    privacyMode: "normal" | "private";
    executionTarget?: PaymentExecutionTarget;
    quoteMessage?: string;
    balanceSummary?: {
      eth: string;
      usdt: string;
    };
    isSubmitting: boolean;
    onCancel: () => void;
    onConfirm: () => void;
  } | null;
}) {
  const isThinking = message.type === "agent_thinking";
  const isPending = message.type === "tx_pending";
  const isConfirmed = message.type === "tx_confirmed";

  return (
    <div className="flex flex-col items-start space-y-2 mb-2">
      <div className="flex items-center gap-2 mb-1">
        <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
          <span className="material-symbols-outlined text-[14px] text-primary" style={{fontVariationSettings: "'FILL' 1"}}>smart_toy</span>
        </div>
        <span className="text-[10px] text-primary font-label uppercase tracking-widest font-bold">
          wdkagent
        </span>
        {isThinking ? (
          <span className="ml-auto flex gap-1 items-center">
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/50"
                style={{ animationDelay: `${dot * 0.12}s` }}
              />
            ))}
          </span>
        ) : null}
      </div>

      {(isThinking || (!pendingPayment && message.content)) ? (
        <div className="max-w-[85%] rounded-[1.5rem] rounded-tl-none border border-outline-variant/10 bg-surface-container-low px-5 py-3 text-sm shadow-lg text-on-surface">
          {isThinking ? (
            <p className="text-on-surface-variant font-body animate-pulse">
              Reasoning through the payment flow...
            </p>
          ) : (
            <p className="whitespace-pre-wrap leading-relaxed font-body">
              {message.content}
            </p>
          )}

          {isPending ? (
            <div className="mt-3 rounded-xl border border-secondary/20 bg-secondary/10 px-3 py-2 text-[11px] text-secondary font-body">
              {message.txAmountHidden
                ? "Private transaction steps are being submitted now..."
                : "Normal transaction is being submitted..."}
            </div>
          ) : null}

          {isConfirmed && message.txHash ? (
            <div className="mt-3 rounded-xl border border-primary/20 bg-primary/10 p-4 text-xs">
              <p className="font-headline font-bold text-primary mb-2 text-sm">
                {message.txAmountHidden
                  ? "Confidential Payment Confirmed"
                  : "Payment Confirmed"}
              </p>
              {message.txTo ? (
                <p className="text-on-surface-variant font-body">
                  To:{" "}
                  <span className="font-mono text-on-surface">
                    {message.txTo.slice(0, 8)}...{message.txTo.slice(-6)}
                  </span>
                </p>
              ) : null}
              {message.txAmountHidden ? (
                <>
                  <p className="mt-1 text-on-surface-variant font-body">
                    Amount: <span className="text-primary/80">hidden on-chain</span>
                  </p>
                  <p className="mt-2 text-[10px] text-primary/70 uppercase tracking-widest font-label font-bold">
                    Recipient received cUSDT
                  </p>
                </>
              ) : null}
              <a
                href={`https://sepolia.etherscan.io/tx/${message.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 flex items-center gap-1 text-[11px] font-label font-bold tracking-widest uppercase text-secondary hover:text-secondary-fixed transition-colors"
              >
                View on Etherscan
                <span className="material-symbols-outlined text-[10px]">open_in_new</span>
              </a>
            </div>
          ) : null}
        </div>
      ) : null}

      {pendingPayment ? (
        <PendingPaymentCard
          amount={pendingPayment!.amount}
          to={pendingPayment!.to}
          privacyMode={pendingPayment!.privacyMode}
          executionTarget={pendingPayment!.executionTarget}
          quoteMessage={pendingPayment!.quoteMessage}
          balanceSummary={pendingPayment!.balanceSummary}
          isSubmitting={pendingPayment!.isSubmitting}
          onCancel={pendingPayment!.onCancel}
          onConfirm={pendingPayment!.onConfirm}
        />
      ) : null}
    </div>
  );
}
