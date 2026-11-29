import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { getTargets } from "@/lib/targets";
import { getFooterMeta } from "@/lib/meta";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap" });

const SITE_URL = process.env.APP_PUBLIC_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://afi.example.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "AFI · Agentic Financial Intelligence",
    template: "%s · AFI",
  },
  description:
    "A governed decision platform that measures how AI assistants recommend credit cards, monitors competitive pricing daily, and turns evidence into human-approved actions.",
  applicationName: "AFI",
  openGraph: {
    type: "website",
    title: "AFI · Agentic Financial Intelligence",
    description: "How AI assistants recommend credit cards, measured, monitored and governed.",
    siteName: "AFI",
  },
  twitter: { card: "summary_large_image" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [targets, footer] = await Promise.all([getTargets(), getFooterMeta()]);

  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          <TooltipProvider delayDuration={200}>
            <AppShell targets={targets} footer={footer}>
              {children}
            </AppShell>
            <Toaster />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
