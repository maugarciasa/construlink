import { randomUUID } from "node:crypto";
import { WorkForm } from "@/modules/works/work-form";

export default function NewWorkPage() {
  return (
    <>
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Sua primeira obra</h1>
        <p>Revise a configuração inicial. Medidas de cômodos, orçamento e custos ficam em branco.</p>
      </header>
      <WorkForm submissionKey={randomUUID()} />
    </>
  );
}
