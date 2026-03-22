"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import WDK from "@tetherto/wdk";
import { useMutation } from "convex/react";

import { api } from "@/convex/_generated/api";
import { initWDK } from "@/lib/wdk/client";
import { getWalletAddress } from "@/lib/wdk/wallet";
import { useWalletStore } from "@/store/walletStore";

export function SeedPhraseGenerator() {
  const router = useRouter();
  const [seedPhrase, setSeedPhrase] = useState("");
  const [username, setUsername] = useState("");
  const [step, setStep] = useState<"show" | "username">("show");
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setSeedPhraseInStore = useWalletStore((state) => state.setSeedPhrase);
  const setAddress = useWalletStore((state) => state.setAddress);
  const upsertUser = useMutation(api.users.upsertUser);

  useEffect(() => {
    setSeedPhrase(WDK.getRandomSeedPhrase());
  }, []);

  async function handleFinish() {
    if (!username.trim() || !seedPhrase || isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    try {
      setSeedPhraseInStore(seedPhrase);
      initWDK(seedPhrase);
      const address = await getWalletAddress();

      await upsertUser({
        address,
        username: username.trim(),
      });

      setAddress(address);

      router.replace("/chat");
    } finally {
      setIsSubmitting(false);
    }
  }

  const words = seedPhrase ? seedPhrase.split(" ") : [];

  if (step === "username") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 bg-surface text-on-surface">
        <div className="w-full max-w-md rounded-[2rem] border border-outline-variant/10 bg-surface-container-high p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-1/2 -right-1/2 w-64 h-64 bg-primary/10 rounded-full blur-[80px]"></div>
          <h2 className="relative font-headline text-3xl font-bold tracking-tight text-on-surface z-10">
            Choose a username
          </h2>
          <p className="relative mt-3 text-sm text-on-surface-variant font-body z-10">
            This is how other wallets will see you in chat.
          </p>

          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="e.g. alice"
            className="relative z-10 mt-6 w-full rounded-2xl border border-outline-variant/20 bg-surface-container-highest px-4 py-4 text-on-surface font-body outline-none transition focus:border-primary focus:ring-1 focus:ring-primary/50"
          />

          <button
            type="button"
            disabled={!username.trim() || isSubmitting}
            onClick={handleFinish}
            className="relative z-10 mt-6 w-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-headline font-bold py-4 rounded-xl shadow-[0_8px_24px_rgba(63,255,139,0.15)] active:scale-95 transition-all text-sm uppercase tracking-widest disabled:opacity-50 disabled:active:scale-100"
          >
            {isSubmitting ? "Setting up wallet..." : "Enter chat"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-background text-on-background font-body selection:bg-primary/30 min-h-screen flex flex-col">
      <header className="fixed top-0 w-full z-50 bg-[#0a0f13]/60 backdrop-blur-xl flex justify-between items-center px-6 h-16 shadow-[0_16px_32px_rgba(63,255,139,0.08)]">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-primary text-2xl">shield_lock</span>
          <span className="text-xl font-bold text-primary tracking-tighter font-headline">Kinetic Vault</span>
        </div>
      </header>

      <main className="flex-grow pt-24 pb-32 px-6 max-w-2xl mx-auto w-full">
        <div className="flex justify-center mb-8">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full"></div>
            <div className="relative bg-surface-container-high p-6 rounded-[2rem] border border-primary/10">
              <span className="material-symbols-outlined text-6xl text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>
                security
              </span>
            </div>
          </div>
        </div>

        <div className="text-center mb-10">
          <h1 className="font-headline text-3xl font-bold tracking-tight mb-3">Secure Your Vault</h1>
          <p className="text-on-surface-variant text-sm leading-relaxed max-w-md mx-auto">
            These 12 words are the <span className="text-primary font-medium">only key</span> to recover your funds. If you lose them, your assets are gone forever.
          </p>
        </div>

        <div className="bg-error/10 border-l-4 border-error p-5 rounded-xl mb-10 flex items-start gap-4">
          <span className="material-symbols-outlined text-error mt-0.5">warning</span>
          <div>
            <p className="font-headline font-bold text-error text-sm uppercase tracking-wider mb-1">Write this down and keep it safe</p>
            <p className="text-on-surface-variant text-xs leading-tight">Do not take a screenshot or store it in the cloud. Physical paper is the safest option.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-12">
          {words.map((word, index) => (
            <div
              key={`${word}-${index}`}
              className="bg-surface-container-low p-4 rounded-xl border border-outline-variant/10 flex items-center gap-3 group hover:bg-surface-container transition-colors"
            >
              <span className="text-on-surface-variant font-headline text-[10px] font-bold w-4">
                {(index + 1).toString().padStart(2, "0")}
              </span>
              <span className="text-primary font-headline font-bold text-lg tracking-wide">{word}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4 mb-12">
          <label className="flex items-center gap-4 cursor-pointer group" onClick={() => setConfirmed(!confirmed)}>
            <div className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all ${
              confirmed ? "bg-primary/20 border-primary border" : "bg-surface-container-highest border border-outline-variant group-hover:border-primary"
            }`}>
              <span className={`material-symbols-outlined text-xs text-primary transition-all ${
                confirmed ? "opacity-100" : "opacity-0 group-hover:opacity-50"
              }`}>check</span>
            </div>
            <span className={`text-sm transition-colors ${
              confirmed ? "text-on-surface" : "text-on-surface-variant group-hover:text-on-surface"
            }`}>I have written these 12 words down on a physical card.</span>
          </label>
        </div>

        <button
          type="button"
          disabled={!confirmed}
          onClick={() => setStep("username")}
          className="w-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-headline font-bold py-5 rounded-[1.5rem] shadow-[0_8px_32px_rgba(63,255,139,0.2)] active:scale-95 transition-all uppercase tracking-widest text-sm disabled:opacity-50 disabled:active:scale-100"
        >
          I've written it down
        </button>
      </main>
    </div>
  );
}
