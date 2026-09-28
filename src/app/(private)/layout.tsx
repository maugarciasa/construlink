import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "@/modules/auth/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function PrivateLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/entrar");
  const { data: works } = await supabase.from("works").select("id, name").order("created_at", { ascending: false });

  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="border-b p-5 md:border-b-0 md:border-r">
        <Link className="text-xl font-semibold" href="/obras">Minha Obra</Link>
        <nav aria-label="Navegação principal" className="mt-6 grid gap-2">
          <Link className="rounded px-3 py-2 hover:bg-slate-100" href="/obras">Obras</Link>
          <Link className="rounded px-3 py-2 hover:bg-slate-100" href="/obras/nova">Nova obra</Link>
          {works?.map((work) => (
            <Link className="truncate rounded px-3 py-2 text-sm hover:bg-slate-100" href={`/obras/${work.id}`} key={work.id}>
              {work.name}
            </Link>
          ))}
          <Link className="rounded px-3 py-2 hover:bg-slate-100" href="/configuracoes">Configurações</Link>
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between border-b px-6 py-4">
          <p className="truncate text-sm text-slate-600">{user.email}</p>
          <LogoutButton />
        </header>
        <main className="mx-auto grid max-w-5xl gap-8 px-5 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
