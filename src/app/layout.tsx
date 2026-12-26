import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { headers } from "next/headers";
import { FieldValidation } from "@/modules/shared/field-validation";
import { PwaRuntime } from "@/modules/pwa/runtime";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

// Every page renders per request: the CSP nonce from src/proxy.ts exists only then.
export const dynamic = "force-dynamic";

/** Antes da pintura: o tema escolhido em Minha conta ou, sem escolha, o do aparelho. */
export const THEME_INIT_SCRIPT =
  'try{var t;try{t=window.localStorage.getItem("construlink-theme")}catch{}if(t!=="dark"&&t!=="light")t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch{}';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://construlink.nallon.com.br"),
  title: { default: "Construlink", template: "%s · Construlink" },
  description: "Controle pessoal de gastos, notas fiscais e orçamento de obras.",
  applicationName: "Construlink",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Construlink" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/",
    siteName: "Construlink",
    title: "Construlink · Controle de gastos da obra",
    description: "Cada gasto no seu lugar. Registre despesas, confira dados da nota e acompanhe os gastos por categoria em tempo real.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Construlink · Controle de gastos da obra",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Construlink · Controle de gastos da obra",
    description: "Cada gasto no seu lugar. Registre despesas, confira dados da nota e acompanhe os gastos por categoria em tempo real.",
    images: ["/og-image.png"],
  },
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
    <html className={manrope.variable} data-scroll-behavior="smooth" lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} nonce={nonce} />
      </head>
      <body>
        {children}
        {/* After children so the skip link stays first in tab order; the installation notice reserves its own space. */}
        <PwaRuntime />
        <FieldValidation />
      </body>
    </html>
  );
}
