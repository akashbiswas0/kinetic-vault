"use client";

import { Doc } from "@/convex/_generated/dataModel";
import type { PaymentExecutionTarget } from "@/store/agentStore";
import { useWalletStore } from "@/store/walletStore";

import { AgentMessage } from "./AgentMessage";

type ChatMessage = Doc<"messages">;

export function MessageBubble({
  message,
  pendingPayment,
}: {
  message: ChatMessage;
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
  const address = useWalletStore((state) => state.address);
  const isOwn = message.senderAddress === address;
  const isAgent =
    message.senderAddress === "agent" ||
    message.type === "agent_thinking" ||
    message.type === "agent_response" ||
    message.type === "tx_confirmed" ||
    message.type === "tx_pending";

  if (isAgent) {
    return <AgentMessage message={message} pendingPayment={pendingPayment} />;
  }

  return (
    <div className={`flex flex-col ${isOwn ? "items-end" : "items-start"} space-y-1`}>
      <div
        className={`max-w-[85%] px-5 py-3 rounded-2xl shadow-lg sm:max-w-md ${
          isOwn
            ? "rounded-tr-none bg-secondary-container text-on-secondary-container"
            : "rounded-tl-none border border-outline-variant/10 bg-surface-container-low text-on-surface"
        }`}
      >
        {!isOwn ? (
          <p className="mb-2 font-mono text-[10px] uppercase tracking-widest text-on-surface-variant">
            {message.senderAddress.slice(0, 8)}...
            {message.senderAddress.slice(-6)}
          </p>
        ) : null}

        <p className="break-words whitespace-pre-wrap leading-relaxed font-body text-sm sm:text-base">
          {message.content.split(/(@kinetic)/gi).map((part, index) => 
            part.toLowerCase() === '@kinetic' ? <span key={index} className="text-primary font-bold">{part}</span> : part
          )}
        </p>
      </div>
      <span className="text-[10px] text-on-surface-variant font-label uppercase">
        {new Date(message.createdAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </span>
    </div>
  );
}
