import Link from "next/link";
import { RecoveryForm } from "@/modules/auth/forms";

export default function RecoverPasswordPage() {
  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-6 px-6 py-10">
      <div className="grid gap-2">
        <h1 className="text-3xl font-semibold">Recuperar senha</h1>
        <p>Informe o e-mail da sua conta. A resposta não confirma se ele está cadastrado.</p>
      </div>
      <RecoveryForm />
      <Link className="w-fit underline" href="/entrar">Voltar para entrar</Link>
    </main>
  );
}
