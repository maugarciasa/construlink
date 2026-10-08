import { z } from "zod";

// A CSP do app não permite eval: sem isto o zod testa Function("") e o navegador registra violação.
z.config({ jitless: true });

export const signUpSchema = z
  .object({
    email: z.string().trim().email("Informe um e-mail válido."),
    password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres."),
    confirmation: z.string(),
  })
  .refine((data) => data.password === data.confirmation, {
    message: "As senhas não coincidem.",
    path: ["confirmation"],
  });

export type SignUpInput = z.infer<typeof signUpSchema>;
