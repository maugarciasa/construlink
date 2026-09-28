import { readPublicEnvironment } from "@/lib/environment";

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
      <h1 className="text-4xl font-semibold">Minha Obra</h1>
      {configured ? (
        <p>Aplicação pronta para configurar sua primeira obra.</p>
      ) : (
        <p role="alert">Configuração do Supabase ausente ou inválida. Consulte o README.</p>
      )}
    </main>
  );
}
