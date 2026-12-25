import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "./password-policy";

// A CSP do app não permite eval: sem isto o zod testa Function("") e o navegador registra violação.
z.config({ jitless: true });

export const signUpSchema = z
  .object({
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z.string().min(MIN_PASSWORD_LENGTH, `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`),
    confirmation: z.string(),
  })
  .refine((data) => data.password === data.confirmation, {
    message: "As senhas não coincidem.",
    path: ["confirmation"],
  });

export type SignUpInput = z.infer<typeof signUpSchema>;
