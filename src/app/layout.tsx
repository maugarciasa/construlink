import type { Metadata, Viewport } from "next";
import { PwaRuntime } from "@/modules/pwa/runtime";
import "./globals.css";

// Every page renders per request: the CSP nonce from src/proxy.ts exists only then.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Construlink", template: "%s · Construlink" },
  description: "Controle pessoal da construção da sua casa.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Construlink" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-180.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f4f4" },
    { media: "(prefers-color-scheme: dark)", color: "#1b2631" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="pt-BR">
      <body>
        {children}
        {/* After children so the skip link stays first in tab order; the installation notice reserves its own space. */}
        <PwaRuntime />
      </body>
    </html>
  );
}
