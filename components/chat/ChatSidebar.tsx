"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { RetryDecryptButton } from "@/components/chat/RetryDecryptButton";
import {
  getSmartAccountAddress,
  invalidateCusdtBalanceCache,
} from "@/lib/wdk/wallet";
import { useWallet } from "@/hooks/useWallet";
import { useSidebarStore } from "@/store/sidebarStore";

export function ChatSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { address, balances, refreshBalances } = useWallet();
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [isFundingOpen, setIsFundingOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [isSubmittingGroup, setIsSubmittingGroup] = useState(false);
  const [isUnwrapping, setIsUnwrapping] = useState(false);
  const [smartAccountAddress, setSmartAccountAddress] = useState<string | null>(
    null,
  );
  const [copiedField, setCopiedField] = useState<
    "owner" | "smart" | "token" | null
  >(null);

  const usdtContractAddress =
    process.env.NEXT_PUBLIC_USDT_CONTRACT ??
    "0xd077A400968890Eacc75cdc901F0356c943e4fDb";

  const rooms = useQuery(
    api.rooms.getRoomsForUser,
    address ? { address } : "skip",
  ) as Doc<"rooms">[] | undefined;
  const currentUser = useQuery(
    api.users.getUserByAddress,
    address ? { address } : "skip",
  ) as Doc<"users"> | null | undefined;
  const allUsers = useQuery(api.users.getAllUsers) as
    | Doc<"users">[]
    | undefined;
  const createDirectRoom = useMutation(api.rooms.createDirectRoom);
  const createGroupRoom = useMutation(api.rooms.createGroupRoom);

  const otherUsers = useMemo(
    () => allUsers?.filter((user) => user.address !== address) ?? [],
    [address, allUsers],
  );

  useEffect(() => {
    let isActive = true;

    async function loadSmartAccount() {
      if (!address) {
        setSmartAccountAddress(null);
        return;
      }

      try {
        const smartAddress = await getSmartAccountAddress();
        if (isActive) {
          setSmartAccountAddress(smartAddress);
        }
      } catch {
        if (isActive) {
          setSmartAccountAddress(null);
        }
      }
    }

    void loadSmartAccount();

    return () => {
      isActive = false;
    };
  }, [address]);

  async function startChat(otherAddress: string) {
    if (!address) {
      return;
    }

    const roomId = await createDirectRoom({
      memberA: address,
      memberB: otherAddress,
    });

    router.push(`/chat/${roomId}`);
  }

  function toggleMember(otherAddress: string) {
    setSelectedMembers((current) =>
      current.includes(otherAddress)
        ? current.filter((member) => member !== otherAddress)
        : [...current, otherAddress],
    );
  }

  async function handleCreateGroup() {
    if (!address || !groupName.trim() || isSubmittingGroup) {
      return;
    }

    setIsSubmittingGroup(true);

    try {
      const roomId = await createGroupRoom({
        name: groupName.trim(),
        members: [address, ...selectedMembers],
      });

      setGroupName("");
      setSelectedMembers([]);
      setIsCreatingGroup(false);
      router.push(`/chat/${roomId}`);
    } finally {
      setIsSubmittingGroup(false);
    }
  }

  async function copyValue(value: string, field: "owner" | "smart" | "token") {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setCopiedField(null);
    }
  }

  async function handleUnwrap(amount: number) {
    if (!address || isUnwrapping) {
      return;
    }

    setIsUnwrapping(true);
    try {
      const { unwrapCUSDT } = await import("@/lib/wdk/transaction");
      const result = await unwrapCUSDT(amount, address);
      console.log(
        "Unwrap tx submitted, waiting for confirmation:",
        result.hash,
      );

      // 1. Invalidate and refresh immediately after the transaction is confirmed in a block
      invalidateCusdtBalanceCache(address);
      await refreshBalances();

      // 2. Setup a single delayed retry after 5s
      // This allows the relayer to catch up with the newly updated confidentialBalanceOf handle
      // and the USDT balance to reflect the release.
      window.setTimeout(async () => {
        console.log("[ChatSidebar] Secondary balance refresh after unwrap...");
        invalidateCusdtBalanceCache(address);
        await refreshBalances();
      }, 5000);

      if (result.settlementPending) {
        console.warn(
          "[ChatSidebar] Unwrap tx confirmed but USDT settlement is still pending. Scheduling follow-up refreshes.",
        );
        for (const extraDelay of [15000, 30000, 60000, 90000, 120000, 180000]) {
          window.setTimeout(async () => {
            invalidateCusdtBalanceCache(address);
            await refreshBalances();
          }, extraDelay);
        }
      }
    } catch (error) {
      console.error("Unwrap failed:", error);
    } finally {
      setIsUnwrapping(false);
    }
  }

  async function handleRetryDecrypt() {
    if (!address) {
      return;
    }

    invalidateCusdtBalanceCache(address);
    await refreshBalances();
  }

  return (
    <aside className="flex h-full w-full shrink-0 flex-col overflow-y-auto border-r border-outline-variant/10 bg-surface-container-high">
      <div className="shrink-0 border-b border-outline-variant/10 px-5 py-5 bg-surface-container-highest flex justify-between items-start">
        <div>
          <p className="text-[10px] uppercase font-label font-bold tracking-[0.2em] text-primary">
            WDK chat
          </p>
          <h1 className="mt-2 text-xl font-headline font-bold tracking-tight text-on-surface">
            {currentUser?.username ?? "Your conversations"}
          </h1>
        </div>
        <button 
          onClick={() => useSidebarStore.getState().close()}
          className="md:hidden w-8 h-8 rounded-full border border-outline-variant/10 flex items-center justify-center hover:bg-surface-variant transition-colors text-on-surface"
        >
          <span className="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
      <div className="px-5 pb-5 shrink-0 bg-surface-container-highest">
        {address ? (
          <div className="mt-3 space-y-1">
            <p className="font-mono text-xs text-on-surface-variant font-medium">
              {address.slice(0, 8)}...{address.slice(-6)}
            </p>
            {balances ? (
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-[10px] uppercase tracking-widest font-label font-bold text-on-surface-variant/80">
                <span className="text-on-surface">{Number(balances.usdt).toFixed(2)} USDT</span>
                <span className="text-secondary">{Number(balances.cusdt).toFixed(2)} cUSDT</span>
                <span>{Number(balances.eth).toFixed(4)} ETH</span>
              </div>
            ) : (
              <div className="pt-2 text-[10px] uppercase tracking-widest font-label font-bold text-on-surface-variant/40">
                Loading balances...
              </div>
            )}
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              if (isCreatingGroup) {
                setIsCreatingGroup(false)
              } else {
                setIsCreatingGroup(true)
                setIsFundingOpen(false)
              }
            }}
            className={`rounded-xl px-4 py-3 text-center text-[10px] sm:text-xs font-label uppercase tracking-widest font-bold transition active:scale-95 ${
              isCreatingGroup
                ? 'bg-gradient-to-br from-primary to-primary-container text-[#0a0f13] shadow-[0_0_15px_rgba(11,215,221,0.2)]'
                : 'border border-outline-variant/10 bg-surface-container text-on-surface hover:bg-surface-variant'
            }`}
          >
            Open Group
          </button>
          
          <button
            type="button"
            onClick={() => {
              if (isFundingOpen) {
                setIsFundingOpen(false)
              } else {
                setIsFundingOpen(true)
                setIsCreatingGroup(false)
              }
            }}
            className={`rounded-xl px-4 py-3 text-center text-[10px] sm:text-xs font-label uppercase tracking-widest font-bold transition active:scale-95 ${
              isFundingOpen
                ? 'bg-gradient-to-br from-primary to-primary-container text-[#0a0f13] shadow-[0_0_15px_rgba(11,215,221,0.2)]'
                : 'border border-outline-variant/10 bg-surface-container text-on-surface hover:bg-surface-variant'
            }`}
          >
            Fund Vault
          </button>
        </div>

        {balances && Number(balances.cusdt) > 0 ? (
          <div className="mt-5 rounded-2xl border border-secondary/20 bg-secondary/10 p-4">
            <p className="text-[10px] font-label font-bold uppercase tracking-widest text-secondary">
              cUSDT received
            </p>
            <p className="mt-2 text-sm text-on-surface font-body leading-relaxed">
              You possess{" "}
              <strong className="text-secondary">{Number(balances.cusdt).toFixed(2)} cUSDT</strong>. Start
              an unwrap request to convert it back to USDT.
            </p>
            <button
              type="button"
              disabled={isUnwrapping}
              onClick={() => void handleUnwrap(Number(balances.cusdt))}
              className="mt-3 w-full rounded-xl bg-secondary/20 border border-secondary/30 px-4 py-3 text-xs font-label uppercase tracking-widest font-bold text-secondary transition hover:bg-secondary/30 disabled:opacity-50 active:scale-95"
            >
              {isUnwrapping
                ? "Unwrapping..."
                : `Unwrap ${Number(balances.cusdt).toFixed(2)} cUSDT → USDT`}
            </button>
          </div>
        ) : balances?.cusdtPending ? (
          <div className="mt-5 rounded-2xl border border-secondary/20 bg-secondary/10 p-4">
            <p className="text-[10px] font-label font-bold uppercase tracking-widest text-secondary">
              cUSDT syncing
            </p>
            <p className="mt-2 text-sm text-on-surface font-body leading-relaxed">
              Private balance is being decrypted. Your cUSDT exists on-chain,
              and the unwrap action will appear automatically once ready.
            </p>
            <div className="mt-3">
              <RetryDecryptButton onRetry={handleRetryDecrypt} />
            </div>
          </div>
        ) : balances?.cusdtError ? (
          <div className="mt-5 rounded-2xl border border-error/20 bg-error/10 p-4">
            <p className="text-[10px] uppercase tracking-widest font-label font-bold text-error">
              Wait... Decrypt failed
            </p>
            <p className="mt-2 text-sm text-on-surface leading-relaxed font-body">
              Encrypted balance could not be decrypted yet. Funds remain safe
              on-chain.
            </p>
            <div className="mt-3">
              <RetryDecryptButton onRetry={handleRetryDecrypt} />
            </div>
          </div>
        ) : null}

        {isFundingOpen ? (
          <div className="mt-5 glass-panel rounded-2xl border border-outline-variant/10 p-5 relative z-10 overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-secondary/5 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2"></div>
            
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-secondary/10 flex items-center justify-center border border-secondary/20">
                <span className="material-symbols-outlined text-secondary text-xl">account_balance_wallet</span>
              </div>
              <h2 className="font-headline text-lg font-bold text-on-surface tracking-wide">Fund Your Vault</h2>
            </div>
            
            <p className="text-sm text-on-surface-variant font-body leading-relaxed">
              Send Sepolia USDT to securely fund your intelligent agent on the Sepolia network. Normal transfers execute through your owner wallet.
            </p>

            <div className="mt-5 flex flex-col gap-3">
              {/* Smart Account Box */}
              <div className="bg-surface-container p-3 rounded-xl border border-outline-variant/10">
                <p className="text-[9px] uppercase tracking-widest font-label font-bold text-on-surface-variant mb-1">
                  Smart account address
                </p>
                <div className="flex items-center justify-between gap-2 bg-surface-container-low px-3 py-2 rounded-lg border border-outline-variant/5">
                  <span className="font-mono text-xs text-on-surface truncate">
                    {smartAccountAddress ?? "Not ready..."}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => smartAccountAddress && void copyValue(smartAccountAddress, "smart")}
                      disabled={!smartAccountAddress}
                      className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {copiedField === "smart" ? "check" : "content_copy"}
                      </span>
                    </button>
                    {smartAccountAddress ? (
                      <a
                        href={`https://sepolia.etherscan.io/address/${smartAccountAddress}`}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-secondary hover:bg-secondary/10 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Owner Wallet Box */}
              <div className="bg-surface-container p-3 rounded-xl border border-outline-variant/10">
                <p className="text-[9px] uppercase tracking-widest font-label font-bold text-on-surface-variant mb-1">
                  Owner wallet address
                </p>
                <div className="flex items-center justify-between gap-2 bg-surface-container-low px-3 py-2 rounded-lg border border-outline-variant/5">
                  <span className="font-mono text-xs text-on-surface truncate">
                    {address ?? "Wallet not ready"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!address}
                      onClick={() => address && void copyValue(address, "owner")}
                      className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {copiedField === "owner" ? "check" : "content_copy"}
                      </span>
                    </button>
                    {address ? (
                      <a
                        href={`https://sepolia.etherscan.io/address/${address}`}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-secondary hover:bg-secondary/10 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* USDT Contract Box */}
              <div className="bg-surface-container p-3 rounded-xl border border-outline-variant/10">
                <p className="text-[9px] uppercase tracking-widest font-label font-bold text-on-surface-variant mb-1">
                  Sepolia USDT contract
                </p>
                <div className="flex items-center justify-between gap-2 bg-surface-container-low px-3 py-2 rounded-lg border border-outline-variant/5">
                  <span className="font-mono text-xs text-on-surface truncate">
                    {usdtContractAddress}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyValue(usdtContractAddress, "token")}
                      className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-primary hover:bg-primary/10 transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {copiedField === "token" ? "check" : "content_copy"}
                      </span>
                    </button>
                    <a
                      href={`https://sepolia.etherscan.io/token/${usdtContractAddress}`}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 w-6 h-6 rounded flex items-center justify-center text-secondary hover:bg-secondary/10 transition-colors"
                    >
                      <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-4 text-[10px] leading-relaxed font-label font-bold uppercase tracking-widest text-on-surface-variant/80">
              Return to chat and ask @kinetic to send USDT privately.
            </p>
          </div>
        ) : null}

        {isCreatingGroup ? (
          <div className="mt-5 rounded-2xl border border-outline-variant/10 bg-surface-container-low p-4 relative">
            <label className="block text-[10px] uppercase font-label font-bold tracking-[0.2em] text-on-surface-variant">
              Group name
            </label>
            <input
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="Team Vault"
              className="mt-2 w-full rounded-xl border border-outline-variant/10 bg-surface px-4 py-3 text-sm text-on-surface font-body outline-none transition focus:border-primary/50"
            />

            <p className="mt-5 text-[10px] uppercase font-label font-bold tracking-[0.2em] text-on-surface-variant">
              Members
            </p>
            <p className="mt-1 text-xs text-on-surface-variant/80 font-body">
              You are included automatically. Add others now or create a room
              for yourself.
            </p>

            <div className="mt-4 max-h-48 space-y-2 overflow-y-auto pr-1">
              {otherUsers.length ? (
                otherUsers.map((user) => {
                  const isSelected = selectedMembers.includes(user.address);

                  return (
                    <button
                      key={user._id}
                      type="button"
                      onClick={() => toggleMember(user.address)}
                      className={`w-full rounded-xl border px-3 py-3 text-left transition ${
                        isSelected
                          ? "border-primary/40 bg-primary/10"
                          : "border-outline-variant/10 bg-surface hover:bg-surface-variant"
                      }`}
                    >
                      <span className="block text-sm font-label font-bold text-on-surface">
                        {user.username}
                      </span>
                      <span className="mt-1 block font-mono text-xs text-on-surface-variant">
                        {user.address.slice(0, 8)}...{user.address.slice(-6)}
                      </span>
                    </button>
                  );
                })
              ) : (
                <div className="rounded-xl border border-dashed border-outline-variant/20 px-3 py-4 text-xs font-body text-on-surface-variant/50 text-center">
                  No other users on the network yet.
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!groupName.trim() || isSubmittingGroup}
              onClick={() => void handleCreateGroup()}
              className="mt-5 w-full rounded-xl bg-gradient-to-br from-primary to-primary-container px-4 py-3 text-center text-xs font-label uppercase tracking-widest font-bold text-[#0a0f13] transition hover:opacity-90 disabled:opacity-50 active:scale-95"
            >
              {isSubmittingGroup ? "Creating group..." : "Create room"}
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-6">
        <p className="text-[10px] uppercase font-label font-bold tracking-[0.2em] text-on-surface-variant">
          Rooms
        </p>
        <div className="mt-4 space-y-2">
          {rooms?.length ? (
            rooms.map((room) => {
              const isActive = pathname === `/chat/${room._id}`;

              return (
                <Link
                  key={room._id}
                  href={`/chat/${room._id}`}
                  className={`block rounded-2xl px-4 py-3 transition group ${
                    isActive
                      ? "bg-primary/10 border border-primary/20 shadow-[0_0_15px_rgba(11,215,221,0.05)]"
                      : "bg-surface-container-low border border-transparent hover:border-outline-variant/10 hover:bg-surface-container"
                  }`}
                >
                  <span className={`block font-headline font-bold text-sm ${isActive ? "text-primary" : "text-on-surface group-hover:text-primary transition-colors"}`}>{room.name}</span>
                  <span className={`mt-1 block font-body text-[11px] ${isActive ? "text-primary/70" : "text-on-surface-variant"}`}>
                    {room.isGroup ? "Group chat" : "Direct message"}
                  </span>
                </Link>
              );
            })
          ) : (
            <div className="rounded-2xl border border-dashed border-outline-variant/20 px-4 py-5 text-sm font-body text-on-surface-variant/50 text-center">
              No rooms yet. Start one from the people list below.
            </div>
          )}
        </div>

        <p className="mt-10 text-[10px] uppercase font-label font-bold tracking-[0.2em] text-on-surface-variant">
          People
        </p>
        <div className="mt-4 space-y-2">
          {otherUsers.map((user) => (
            <button
              key={user._id}
              type="button"
              onClick={() => startChat(user.address)}
              className="w-full rounded-2xl border border-outline-variant/5 bg-surface-container-low px-4 py-3 text-left transition hover:bg-surface-container hover:border-outline-variant/10 group"
            >
              <span className="block text-sm font-headline font-bold text-on-surface group-hover:text-primary transition-colors">
                {user.username}
              </span>
              <span className="mt-1 block font-mono text-[11px] text-on-surface-variant">
                {user.address.slice(0, 8)}...{user.address.slice(-6)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
