import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui";
import { loadWorkData } from "@/modules/works/queries";
import { AssistantChat } from "@/modules/assistant/ask/assistant-chat";

export const metadata = { title: "Assistente" };

export default async function AssistantPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role } = await loadWorkData(workId, () => Promise.resolve(null));
  if (role === "launcher") notFound();

  const enabled = Boolean(process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY);

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Assistente</h1>
        <p className="ui-page-description">
          Pergunte sobre os gastos desta obra. As respostas vêm dos seus lançamentos; confira os dados usados abaixo de cada resposta.
        </p>
      </div>

      {!enabled ? (
        <EmptyState
          title="Assistente indisponível no momento"
          description="Configure as chaves do assistente para fazer perguntas sobre os gastos desta obra."
        />
      ) : (
        <AssistantChat workId={work.id} />
      )}
    </div>
  );
}
