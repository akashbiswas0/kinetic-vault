"use client";

import type { PaymentExecutionTarget } from "@/store/agentStore";

interface PendingPaymentCardProps {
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
}

export function PendingPaymentCard({
  amount,
  to,
  privacyMode,
  quoteMessage,
  balanceSummary,
  isSubmitting,
  onCancel,
  onConfirm,
}: PendingPaymentCardProps) {
  return (
    <div className="glass-panel w-full sm:max-w-[320px] p-6 rounded-[1.5rem] rounded-tl-none border border-outline-variant/10 shadow-2xl">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h3 className="font-headline text-lg font-bold text-on-surface mb-1">
            Transaction Request
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            {privacyMode === "private"
              ? `Ready to wrap & send ${amount} cUSDT privately? Confirm to proceed.`
              : `Ready to send ${amount} USDT? Confirm to proceed.`}
          </p>
        </div>
        <div className="w-12 h-12 rounded-xl bg-surface-container-highest flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-primary text-3xl">
            {privacyMode === "private" ? "shield_locked" : "shield_with_heart"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="bg-surface-container-low p-4 rounded-xl">
          <p className="text-[10px] text-on-surface-variant uppercase tracking-tighter mb-1 font-label font-bold">
            Asset
          </p>
          <p className="font-headline font-bold text-on-surface">
            {amount} {privacyMode === "private" ? "cUSDT" : "USDT"}
          </p>
        </div>
        <div className="bg-surface-container-low p-4 rounded-xl">
          <p className="text-[10px] text-on-surface-variant uppercase tracking-tighter mb-1 font-label font-bold">
            Network
          </p>
          <p className="font-headline font-bold text-secondary">Sepolia</p>
        </div>
        <div className="bg-surface-container-low p-4 rounded-xl col-span-2">
          <p className="text-[10px] text-on-surface-variant uppercase tracking-tighter mb-1 font-label font-bold">
            To Address
          </p>
          <p className="font-mono text-xs text-on-surface truncate">
            {to}
          </p>
        </div>
        {balanceSummary ? (
          <div className="bg-surface-container-low p-4 rounded-xl col-span-2">
            <p className="text-[10px] text-on-surface-variant uppercase tracking-tighter mb-1 font-label font-bold">
              Account Balances
            </p>
            <p className="font-headline font-medium text-xs text-on-surface">
              {balanceSummary.usdt} USDT • {balanceSummary.eth} ETH
            </p>
          </div>
        ) : null}
      </div>

      <p className="mb-6 text-[11px] leading-tight text-on-surface-variant/80 font-body">
        {quoteMessage ? (
          <span className="block mb-2 text-on-surface-variant italic">{quoteMessage}</span>
        ) : null}
        {privacyMode === "private"
          ? "Private mode: Wrap and sequential confidential transfer run on your owner wallet. Amount stays hidden on-chain."
          : "Normal mode: Standard on-chain USDT transfer from your owner wallet."}
      </p>

      <div className="flex gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSubmitting}
          className="flex-1 py-4 bg-gradient-to-br from-primary to-primary-container text-[#0a0f13] rounded-xl font-headline font-bold text-sm uppercase tracking-widest active:scale-95 transition-transform disabled:opacity-50 disabled:active:scale-100"
        >
          {isSubmitting ? "Sending..." : "Confirm"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="flex-1 py-4 bg-surface-variant/40 backdrop-blur text-on-surface border border-outline-variant/10 rounded-xl font-headline font-bold text-sm uppercase tracking-widest active:scale-95 transition-transform disabled:opacity-50 disabled:active:scale-100 hover:bg-surface-variant/60"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
