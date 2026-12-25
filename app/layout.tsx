import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { ConsentGate } from "@/components/legal/consent-gate";
import { SiteFooter } from "@/components/legal/site-footer";
import { AccountNotices } from "@/components/moderation/account-notices";
import { TokenTopupProvider } from "@/components/payment/token-topup-provider";
import { BASE_OPEN_GRAPH, SITE_DESCRIPTION, SITE_NAME, getSiteUrl } from "@/lib/seo/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: { default: SITE_NAME, template: `%s - ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: BASE_OPEN_GRAPH,
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* D-09: loads after hydration; failures never block rendering, login or logout. */}
        <AccountNotices />
        <ConsentGate />
        {/* 03-17: single Phase 5 top-up provider (and its one dialog) for header, viewer and mobile detail. */}
        <TokenTopupProvider>{children}</TokenTopupProvider>
        <SiteFooter />
        <Toaster />
      </body>
    </html>
  );
}
