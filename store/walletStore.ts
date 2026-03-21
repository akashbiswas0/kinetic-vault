import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface WalletState {
  seedPhrase: string | null;
  address: string | null;
  balances: {
    eth: string;
    usdt: string;
    cusdt: string;
    cusdtPending?: boolean;
    cusdtError?: boolean;
  } | null;
  hydrated: boolean;
  setSeedPhrase: (phrase: string) => void;
  setAddress: (address: string) => void;
  setBalances: (balances: WalletState["balances"]) => void;
  setHydrated: (hydrated: boolean) => void;
  clear: () => void;
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      seedPhrase: null,
      address: null,
      balances: null,
      hydrated: false,
      setSeedPhrase: (phrase) => set({ seedPhrase: phrase }),
      setAddress: (address) => set({ address: address.toLowerCase() }),
      setBalances: (balances) => set({ balances }),
      setHydrated: (hydrated) => set({ hydrated }),
      clear: () => set({ seedPhrase: null, address: null, balances: null }),
    }),
    {
      name: "wdk-wallet",
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated(true);
      },
      partialize: (state) => ({
        seedPhrase: state.seedPhrase,
        address: state.address,
      }),
    },
  ),
);
