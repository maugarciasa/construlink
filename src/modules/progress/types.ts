export type DerivedStageStatus = "not_started" | "in_progress" | "completed" | "delayed" | "paused";

export interface StageProgressOverview {
  work_id: string;
  stage_id: string;
  stage_name: string;
  stage_version: number;
  planned_start_on: string | null;
  planned_end_on: string | null;
  actual_start_on: string | null;
  actual_end_on: string | null;
  percentage: number;
  progress_revision: number;
  progress_note: string | null;
  progress_on: string | null;
  derived_status: DerivedStageStatus;
}

export interface StageProgressRevision {
  revision: number;
  percentage: number;
  note: string | null;
  progress_on: string;
  created_at: string;
  created_by: string;
}

export interface ConstructionJournalEntry {
  entry_id: string;
  stage_id: string | null;
  entry_type: "diary" | "occurrence";
  occurred_on: string;
  title: string;
  body: string;
  priority: "low" | "normal" | "high" | "urgent";
  weather: string | null;
  field_conditions: string | null;
  created_at: string;
  created_by: string;
  resolved_on: string | null;
  resolution_note: string | null;
}

export interface ConstructionPhotoEntry {
  photo_id: string;
  document_id: string;
  stage_id: string | null;
  journal_entry_id: string | null;
  captured_at: string | null;
  description: string | null;
  created_at: string;
}

export interface StageProgressTimelineEntry extends Omit<StageProgressRevision, "created_by"> {
  stage_id: string;
}
