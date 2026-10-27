import { z } from "zod";

// A CSP do app não permite eval: sem isto o zod testa Function("") e o navegador registra violação.
z.config({ jitless: true });

/** Mínimo que o app exige. O Auth do Supabase pode exigir mais (ver docs/operations/deploy.md). */
export const MIN_PASSWORD_LENGTH = 6;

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
