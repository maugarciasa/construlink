import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function WorksPage() {
  const supabase = await createSupabaseServerClient();
  const { data: works, error } = await supabase
    .from("works")
    .select("id, name, status, characteristics, updated_at")
    .order("created_at", { ascending: false });

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="text-3xl font-semibold">Obras</h1>
          <p>Selecione uma obra ou cadastre uma nova.</p>
        </div>
        <Link className="rounded bg-slate-900 px-4 py-2 text-white" href="/obras/nova">Cadastrar obra</Link>
      </div>
      {error ? <p role="alert">Não foi possível carregar suas obras.</p> : null}
      {works?.length ? (
        <ul className="grid gap-3">
          {works.map((work) => (
            <li className="rounded border p-5" key={work.id}>
              <Link className="text-lg font-semibold underline" href={`/obras/${work.id}`}>{work.name}</Link>
              <p className="mt-1 text-sm text-slate-600">Status: {work.status === "active" ? "Ativa" : work.status}</p>
            </li>
          ))}
        </ul>
      ) : (
        <section className="grid gap-3 rounded border p-6">
          <h2 className="text-xl font-semibold">Sua primeira obra</h2>
          <p>Cadastre o projeto e revise os dados iniciais antes de começar os lançamentos.</p>
        </section>
      )}
    </>
  );
}
