"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { DesktopActivityRail } from "./desktop-activity";
import { DesktopSidebar } from "./desktop-sidebar";
import { DocumentTitle } from "./document-title";
import { FreshnessBanner } from "./freshness";
import { Header } from "./header";
import { TabBar } from "./tab-bar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const showActivity = pathname === "/";

  return (
    <>
      <DocumentTitle />
      <Header />
      <FreshnessBanner className="desk:hidden" />
      <div className="contents desk:grid desk:h-[100dvh] desk:overflow-hidden desk:grid-cols-[260px_minmax(0,1fr)] wide:grid-cols-[260px_minmax(0,1fr)_340px]">
        <DesktopSidebar />
        <main className="mx-auto max-w-[1200px] px-4 py-4 pb-[calc(72px+env(safe-area-inset-bottom))] tab:px-5 tab:py-5 tab:pb-6 desk:mx-0 desk:h-[100dvh] desk:min-w-0 desk:max-w-none desk:overflow-y-auto desk:px-8 desk:pt-6 desk:pb-6">
          <div className="contents desk:block desk:mx-auto desk:w-full desk:max-w-[1080px]">
            {children}
          </div>
        </main>
        {showActivity ? (
          <DesktopActivityRail />
        ) : (
          <div aria-hidden="true" className="hidden wide:block" />
        )}
      </div>
      <TabBar />
    </>
  );
}
