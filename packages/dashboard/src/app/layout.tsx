import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Header } from "../components/header";
import { TabBar } from "../components/tab-bar";

export const metadata: Metadata = {
  title: "ShapeShifter — Meteora DLMM Bid-Ask Flipper",
  description: "Bid-ask flip automation for Meteora DLMM positions",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-[100dvh] bg-bg text-fg">
        <Header />
        <main className="mx-auto max-w-[1200px] px-4 py-4 pb-[calc(72px+env(safe-area-inset-bottom))] tab:px-5 tab:py-5 tab:pb-6">
          {children}
        </main>
        <TabBar />
      </body>
    </html>
  );
}
