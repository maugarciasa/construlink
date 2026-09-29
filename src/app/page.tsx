import { readPublicEnvironment } from "@/lib/environment";
import Link from "next/link";

export default function Home() {
  let configured = true;
  try {
    readPublicEnvironment({
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    });
  } catch {
    configured = false;
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 px-6">
      <h1 className="text-4xl font-semibold">Construlink</h1>
      {configured ? (
        <>
          <p>Aplicação pronta para configurar sua primeira obra.</p>
          <Link className="w-fit rounded-md bg-slate-900 px-4 py-2 text-white" href="/entrar">
            Entrar
          </Link>
        </>
      ) : (
        <p role="alert">Configuração do Supabase ausente ou inválida. Consulte o README.</p>
      )}
    </main>
  );
}
