"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { SeedPhraseGenerator } from "@/components/onboarding/SeedPhraseGenerator";
import { SeedPhraseImport } from "@/components/onboarding/SeedPhraseImport";
import { useWallet } from "@/hooks/useWallet";

export default function OnboardingPage() {
  const router = useRouter();
  const { hydrated, isReady } = useWallet();
  const [mode, setMode] = useState<"choose" | "create" | "import">("choose");

  useEffect(() => {
    if (hydrated && isReady) {
      router.replace("/chat");
    }
  }, [hydrated, isReady, router]);

  if (mode === "create") {
    return <SeedPhraseGenerator />;
  }

  if (mode === "import") {
    return <SeedPhraseImport />;
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-on-surface-variant">
        Loading onboarding...
      </div>
    );
  }

  return (
    <div className="bg-surface overflow-hidden min-h-screen flex flex-col">
      <header className="fixed top-0 w-full z-50 bg-[#0a0f13]/60 backdrop-blur-xl flex justify-between items-center px-6 h-16 shadow-[0_16px_32px_rgba(63,255,139,0.08)]">
        <div className="text-xl font-headline font-bold text-primary tracking-tighter">
          Kinetic Vault
        </div>
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary-container">
            security
          </span>
          <span className="text-on-surface-variant font-label text-[10px] uppercase tracking-widest font-medium">
            Encrypted
          </span>
        </div>
      </header>
      <main className="relative min-h-screen flex flex-col items-center justify-center px-6 pt-16 pb-12">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-1/4 -right-1/4 w-[600px] h-[600px] bg-primary/5 rounded-full blur-[120px]"></div>
          <div className="absolute -bottom-1/4 -left-1/4 w-[500px] h-[500px] bg-secondary-container/10 rounded-full blur-[100px]"></div>
        </div>
        <div className="w-full max-w-md flex flex-col items-center text-center z-10">
          <div className="mb-12 relative">
            <div className="absolute inset-0 bg-primary/20 blur-3xl rounded-full"></div>
            <div className="relative bg-surface-container-high p-8 rounded-[2.5rem] border border-outline-variant/10 shadow-2xl">
              <span
                className="material-symbols-outlined text-7xl text-primary"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                account_balance_wallet
              </span>
            </div>
          </div>
          <h1 className="font-headline text-4xl font-bold text-on-surface tracking-tight mb-4">
            Welcome to the Vault
          </h1>
          <p className="font-body text-on-surface-variant text-lg leading-relaxed mb-12 max-w-[280px]">
            Secure and private Sepolia USDT payments
          </p>
          <div className="w-full space-y-4">
            <button
              type="button"
              onClick={() => setMode("create")}
              className="group relative w-full overflow-hidden bg-gradient-to-br from-primary to-primary-container text-on-primary-container h-16 rounded-xl font-headline font-bold text-lg flex items-center justify-center gap-3 transition-all active:scale-[0.98] hover:shadow-[0_0_24px_rgba(63,255,139,0.3)]"
            >
              <span className="material-symbols-outlined">add_circle</span>
              Create New Wallet
            </button>
            <button
              type="button"
              onClick={() => setMode("import")}
              className="w-full h-16 rounded-xl border border-outline-variant/20 bg-surface-variant/20 backdrop-blur-md text-on-surface font-headline font-semibold text-lg flex items-center justify-center gap-3 transition-all hover:bg-surface-variant/40 active:scale-[0.98]"
            >
              <span className="material-symbols-outlined">file_upload</span>
              Import Existing Wallet
            </button>
          </div>
          <div className="mt-16 flex items-center justify-center gap-8 opacity-40">
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-sm">lock</span>
              <span className="font-label text-[10px] uppercase tracking-[0.2em]">
                AES-256
              </span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-sm">
                verified_user
              </span>
              <span className="font-label text-[10px] uppercase tracking-[0.2em]">
                Non-Custodial
              </span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <span className="material-symbols-outlined text-sm">speed</span>
              <span className="font-label text-[10px] uppercase tracking-[0.2em]">
                Sepolia L2
              </span>
            </div>
          </div>
        </div>
      </main>
      <div className="fixed bottom-8 w-full flex flex-col items-center pointer-events-none">
        <div className="w-32 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent"></div>
        <p className="mt-4 font-label text-[10px] text-on-surface-variant/50 tracking-widest uppercase">
          Designed for high-frequency assets
        </p>
      </div>
      <div
        className="fixed inset-0 z-[-1] opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: "radial-gradient(#3fff8b 0.5px, transparent 0.5px)",
          backgroundSize: "24px 24px",
        }}
      ></div>
    </div>
  );
}
