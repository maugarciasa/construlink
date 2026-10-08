import { PasswordUpdateForm } from "@/modules/auth/forms";

export const metadata = { title: "Atualizar senha" };

export default function UpdatePasswordPage() {
  return (
    <>
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Criar nova senha</h1>
        <p className="text-sm text-[var(--muted)]">Use uma senha nova com pelo menos 6 caracteres.</p>
      </header>
      <PasswordUpdateForm />
    </>
  );
}
