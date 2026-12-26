import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { LoadError } from "@/components/ui";
import { getAuthClaims } from "@/lib/supabase/server";
import { launchableWorks } from "@/modules/works/launchable";
import { loadWorkList } from "@/modules/works/queries";

export const metadata = { title: "Nova despesa" };

/** Destino do atalho "Nova despesa" do ícone do app: uma obra abre direto; várias pedem para escolher. */
export default async function QuickExpensePage() {
  const [{ works, memberships }, { data: claims }] = await Promise.all([loadWorkList(), getAuthClaims()]);
  const options = launchableWorks(works.data ?? [], memberships.data ?? [], claims?.claims.sub);
  if (!works.error && options.length === 0) redirect("/obras");
  if (options.length === 1) redirect(`/obras/${options[0].id}/despesas/nova`);
  return (
    <div className="grid max-w-xl gap-4">
      <div>
        <h1 className="ui-page-title">Nova despesa</h1>
        <p className="ui-page-description">Em qual obra?</p>
      </div>
      {works.error ? <LoadError>Não foi possível carregar suas obras.</LoadError> : null}
      <ul className="grid gap-2">
        {options.map((work) => (
          <li key={work.id}>
            <Link className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 font-semibold" href={`/obras/${work.id}/despesas/nova`}>
              <span className="min-w-0 break-words">{work.name}</span>
              <ChevronRight aria-hidden="true" className="shrink-0 text-[var(--muted)]" size={18} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
