import { redirect } from "next/navigation";
import { CategoryManager } from "@/modules/expenses/category-manager";
import { loadWork } from "@/modules/works/queries";

export default async function CategoriesPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { db, work, role } = await loadWork(workId);
  if (role !== "owner") redirect(`/obras/${work.id}`);
  const { data } = await db.from("categories").select("id, name, kind").eq("work_id", work.id).order("position");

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
