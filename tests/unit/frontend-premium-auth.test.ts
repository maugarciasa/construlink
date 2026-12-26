import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const harness = vi.hoisted(() => ({
  values: [] as unknown[], setters: [] as ReturnType<typeof vi.fn>[], client: vi.fn(),
}));
vi.mock("react", async () => ({
  ...await vi.importActual<typeof import("react")>("react"),
  useState: (initial: unknown) => {
    const index = harness.setters.length;
    const setter = vi.fn();
    harness.setters.push(setter);
    return [harness.values[index] ?? initial, setter];
  },
  // os formulários são chamados direto (sem renderizar): sem dispatcher, o ref vira um objeto simples
  useRef: (initial: unknown) => ({ current: initial ?? null }),
}));
vi.mock("@/modules/auth/browser-client", () => ({ browserClient: harness.client }));
vi.mock("@/modules/shared/use-hydrated", () => ({ useHydrated: () => true }));
import { LoginForm } from "@/modules/auth/login-form";
import { SignUpForm } from "@/modules/auth/signup-form";
import { PasswordUpdateForm } from "@/modules/auth/password-update-form";
const cases = [
  { Form: LoginForm, method: "signInWithPassword", pending: 1 },
  { Form: SignUpForm, method: "signUp", pending: 2 },
  { Form: PasswordUpdateForm, method: "updateUser", pending: 2 },
];
beforeEach(() => {
  harness.values = []; harness.setters = []; harness.client.mockReset();
});
afterEach(() => vi.unstubAllGlobals());
function event(password = "secret123456", confirmation = password) {
  const data = new FormData();
  data.set("email", "owner@example.com"); data.set("password", password); data.set("confirmation", confirmation);
  vi.stubGlobal("FormData", class { constructor() { return data; } });
  return { preventDefault: vi.fn(), currentTarget: {} };
}
it.each(cases)("recovers $method pending on client import rejection and retries", async ({ Form, pending }) => {
  const form = Form({});
  const submission = event();
  harness.client.mockRejectedValue(new Error("client import failure"));
  await expect(form.props.onSubmit(submission)).resolves.toBeUndefined();
  expect(harness.setters[0]).toHaveBeenLastCalledWith(expect.stringContaining("Não foi possível"));
  expect(harness.setters[pending].mock.calls).toEqual([[true], [false]]);
  await form.props.onSubmit(submission);
  expect(harness.client).toHaveBeenCalledTimes(2);
  expect(harness.setters[pending].mock.calls).toEqual([[true], [false], [true], [false]]);
});
it.each(cases)("recovers $method on SDK method rejection", async ({ Form, method, pending }) => {
  const form = Form({});
  harness.client.mockResolvedValue({ auth: { [method]: vi.fn().mockRejectedValue(new Error("SDK rejected")) } });
  await expect(form.props.onSubmit(event())).resolves.toBeUndefined();
  expect(harness.setters[0]).toHaveBeenLastCalledWith(expect.stringContaining("Não foi possível"));
  expect(harness.setters[pending].mock.calls).toEqual([[true], [false]]);
});
it.each(cases)("keeps $method returned auth errors general rather than marking fields", async ({ Form, method, pending }) => {
  const form = Form({});
  harness.client.mockResolvedValue({ auth: { [method]: vi.fn().mockResolvedValue({ data: {}, error: { code: "unknown", message: "auth rejected" } }) } });
  await form.props.onSubmit(event());
  expect(harness.setters[pending].mock.calls).toEqual([[true], [false]]);
  const message = harness.setters[0].mock.calls.at(-1)?.[0];
  harness.values = Form === LoginForm ? [message, false] : Form === SignUpForm ? [message, "", false, {}] : [message, true, false, {}];
  harness.setters = [];
  expect(renderToStaticMarkup(React.createElement(Form))).not.toContain('aria-invalid="true"');
});
it("signup mismatch identifies confirmation only, with its own message", async () => {
  const form = SignUpForm({});
  await form.props.onSubmit(event("secret123456", "different123456"));
  expect(harness.client).not.toHaveBeenCalled();
  const fieldErrors = harness.setters[3].mock.calls.at(-1)?.[0];
  expect(Object.keys(fieldErrors)).toEqual(["confirmation"]);
  harness.values = [harness.setters[0].mock.calls.at(-1)?.[0], "", false, fieldErrors];
  harness.setters = [];
  const html = renderToStaticMarkup(React.createElement(SignUpForm));
  expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
  expect(html).toContain('aria-describedby="signup-error-confirmation"');
  expect(html).toContain('id="signup-error-confirmation"');
});
it("password update mismatch identifies confirmation and never invokes SDK", async () => {
  const form = PasswordUpdateForm();
  await form.props.onSubmit(event("secret123456", "different123456"));
  expect(harness.client).not.toHaveBeenCalled();
  expect(harness.setters[3]).toHaveBeenLastCalledWith({ confirmation: "Confirme a senha exatamente igual." });
  expect(harness.setters[2]).toHaveBeenLastCalledWith(false);
});
it("signup without session retains confirmation email success contract", async () => {
  const form = SignUpForm({});
  harness.client.mockResolvedValue({ auth: { signUp: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) } });
  await form.props.onSubmit(event());
  expect(harness.setters[1]).toHaveBeenLastCalledWith(expect.stringContaining("e-mail"));
  expect(harness.setters[2].mock.calls).toEqual([[true], [false]]);
});
it("signup with session preserves requested full navigation", async () => {
  const form = SignUpForm({next: "/obras?created=1"});
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { origin: "http://localhost", assign } });
  harness.client.mockResolvedValue({ auth: { signUp: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }) } });
  await form.props.onSubmit(event());
  expect(assign).toHaveBeenCalledWith("/obras?created=1");
  expect(harness.setters[2].mock.calls).toEqual([[true]]);
});
it("login com sucesso navega e mantém pending (sem destravar o botão)", async () => {
  const form = LoginForm({});
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { assign } });
  harness.client.mockResolvedValue({ auth: { signInWithPassword: vi.fn().mockResolvedValue({ data: {}, error: null }) } });
  await form.props.onSubmit(event());
  expect(assign).toHaveBeenCalledWith("/obras");
  expect(harness.setters[1].mock.calls).toEqual([[true]]);
});
it("login com e-mail não confirmado mostra a mensagem específica", async () => {
  const form = LoginForm({});
  harness.client.mockResolvedValue({ auth: { signInWithPassword: vi.fn().mockResolvedValue({ data: {}, error: { code: "email_not_confirmed", message: "x" } }) } });
  await form.props.onSubmit(event());
  expect(harness.setters[0]).toHaveBeenLastCalledWith(expect.stringContaining("Confirme seu e-mail"));
  expect(harness.setters[1].mock.calls).toEqual([[true], [false]]);
});
it("troca de senha com sucesso navega e mantém pending", async () => {
  const form = PasswordUpdateForm();
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { assign } });
  harness.client.mockResolvedValue({ auth: { updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }), signOut: vi.fn().mockResolvedValue({ error: null }) } });
  await form.props.onSubmit(event());
  expect(assign).toHaveBeenCalledWith("/entrar?senha=atualizada");
  expect(harness.setters[2].mock.calls).toEqual([[true]]);
});
it.each([cases[1], cases[2]])("$method recusado por senha fraca aponta o campo e o mínimo do servidor", async ({ Form, method }) => {
  const form = Form({});
  harness.client.mockResolvedValue({ auth: { [method]: vi.fn().mockResolvedValue({ data: {}, error: { code: "weak_password", message: "Password should be at least 16 characters." } }) } });
  await form.props.onSubmit(event());
  expect(harness.setters[0]).toHaveBeenLastCalledWith("A senha deve ter pelo menos 16 caracteres.");
  expect(harness.setters[3]).toHaveBeenLastCalledWith({ password: "A senha deve ter pelo menos 16 caracteres." });
});
