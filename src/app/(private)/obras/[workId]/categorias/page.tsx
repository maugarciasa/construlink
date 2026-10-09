import { notFound, redirect } from "next/navigation";
import { CategoryManager } from "@/modules/expenses/category-manager";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Categorias" };

export default async function CategoriesPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: { data } } = await loadWorkData(workId, (db) =>
    db.from("categories").select("id, name, kind").eq("work_id", workId).order("position"),
  );
  if (role === "launcher") notFound();
  if (role !== "owner") redirect(`/obras/${work.id}`);

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Categorias</h1>
        <p className="ui-page-description">Não dá para excluir categoria que já tem despesas.</p>
      </div>
      <CategoryManager categories={data ?? []} workId={work.id} />
    </div>
  );
}
