"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";

import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { useWallet } from "@/hooks/useWallet";
import { useSidebarStore } from "@/store/sidebarStore";

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { hydrated, isReady } = useWallet();
  const isMobileSidebarOpen = useSidebarStore((state) => state.isOpen);
  const closeSidebar = useSidebarStore((state) => state.close);

  useEffect(() => {
    if (hydrated && !isReady) {
      router.replace("/onboarding");
    }
  }, [hydrated, isReady, router]);

  useEffect(() => {
    // Auto-close mobile sidebar when navigation changes
    closeSidebar();
  }, [pathname, closeSidebar]);

  if (!hydrated || !isReady) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-400">
        Loading chat...
      </div>
    );
  }

  const isChatRoom = pathname !== "/chat";

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-surface text-on-surface md:flex-row relative">
      <div className={`${!isChatRoom ? 'flex' : isMobileSidebarOpen ? 'flex absolute inset-0 z-[100]' : 'hidden md:flex'} h-full w-full shrink-0 flex-col md:relative md:w-80 border-r border-outline-variant/10 bg-surface sm:bg-transparent`}>
        <ChatSidebar />
      </div>
      <main className={`${!isChatRoom ? 'hidden md:flex' : 'flex'} min-w-0 flex-1 flex-col relative`}>
        {children}
      </main>
    </div>
  );
}
