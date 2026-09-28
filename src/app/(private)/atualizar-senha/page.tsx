import { PasswordUpdateForm } from "@/modules/auth/forms";

export default function UpdatePasswordPage() {
  return (
    <>
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Criar nova senha</h1>
        <p>Use uma senha nova com pelo menos 12 caracteres.</p>
      </header>
      <PasswordUpdateForm />
    </>
  );
}
