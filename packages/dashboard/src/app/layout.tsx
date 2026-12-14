import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "../components/app-shell";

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
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
