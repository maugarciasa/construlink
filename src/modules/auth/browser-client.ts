// O cliente Supabase e o zod só descem quando a pessoa envia o formulário; a abertura da página fica mais leve.
export const browserClient = async () => (await import("@/lib/supabase/client")).createSupabaseBrowserClient();
