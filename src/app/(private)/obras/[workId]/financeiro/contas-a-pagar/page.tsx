import { redirect } from "next/navigation";

export default async function PayablesAlias({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  redirect(`/obras/${workId}/financeiro?visao=contas`);
}
