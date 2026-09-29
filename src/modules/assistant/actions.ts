"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAssistantAdminClient } from "./admin-client";
import { readAssistantConfig } from "./config";
import { createOpenAiAssistantProvider } from "./provider";
import { AssistantWorkflowError, createAssistantDraft } from "./workflows";

function textValue(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function requestAssistantDraftAction(formData: FormData) {
  const config = readAssistantConfig();
  if (!config) return { ok: false as const, error: "Assistente offline. Provedor, retenção e orçamento ainda não foram configurados." };
  if (Array.from(formData.values()).some((value) => value instanceof File)) {
    return { ok: false as const, error: "O assistente aceita somente uma descrição curta, sem anexos." };
  }

  try {
    const client = await createSupabaseServerClient();
    const adminClient = createAssistantAdminClient();
    const draft = await createAssistantDraft(client, {
      workId: textValue(formData, "workId"),
      description: textValue(formData, "description"),
      consent: formData.get("consent") === "on",
    }, {
      config,
      provider: createOpenAiAssistantProvider(config),
      adminClient,
    });
    return { ok: true as const, draft };
  } catch (error) {
    if (error instanceof AssistantWorkflowError) return { ok: false as const, error: error.message };
    return { ok: false as const, error: "Não foi possível gerar o rascunho. Confira sua conexão e o orçamento do assistente." };
  }
}
