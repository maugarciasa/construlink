import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { PwaRuntime } from "@/modules/pwa/runtime";
import "./globals.css";

// Every page renders per request: the CSP nonce from src/proxy.ts exists only then.
export const dynamic = "force-dynamic";

export const THEME_INIT_SCRIPT =
  'try{var t=window.localStorage.getItem("construlink-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch{}';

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

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html data-scroll-behavior="smooth" lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} nonce={nonce} />
      </head>
      <body>
        {children}
        {/* After children so the skip link stays first in tab order; the installation notice reserves its own space. */}
        <PwaRuntime />
      </body>
    </html>
  );
}
