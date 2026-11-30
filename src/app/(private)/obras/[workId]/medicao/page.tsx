import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { MeasurementList } from "@/modules/measurements/measurement-list";
import { listMeasurements } from "@/modules/measurements/service";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Medição" };

export default async function MeasurementsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [result, categories] } = await loadWorkData(workId, (db) =>
    Promise.all([
      listMeasurements(db, workId),
      listCategories(db, workId),
    ]),
  );
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const groups = result.ok ? result.data : [];
  const laborCategories = (categories.data ?? []).filter((c) => c.kind === "labor");
  const pendingRelease = groups.some((g) => g.rows.some((r) => !r.releasedAt));

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Medição</h1>
        <p className="ui-page-description">
          Avanço do serviço de cada profissional combinado. Liberar o pagamento de uma medição cria uma despesa a pagar com o valor da etapa.
        </p>
      </div>
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : groups.length === 0 ? (
        <EmptyState
          action={
            <Link className="ui-button ui-button-primary" href={`/obras/${work.id}/profissionais`}>
              Ir para Profissionais
            </Link>
          }
          description={canEdit ? "Combine um valor com o profissional em Profissionais para medir o serviço dele aqui." : "Ainda não há profissionais com valor combinado nesta obra."}
          title="Nenhum combinado ainda"
        />
      ) : (
        <>
          {canEdit && pendingRelease && laborCategories.length === 0 ? (
            <p className="text-sm text-[var(--muted)]" role="note">
              Para liberar pagamentos, crie uma categoria de mão de obra em{" "}
              <Link className="underline" href={`/obras/${work.id}/categorias`}>Categorias</Link>.
            </p>
          ) : null}
          <MeasurementList canEdit={canEdit} groups={groups} laborCategories={laborCategories} today={todayISO()} workId={work.id} />
        </>
      )}
    </div>
  );
}
