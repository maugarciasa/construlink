import Link from "next/link";
import { LoginForm } from "@/modules/auth/forms";

export default function LoginPage() {
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-6 px-6 py-10">
      <div className="grid gap-2">
        <Link className="text-sm underline" href="/">Construlink</Link>
        <h1 className="text-3xl font-semibold">Entrar</h1>
        <p>Acesse sua área pessoal de acompanhamento da obra.</p>
      </div>
      <LoginForm />
    </main>
  );
}
