import { PasswordUpdateForm } from "@/modules/auth/password-update-form";

export const metadata = { title: "Atualizar senha" };

export default function UpdatePasswordPage() {
  return (
    <>
      <header className="grid gap-2">
        <h1 className="ui-page-title">Criar nova senha</h1>
        <p className="ui-page-description">Use uma senha nova com pelo menos 6 caracteres.</p>
      </header>
      <PasswordUpdateForm />
    </>
  );
}
