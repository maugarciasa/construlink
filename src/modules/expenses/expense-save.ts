import { GENERIC_ERROR, type ActionState } from "@/modules/shared/result";
import { saveExpenseAction } from "./actions";
import { draftFromFormData, EDIT_OFFLINE_MESSAGE, isNetworkFailure, offlineDecision, PHOTOS_OFFLINE_MESSAGE } from "./offline-draft";
import { enqueueDraft } from "./offline-queue";

// Sem sinal: despesa nova só de texto vira rascunho no aparelho; com foto ou em edição, só avisa.
export async function saveOrQueue(userId: string | null, prev: ActionState, formData: FormData): Promise<ActionState> {
  async function offline(): Promise<ActionState> {
    const decision = offlineDecision(formData);
    if (decision === "photos") return { error: PHOTOS_OFFLINE_MESSAGE };
    if (decision === "edit") return { error: EDIT_OFFLINE_MESSAGE };
    try {
      if (!userId) return { error: EDIT_OFFLINE_MESSAGE };
      await enqueueDraft(userId, draftFromFormData(formData));
      return { queued: true };
    } catch {
      return { error: EDIT_OFFLINE_MESSAGE };
    }
  }
  if (!navigator.onLine) return offline();
  try {
    return await saveExpenseAction(prev, formData);
  } catch (error) {
    if (isNetworkFailure(error, navigator.onLine)) return offline();
    return { error: GENERIC_ERROR };
  }
}
