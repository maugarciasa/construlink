import { notFound } from "next/navigation";
import { SITUATIONS } from "@/modules/reports/build-report";
import { ReportDownloads } from "@/modules/reports/report-downloads";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Relatórios" };

export default async function ReportsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: { data: categories } } = await loadWorkData(workId, (db) =>
    listCategories(db, workId),
  );
  if (role === "launcher") notFound();

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Relatórios</h1>
        </div>
      </div>

      <ReportDownloads categories={categories ?? []} situations={SITUATIONS} workId={work.id} />
    </div>
  );
}
