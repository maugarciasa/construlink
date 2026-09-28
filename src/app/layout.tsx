import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Minha Obra",
  description: "Controle pessoal da construção da sua casa.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html data-scroll-behavior="smooth" lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
