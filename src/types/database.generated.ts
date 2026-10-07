
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "assistant_requests": {
                  Row: {
                    "actual_cost_usd": number | null,"completed_at": string | null,"created_at": string,"id": string,"input_characters": number,"input_tokens": number | null,"model": string,"output_tokens": number | null,"provider": string,"reservation_expires_at": string,"reserved_cost_usd": number,"status": string,"user_id": string,"work_id": string
                  }
                  Insert: {
                    "actual_cost_usd"?: number | null,"completed_at"?: string | null,"created_at"?: string,"id": string,"input_characters": number,"input_tokens"?: number | null,"model": string,"output_tokens"?: number | null,"provider": string,"reservation_expires_at": string,"reserved_cost_usd": number,"status": string,"user_id": string,"work_id": string
                  }
                  Update: {
                    "actual_cost_usd"?: number | null,"completed_at"?: string | null,"created_at"?: string,"id"?: string,"input_characters"?: number,"input_tokens"?: number | null,"model"?: string,"output_tokens"?: number | null,"provider"?: string,"reservation_expires_at"?: string,"reserved_cost_usd"?: number,"status"?: string,"user_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assistant_requests_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "actor_id": string,"after_values": NonNullable<Json>,"before_values": NonNullable<Json>,"command_type": string,"created_at": string,"finance_event_id": string,"id": string,"reason": string,"source": string,"work_id": string
                  }
                  Insert: {
                    "actor_id": string,"after_values"?: NonNullable<Json>,"before_values"?: NonNullable<Json>,"command_type": string,"created_at"?: string,"finance_event_id": string,"id"?: string,"reason": string,"source"?: string,"work_id": string
                  }
                  Update: {
                    "actor_id"?: string,"after_values"?: NonNullable<Json>,"before_values"?: NonNullable<Json>,"command_type"?: string,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"reason"?: string,"source"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "audit_log_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_lines": {
                  Row: {
                    "budget_version_id": string,"category_id_snapshot": string,"category_name_snapshot": string,"cost_domain_snapshot": string,"created_at": string,"created_by": string,"environment_id_snapshot": string | null,"environment_name_snapshot": string | null,"id": string,"item_type_snapshot": string,"line_total_cents": number | null,"notes": string | null,"quantity": number,"reference_item_id": string | null,"reference_snapshot": Json | null,"reference_version_id": string | null,"scope_item_id": string,"scope_name_snapshot": string,"stage_id_snapshot": string | null,"stage_name_snapshot": string | null,"unit": string,"unit_price": number,"work_id": string
                  }
                  Insert: {
                    "budget_version_id": string,"category_id_snapshot": string,"category_name_snapshot": string,"cost_domain_snapshot": string,"created_at"?: string,"created_by"?: string,"environment_id_snapshot"?: string | null,"environment_name_snapshot"?: string | null,"id"?: string,"item_type_snapshot": string,"line_total_cents"?: never,"notes"?: string | null,"quantity": number,"reference_item_id"?: string | null,"reference_snapshot"?: Json | null,"reference_version_id"?: string | null,"scope_item_id": string,"scope_name_snapshot": string,"stage_id_snapshot"?: string | null,"stage_name_snapshot"?: string | null,"unit": string,"unit_price": number,"work_id": string
                  }
                  Update: {
                    "budget_version_id"?: string,"category_id_snapshot"?: string,"category_name_snapshot"?: string,"cost_domain_snapshot"?: string,"created_at"?: string,"created_by"?: string,"environment_id_snapshot"?: string | null,"environment_name_snapshot"?: string | null,"id"?: string,"item_type_snapshot"?: string,"line_total_cents"?: never,"notes"?: string | null,"quantity"?: number,"reference_item_id"?: string | null,"reference_snapshot"?: Json | null,"reference_version_id"?: string | null,"scope_item_id"?: string,"scope_name_snapshot"?: string,"stage_id_snapshot"?: string | null,"stage_name_snapshot"?: string | null,"unit"?: string,"unit_price"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_scope_work_fk"
      columns: ["work_id","scope_item_id"]
isOneToOne: false
      referencedRelation: "scope_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "budget_lines_version_work_fk"
      columns: ["work_id","budget_version_id"]
isOneToOne: false
      referencedRelation: "budget_versions"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "budget_lines_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budget_reference_item_fk"
      columns: ["work_id","reference_version_id","reference_item_id"]
isOneToOne: false
      referencedRelation: "cost_reference_items"
      referencedColumns: ["work_id","version_id","id"]
    }
                  ]
                },"budget_versions": {
                  Row: {
                    "approved_at": string | null,"created_at": string,"created_by": string,"id": string,"is_current": boolean,"is_initial": boolean,"reason": string,"status": string,"updated_at": string,"version": number,"version_number": number,"work_id": string
                  }
                  Insert: {
                    "approved_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"is_current"?: boolean,"is_initial"?: boolean,"reason": string,"status"?: string,"updated_at"?: string,"version"?: number,"version_number": number,"work_id": string
                  }
                  Update: {
                    "approved_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"is_current"?: boolean,"is_initial"?: boolean,"reason"?: string,"status"?: string,"updated_at"?: string,"version"?: number,"version_number"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_versions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_entries": {
                  Row: {
                    "amount_cents": number,"created_at": string,"entry_type": string,"finance_event_id": string,"financial_account_id": string,"funding_source_id": string | null,"id": string,"loan_id": string | null,"occurred_on": string,"payment_id": string | null,"transfer_key": string | null,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"entry_type": string,"finance_event_id": string,"financial_account_id": string,"funding_source_id"?: string | null,"id"?: string,"loan_id"?: string | null,"occurred_on": string,"payment_id"?: string | null,"transfer_key"?: string | null,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"entry_type"?: string,"finance_event_id"?: string,"financial_account_id"?: string,"funding_source_id"?: string | null,"id"?: string,"loan_id"?: string | null,"occurred_on"?: string,"payment_id"?: string | null,"transfer_key"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_entries_account_work_fk"
      columns: ["work_id","financial_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "cash_entries_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "cash_entries_loan_work_fk"
      columns: ["work_id","loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "cash_entries_payment_work_fk"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "cash_entries_source_work_fk"
      columns: ["work_id","funding_source_id"]
isOneToOne: false
      referencedRelation: "funding_sources"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "cash_entries_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string,"domain": string,"id": string,"name": string,"sort_order": number,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"domain"?: string,"id"?: string,"name": string,"sort_order"?: number,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"domain"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"command_requests": {
                  Row: {
                    "actor_id": string,"command_type": string,"command_version": number,"created_at": string,"finance_event_id": string,"id": string,"idempotency_key": string,"payload_hash": string,"result": NonNullable<Json>,"work_id": string
                  }
                  Insert: {
                    "actor_id": string,"command_type": string,"command_version": number,"created_at"?: string,"finance_event_id": string,"id"?: string,"idempotency_key": string,"payload_hash": string,"result": NonNullable<Json>,"work_id": string
                  }
                  Update: {
                    "actor_id"?: string,"command_type"?: string,"command_version"?: number,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"idempotency_key"?: string,"payload_hash"?: string,"result"?: NonNullable<Json>,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "command_requests_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "command_requests_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"commitment_effects": {
                  Row: {
                    "amount_delta_cents": number,"created_at": string,"finance_event_id": string,"id": string,"occurred_on": string,"operation_item_id": string,"quantity_delta": number,"work_id": string
                  }
                  Insert: {
                    "amount_delta_cents": number,"created_at"?: string,"finance_event_id": string,"id"?: string,"occurred_on": string,"operation_item_id": string,"quantity_delta": number,"work_id": string
                  }
                  Update: {
                    "amount_delta_cents"?: number,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"occurred_on"?: string,"operation_item_id"?: string,"quantity_delta"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "commitment_effects_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "commitment_effects_item_work_fk"
      columns: ["work_id","operation_item_id"]
isOneToOne: false
      referencedRelation: "operation_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "commitment_effects_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"construction_journal_entries": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string,"entry_type": string,"field_conditions": string | null,"id": string,"occurred_on": string,"priority": string,"stage_id": string | null,"title": string,"weather": string | null,"work_id": string
                  }
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string,"entry_type": string,"field_conditions"?: string | null,"id"?: string,"occurred_on": string,"priority"?: string,"stage_id"?: string | null,"title": string,"weather"?: string | null,"work_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string,"entry_type"?: string,"field_conditions"?: string | null,"id"?: string,"occurred_on"?: string,"priority"?: string,"stage_id"?: string | null,"title"?: string,"weather"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "construction_journal_entries_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "construction_journal_stage_work_fk"
      columns: ["work_id","stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"construction_occurrence_resolutions": {
                  Row: {
                    "created_at": string,"created_by": string,"entry_id": string,"id": string,"note": string,"resolved_on": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"entry_id": string,"id"?: string,"note": string,"resolved_on": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"entry_id"?: string,"id"?: string,"note"?: string,"resolved_on"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "construction_occurrence_resolution_work_fk"
      columns: ["work_id","entry_id"]
isOneToOne: true
      referencedRelation: "construction_journal_entries"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"construction_photo_details": {
                  Row: {
                    "captured_at": string | null,"created_at": string,"created_by": string,"description": string | null,"document_id": string,"id": string,"journal_entry_id": string | null,"stage_id": string | null,"work_id": string
                  }
                  Insert: {
                    "captured_at"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"document_id": string,"id"?: string,"journal_entry_id"?: string | null,"stage_id"?: string | null,"work_id": string
                  }
                  Update: {
                    "captured_at"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"document_id"?: string,"id"?: string,"journal_entry_id"?: string | null,"stage_id"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "construction_photo_document_work_fk"
      columns: ["work_id","document_id"]
isOneToOne: true
      referencedRelation: "documents"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "construction_photo_journal_work_fk"
      columns: ["work_id","journal_entry_id"]
isOneToOne: false
      referencedRelation: "construction_journal_entries"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "construction_photo_stage_work_fk"
      columns: ["work_id","stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"cost_reference_datasets": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"kind": string,"name": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"kind": string,"name": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"kind"?: string,"name"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cost_reference_datasets_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"cost_reference_items": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string,"description": string,"id": string,"unit": string,"unit_price_cents": number,"version_id": string,"work_id": string
                  }
                  Insert: {
                    "code": string,"created_at"?: string,"created_by": string,"description": string,"id"?: string,"unit": string,"unit_price_cents": number,"version_id": string,"work_id": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string,"description"?: string,"id"?: string,"unit"?: string,"unit_price_cents"?: number,"version_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cost_reference_items_version_fk"
      columns: ["work_id","version_id"]
isOneToOne: false
      referencedRelation: "cost_reference_versions"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"cost_reference_versions": {
                  Row: {
                    "competence": string,"dataset_id": string,"desonerated": boolean,"id": string,"imported_at": string,"imported_by": string,"item_count": number,"kind": string,"license_evidence": string,"region_code": string,"source_filename": string,"source_origin": string,"source_publisher": string,"source_sha256": string,"source_size_bytes": number,"source_storage_path": string,"source_title": string,"source_url": string | null,"source_worksheet_name": string,"version_label": string,"work_id": string
                  }
                  Insert: {
                    "competence": string,"dataset_id": string,"desonerated": boolean,"id"?: string,"imported_at"?: string,"imported_by": string,"item_count": number,"kind": string,"license_evidence": string,"region_code": string,"source_filename": string,"source_origin"?: string,"source_publisher": string,"source_sha256": string,"source_size_bytes": number,"source_storage_path": string,"source_title": string,"source_url"?: string | null,"source_worksheet_name"?: string,"version_label": string,"work_id": string
                  }
                  Update: {
                    "competence"?: string,"dataset_id"?: string,"desonerated"?: boolean,"id"?: string,"imported_at"?: string,"imported_by"?: string,"item_count"?: number,"kind"?: string,"license_evidence"?: string,"region_code"?: string,"source_filename"?: string,"source_origin"?: string,"source_publisher"?: string,"source_sha256"?: string,"source_size_bytes"?: number,"source_storage_path"?: string,"source_title"?: string,"source_url"?: string | null,"source_worksheet_name"?: string,"version_label"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cost_reference_versions_dataset_fk"
      columns: ["work_id","dataset_id","kind"]
isOneToOne: false
      referencedRelation: "cost_reference_datasets"
      referencedColumns: ["work_id","id","kind"]
    }
                  ]
                },"counterparties": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"notes": string | null,"tax_identifier": string | null,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name": string,"notes"?: string | null,"tax_identifier"?: string | null,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"notes"?: string | null,"tax_identifier"?: string | null,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "counterparties_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"document_library_items": {
                  Row: {
                    "category": string,"counterparty_id": string | null,"created_at": string,"created_by": string,"description": string | null,"effective_on": string | null,"environment_id": string | null,"expires_on": string | null,"id": string,"stage_id": string | null,"tags": (string)[],"title": string,"updated_at": string,"warranty_expires_on": string | null,"warranty_provider": string | null,"warranty_reference": string | null,"warranty_starts_on": string | null,"work_id": string
                  }
                  Insert: {
                    "category": string,"counterparty_id"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"effective_on"?: string | null,"environment_id"?: string | null,"expires_on"?: string | null,"id"?: string,"stage_id"?: string | null,"tags"?: (string)[],"title": string,"updated_at"?: string,"warranty_expires_on"?: string | null,"warranty_provider"?: string | null,"warranty_reference"?: string | null,"warranty_starts_on"?: string | null,"work_id": string
                  }
                  Update: {
                    "category"?: string,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"effective_on"?: string | null,"environment_id"?: string | null,"expires_on"?: string | null,"id"?: string,"stage_id"?: string | null,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"warranty_expires_on"?: string | null,"warranty_provider"?: string | null,"warranty_reference"?: string | null,"warranty_starts_on"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_library_items_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_library_items_environment_work_fk"
      columns: ["work_id","environment_id"]
isOneToOne: false
      referencedRelation: "environments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_library_items_stage_work_fk"
      columns: ["work_id","stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_library_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"document_library_settings": {
                  Row: {
                    "created_at": string,"created_by": string,"updated_at": string,"warranty_notice_window_days": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"updated_at"?: string,"warranty_notice_window_days"?: number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"updated_at"?: string,"warranty_notice_window_days"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_library_settings_work_id_fkey"
      columns: ["work_id"]
isOneToOne: true
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"document_library_versions": {
                  Row: {
                    "created_at": string,"created_by": string,"document_id": string,"id": string,"library_item_id": string,"version_note": string | null,"version_number": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"document_id": string,"id"?: string,"library_item_id": string,"version_note"?: string | null,"version_number": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"document_id"?: string,"id"?: string,"library_item_id"?: string,"version_note"?: string | null,"version_number"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_library_versions_document_work_fk"
      columns: ["work_id","document_id"]
isOneToOne: true
      referencedRelation: "documents"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_library_versions_item_work_fk"
      columns: ["work_id","library_item_id"]
isOneToOne: false
      referencedRelation: "document_library_items"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"document_links": {
                  Row: {
                    "created_at": string,"created_by": string,"document_id": string,"finance_event_id": string | null,"id": string,"operation_id": string | null,"payment_id": string | null,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"document_id": string,"finance_event_id"?: string | null,"id"?: string,"operation_id"?: string | null,"payment_id"?: string | null,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"document_id"?: string,"finance_event_id"?: string | null,"id"?: string,"operation_id"?: string | null,"payment_id"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_links_document_work_fk"
      columns: ["work_id","document_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_links_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_links_operation_work_fk"
      columns: ["work_id","operation_id"]
isOneToOne: false
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_links_payment_work_fk"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "document_links_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"created_by": string,"file_size_bytes": number,"id": string,"mime_type": string,"original_filename": string,"rejection_reason": string | null,"sha256": string | null,"status": string,"storage_path": string,"updated_at": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"file_size_bytes": number,"id"?: string,"mime_type": string,"original_filename": string,"rejection_reason"?: string | null,"sha256"?: string | null,"status"?: string,"storage_path": string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"file_size_bytes"?: number,"id"?: string,"mime_type"?: string,"original_filename"?: string,"rejection_reason"?: string | null,"sha256"?: string | null,"status"?: string,"storage_path"?: string,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"environments": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"sort_order": number,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name": string,"sort_order"?: number,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "environments_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"export_snapshots": {
                  Row: {
                    "actor_id": string,"created_at": string,"expires_at": string | null,"filters": NonNullable<Json>,"id": string,"payload": NonNullable<Json>,"snapshot_at": string,"work_id": string
                  }
                  Insert: {
                    "actor_id": string,"created_at"?: string,"expires_at"?: string | null,"filters"?: NonNullable<Json>,"id"?: string,"payload": NonNullable<Json>,"snapshot_at"?: string,"work_id": string
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"expires_at"?: string | null,"filters"?: NonNullable<Json>,"id"?: string,"payload"?: NonNullable<Json>,"snapshot_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "export_snapshots_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"finance_events": {
                  Row: {
                    "actor_id": string,"command_version": number,"id": string,"idempotency_key": string,"occurred_on": string,"reason": string,"recorded_at": string,"source_event_id": string | null,"type": string,"work_id": string
                  }
                  Insert: {
                    "actor_id": string,"command_version": number,"id"?: string,"idempotency_key": string,"occurred_on": string,"reason": string,"recorded_at"?: string,"source_event_id"?: string | null,"type": string,"work_id": string
                  }
                  Update: {
                    "actor_id"?: string,"command_version"?: number,"id"?: string,"idempotency_key"?: string,"occurred_on"?: string,"reason"?: string,"recorded_at"?: string,"source_event_id"?: string | null,"type"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finance_events_source_work_fk"
      columns: ["work_id","source_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "finance_events_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_accounts": {
                  Row: {
                    "account_type": string,"archived_at": string | null,"created_at": string,"created_by": string,"currency": string,"id": string,"identifier_suffix": string | null,"institution": string | null,"name": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "account_type": string,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"id"?: string,"identifier_suffix"?: string | null,"institution"?: string | null,"name": string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "account_type"?: string,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"currency"?: string,"id"?: string,"identifier_suffix"?: string | null,"institution"?: string | null,"name"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_accounts_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"forecast_lines": {
                  Row: {
                    "created_at": string,"created_by": string,"forecast_version_id": string,"id": string,"note": string | null,"remaining_cost_cents": number,"scope_item_id": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"forecast_version_id": string,"id"?: string,"note"?: string | null,"remaining_cost_cents": number,"scope_item_id": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"forecast_version_id"?: string,"id"?: string,"note"?: string | null,"remaining_cost_cents"?: number,"scope_item_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "forecast_lines_scope_work_fk"
      columns: ["work_id","scope_item_id"]
isOneToOne: false
      referencedRelation: "scope_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "forecast_lines_version_work_fk"
      columns: ["work_id","forecast_version_id"]
isOneToOne: false
      referencedRelation: "forecast_versions"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "forecast_lines_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"forecast_versions": {
                  Row: {
                    "as_of": string,"coverage_complete": boolean,"created_at": string,"created_by": string,"id": string,"is_current": boolean,"is_stale": boolean,"published_at": string | null,"reason": string,"stale_at": string | null,"status": string,"updated_at": string,"version": number,"version_number": number,"work_id": string
                  }
                  Insert: {
                    "as_of"?: string,"coverage_complete"?: boolean,"created_at"?: string,"created_by"?: string,"id"?: string,"is_current"?: boolean,"is_stale"?: boolean,"published_at"?: string | null,"reason": string,"stale_at"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number,"version_number": number,"work_id": string
                  }
                  Update: {
                    "as_of"?: string,"coverage_complete"?: boolean,"created_at"?: string,"created_by"?: string,"id"?: string,"is_current"?: boolean,"is_stale"?: boolean,"published_at"?: string | null,"reason"?: string,"stale_at"?: string | null,"status"?: string,"updated_at"?: string,"version"?: number,"version_number"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "forecast_versions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"funding_sources": {
                  Row: {
                    "archived_at": string | null,"counterparty_id": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"source_type": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "archived_at"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name": string,"source_type": string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"source_type"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funding_sources_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "funding_sources_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"installment_adjustments": {
                  Row: {
                    "amount_delta_cents": number | null,"created_at": string,"finance_event_id": string,"id": string,"installment_id": string,"new_due_on": string | null,"reason": string,"work_id": string
                  }
                  Insert: {
                    "amount_delta_cents"?: number | null,"created_at"?: string,"finance_event_id": string,"id"?: string,"installment_id": string,"new_due_on"?: string | null,"reason": string,"work_id": string
                  }
                  Update: {
                    "amount_delta_cents"?: number | null,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"installment_id"?: string,"new_due_on"?: string | null,"reason"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "installment_adjustments_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "installment_adjustments_installment_work_fk"
      columns: ["work_id","installment_id"]
isOneToOne: false
      referencedRelation: "installments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "installment_adjustments_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"installments": {
                  Row: {
                    "created_at": string,"due_on": string,"id": string,"installment_number": number,"obligation_id": string,"original_amount_cents": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"due_on": string,"id"?: string,"installment_number": number,"obligation_id": string,"original_amount_cents": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"due_on"?: string,"id"?: string,"installment_number"?: number,"obligation_id"?: string,"original_amount_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "installments_obligation_work_fk"
      columns: ["work_id","obligation_id"]
isOneToOne: false
      referencedRelation: "obligations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "installments_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"loan_effects": {
                  Row: {
                    "created_at": string,"delta_cents": number,"effect_type": string,"finance_event_id": string,"id": string,"loan_id": string,"occurred_on": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"delta_cents": number,"effect_type": string,"finance_event_id": string,"id"?: string,"loan_id": string,"occurred_on": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"delta_cents"?: number,"effect_type"?: string,"finance_event_id"?: string,"id"?: string,"loan_id"?: string,"occurred_on"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "loan_effects_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "loan_effects_loan_work_fk"
      columns: ["work_id","loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "loan_effects_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"loans": {
                  Row: {
                    "contracted_on": string | null,"contracted_principal_cents": number,"counterparty_id": string,"created_at": string,"created_by": string,"funding_source_id": string | null,"id": string,"name": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "contracted_on"?: string | null,"contracted_principal_cents": number,"counterparty_id": string,"created_at"?: string,"created_by"?: string,"funding_source_id"?: string | null,"id"?: string,"name": string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "contracted_on"?: string | null,"contracted_principal_cents"?: number,"counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"funding_source_id"?: string | null,"id"?: string,"name"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "loans_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "loans_funding_source_work_fk"
      columns: ["work_id","funding_source_id"]
isOneToOne: false
      referencedRelation: "funding_sources"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "loans_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"obligations": {
                  Row: {
                    "counterparty_id": string,"created_at": string,"created_by": string,"description": string,"id": string,"loan_id": string | null,"obligation_type": string,"operation_id": string | null,"original_amount_cents": number,"work_id": string
                  }
                  Insert: {
                    "counterparty_id": string,"created_at"?: string,"created_by"?: string,"description": string,"id"?: string,"loan_id"?: string | null,"obligation_type": string,"operation_id"?: string | null,"original_amount_cents": number,"work_id": string
                  }
                  Update: {
                    "counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"description"?: string,"id"?: string,"loan_id"?: string | null,"obligation_type"?: string,"operation_id"?: string | null,"original_amount_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "obligations_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "obligations_loan_work_fk"
      columns: ["work_id","loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "obligations_operation_work_fk"
      columns: ["work_id","operation_id"]
isOneToOne: false
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "obligations_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"operation_items": {
                  Row: {
                    "created_at": string,"created_by": string,"description": string,"id": string,"item_type": string,"line_total_cents": number | null,"notes": string | null,"operation_id": string,"quantity": number,"scope_item_id": string | null,"unit": string,"unit_price": number,"updated_at": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"description": string,"id"?: string,"item_type": string,"line_total_cents"?: never,"notes"?: string | null,"operation_id": string,"quantity": number,"scope_item_id"?: string | null,"unit": string,"unit_price": number,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"description"?: string,"id"?: string,"item_type"?: string,"line_total_cents"?: never,"notes"?: string | null,"operation_id"?: string,"quantity"?: number,"scope_item_id"?: string | null,"unit"?: string,"unit_price"?: number,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "operation_items_operation_work_fk"
      columns: ["work_id","operation_id"]
isOneToOne: false
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "operation_items_scope_work_fk"
      columns: ["work_id","scope_item_id"]
isOneToOne: false
      referencedRelation: "scope_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "operation_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"operations": {
                  Row: {
                    "confirmed_total_cents": number | null,"cost_domain": string,"counterparty_id": string | null,"created_at": string,"created_by": string,"description": string,"discount_cents": number,"expected_on": string | null,"freight_cents": number,"id": string,"status": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "confirmed_total_cents"?: number | null,"cost_domain"?: string,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string,"description": string,"discount_cents"?: number,"expected_on"?: string | null,"freight_cents"?: number,"id"?: string,"status"?: string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "confirmed_total_cents"?: number | null,"cost_domain"?: string,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string,"discount_cents"?: number,"expected_on"?: string | null,"freight_cents"?: number,"id"?: string,"status"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "operations_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "operations_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_allocations": {
                  Row: {
                    "amount_cents": number,"created_at": string,"credit_effect_id": string | null,"finance_event_id": string,"id": string,"installment_id": string,"payment_id": string | null,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"credit_effect_id"?: string | null,"finance_event_id": string,"id"?: string,"installment_id": string,"payment_id"?: string | null,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"credit_effect_id"?: string | null,"finance_event_id"?: string,"id"?: string,"installment_id"?: string,"payment_id"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_allocations_credit_work_fk"
      columns: ["work_id","credit_effect_id"]
isOneToOne: false
      referencedRelation: "supplier_credit_effects"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payment_allocations_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payment_allocations_installment_work_fk"
      columns: ["work_id","installment_id"]
isOneToOne: false
      referencedRelation: "installments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payment_allocations_payment_work_fk"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payment_allocations_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_cents": number,"counterparty_id": string,"created_at": string,"created_by": string,"finance_event_id": string,"financial_account_id": string | null,"id": string,"paid_on": string,"reference": string | null,"source_kind": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"counterparty_id": string,"created_at"?: string,"created_by"?: string,"finance_event_id": string,"financial_account_id"?: string | null,"id"?: string,"paid_on": string,"reference"?: string | null,"source_kind": string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"finance_event_id"?: string,"financial_account_id"?: string | null,"id"?: string,"paid_on"?: string,"reference"?: string | null,"source_kind"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_account_work_fk"
      columns: ["work_id","financial_account_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payments_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payments_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "payments_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"professional_advances": {
                  Row: {
                    "amount_cents": number,"contract_id": string,"created_at": string,"created_by": string,"credit_effect_id": string,"finance_event_id": string,"id": string,"occurred_on": string,"payment_id": string,"reason": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"contract_id": string,"created_at"?: string,"created_by"?: string,"credit_effect_id": string,"finance_event_id": string,"id"?: string,"occurred_on": string,"payment_id": string,"reason": string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"contract_id"?: string,"created_at"?: string,"created_by"?: string,"credit_effect_id"?: string,"finance_event_id"?: string,"id"?: string,"occurred_on"?: string,"payment_id"?: string,"reason"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_advances_work_id_contract_id_fkey"
      columns: ["work_id","contract_id"]
isOneToOne: false
      referencedRelation: "professional_contracts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_advances_work_id_credit_effect_id_fkey"
      columns: ["work_id","credit_effect_id"]
isOneToOne: false
      referencedRelation: "supplier_credit_effects"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_advances_work_id_finance_event_id_fkey"
      columns: ["work_id","finance_event_id"]
isOneToOne: true
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_advances_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_advances_work_id_payment_id_fkey"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_contract_credits": {
                  Row: {
                    "contract_id": string,"created_at": string,"created_by": string,"credit_effect_id": string,"source_event_id": string,"source_type": string,"work_id": string
                  }
                  Insert: {
                    "contract_id": string,"created_at"?: string,"created_by"?: string,"credit_effect_id": string,"source_event_id": string,"source_type": string,"work_id": string
                  }
                  Update: {
                    "contract_id"?: string,"created_at"?: string,"created_by"?: string,"credit_effect_id"?: string,"source_event_id"?: string,"source_type"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_contract_credits_work_id_contract_id_fkey"
      columns: ["work_id","contract_id"]
isOneToOne: false
      referencedRelation: "professional_contracts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contract_credits_work_id_credit_effect_id_fkey"
      columns: ["work_id","credit_effect_id"]
isOneToOne: true
      referencedRelation: "supplier_credit_effects"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contract_credits_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_contract_credits_work_id_source_event_id_fkey"
      columns: ["work_id","source_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_contract_lines": {
                  Row: {
                    "contract_id": string,"contract_version_id": string,"contracted_quantity": number,"created_at": string,"id": string,"line_key": string,"line_total_cents": number | null,"notes": string | null,"pricing_mode": string,"scope_item_id": string,"scope_name": string,"unit": string,"unit_price": number,"work_id": string
                  }
                  Insert: {
                    "contract_id": string,"contract_version_id": string,"contracted_quantity": number,"created_at"?: string,"id"?: string,"line_key": string,"line_total_cents"?: never,"notes"?: string | null,"pricing_mode": string,"scope_item_id": string,"scope_name": string,"unit": string,"unit_price": number,"work_id": string
                  }
                  Update: {
                    "contract_id"?: string,"contract_version_id"?: string,"contracted_quantity"?: number,"created_at"?: string,"id"?: string,"line_key"?: string,"line_total_cents"?: never,"notes"?: string | null,"pricing_mode"?: string,"scope_item_id"?: string,"scope_name"?: string,"unit"?: string,"unit_price"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_contract_lines_work_id_contract_id_fkey"
      columns: ["work_id","contract_id"]
isOneToOne: false
      referencedRelation: "professional_contracts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contract_lines_work_id_contract_version_id_fkey"
      columns: ["work_id","contract_version_id"]
isOneToOne: false
      referencedRelation: "professional_contract_versions"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contract_lines_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_contract_lines_work_id_scope_item_id_fkey"
      columns: ["work_id","scope_item_id"]
isOneToOne: false
      referencedRelation: "scope_items"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_contract_versions": {
                  Row: {
                    "contract_id": string,"created_at": string,"created_by": string,"id": string,"payment_terms": string,"payment_trigger": string,"reason": string,"valid_from": string,"valid_until": string | null,"version_number": number,"work_id": string
                  }
                  Insert: {
                    "contract_id": string,"created_at"?: string,"created_by"?: string,"id"?: string,"payment_terms": string,"payment_trigger"?: string,"reason": string,"valid_from": string,"valid_until"?: string | null,"version_number": number,"work_id": string
                  }
                  Update: {
                    "contract_id"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"payment_terms"?: string,"payment_trigger"?: string,"reason"?: string,"valid_from"?: string,"valid_until"?: string | null,"version_number"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_contract_versions_work_id_contract_id_fkey"
      columns: ["work_id","contract_id"]
isOneToOne: false
      referencedRelation: "professional_contracts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contract_versions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"professional_contracts": {
                  Row: {
                    "counterparty_id": string,"created_at": string,"created_by": string,"current_version_number": number,"id": string,"status": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "counterparty_id": string,"created_at"?: string,"created_by"?: string,"current_version_number"?: number,"id"?: string,"status"?: string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"current_version_number"?: number,"id"?: string,"status"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_contracts_work_id_counterparty_id_fkey"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_contracts_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"professional_measurement_lines": {
                  Row: {
                    "contract_line_id": string,"created_at": string,"id": string,"measurement_id": string,"quantity": number,"work_id": string
                  }
                  Insert: {
                    "contract_line_id": string,"created_at"?: string,"id"?: string,"measurement_id": string,"quantity": number,"work_id": string
                  }
                  Update: {
                    "contract_line_id"?: string,"created_at"?: string,"id"?: string,"measurement_id"?: string,"quantity"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_measurement_lines_work_id_contract_line_id_fkey"
      columns: ["work_id","contract_line_id"]
isOneToOne: false
      referencedRelation: "professional_contract_lines"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurement_lines_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_measurement_lines_work_id_measurement_id_fkey"
      columns: ["work_id","measurement_id"]
isOneToOne: false
      referencedRelation: "professional_measurements"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_measurement_revisions": {
                  Row: {
                    "actor_id": string,"created_at": string,"id": string,"measurement_id": string,"revision": number,"snapshot": NonNullable<Json>,"work_id": string
                  }
                  Insert: {
                    "actor_id": string,"created_at"?: string,"id"?: string,"measurement_id": string,"revision": number,"snapshot": NonNullable<Json>,"work_id": string
                  }
                  Update: {
                    "actor_id"?: string,"created_at"?: string,"id"?: string,"measurement_id"?: string,"revision"?: number,"snapshot"?: NonNullable<Json>,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_measurement_revisions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_measurement_revisions_work_id_measurement_id_fkey"
      columns: ["work_id","measurement_id"]
isOneToOne: false
      referencedRelation: "professional_measurements"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_measurements": {
                  Row: {
                    "amount_cents": number | null,"approval_event_id": string | null,"approval_key": string | null,"approved_at": string | null,"approved_by": string | null,"cancellation_event_id": string | null,"cancellation_key": string | null,"cancellation_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"contract_id": string,"contract_version_id": string,"created_at": string,"created_by": string,"due_on": string | null,"id": string,"measured_on": string,"obligation_id": string | null,"operation_id": string | null,"revision": number,"status": string,"updated_at": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents"?: number | null,"approval_event_id"?: string | null,"approval_key"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"cancellation_event_id"?: string | null,"cancellation_key"?: string | null,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"contract_id": string,"contract_version_id": string,"created_at"?: string,"created_by"?: string,"due_on"?: string | null,"id"?: string,"measured_on": string,"obligation_id"?: string | null,"operation_id"?: string | null,"revision"?: number,"status"?: string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number | null,"approval_event_id"?: string | null,"approval_key"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"cancellation_event_id"?: string | null,"cancellation_key"?: string | null,"cancellation_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"contract_id"?: string,"contract_version_id"?: string,"created_at"?: string,"created_by"?: string,"due_on"?: string | null,"id"?: string,"measured_on"?: string,"obligation_id"?: string | null,"operation_id"?: string | null,"revision"?: number,"status"?: string,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_measurements_work_id_approval_event_id_fkey"
      columns: ["work_id","approval_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurements_work_id_cancellation_event_id_fkey"
      columns: ["work_id","cancellation_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurements_work_id_contract_id_fkey"
      columns: ["work_id","contract_id"]
isOneToOne: false
      referencedRelation: "professional_contracts"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurements_work_id_contract_version_id_fkey"
      columns: ["work_id","contract_version_id"]
isOneToOne: false
      referencedRelation: "professional_contract_versions"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurements_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "professional_measurements_work_id_obligation_id_fkey"
      columns: ["work_id","obligation_id"]
isOneToOne: false
      referencedRelation: "obligations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_measurements_work_id_operation_id_fkey"
      columns: ["work_id","operation_id"]
isOneToOne: false
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"professional_profiles": {
                  Row: {
                    "counterparty_id": string,"created_at": string,"created_by": string,"email": string | null,"id": string,"notes": string | null,"phone": string | null,"specialty": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "counterparty_id": string,"created_at"?: string,"created_by"?: string,"email"?: string | null,"id"?: string,"notes"?: string | null,"phone"?: string | null,"specialty": string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"email"?: string | null,"id"?: string,"notes"?: string | null,"phone"?: string | null,"specialty"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_profiles_work_id_counterparty_id_fkey"
      columns: ["work_id","counterparty_id"]
isOneToOne: true
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "professional_profiles_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"purchasing_command_requests": {
                  Row: {
                    "action": string,"actor_id": string,"created_at": string,"id": string,"idempotency_key": string,"payload_hash": string,"result": NonNullable<Json>,"work_id": string
                  }
                  Insert: {
                    "action": string,"actor_id": string,"created_at"?: string,"id"?: string,"idempotency_key": string,"payload_hash": string,"result": NonNullable<Json>,"work_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string,"created_at"?: string,"id"?: string,"idempotency_key"?: string,"payload_hash"?: string,"result"?: NonNullable<Json>,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchasing_command_requests_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"recognition_effects": {
                  Row: {
                    "amount_delta_cents": number,"created_at": string,"finance_event_id": string,"id": string,"occurred_on": string,"operation_item_id": string,"quantity_delta": number,"work_id": string
                  }
                  Insert: {
                    "amount_delta_cents": number,"created_at"?: string,"finance_event_id": string,"id"?: string,"occurred_on": string,"operation_item_id": string,"quantity_delta": number,"work_id": string
                  }
                  Update: {
                    "amount_delta_cents"?: number,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"occurred_on"?: string,"operation_item_id"?: string,"quantity_delta"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recognition_effects_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "recognition_effects_item_work_fk"
      columns: ["work_id","operation_item_id"]
isOneToOne: false
      referencedRelation: "operation_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "recognition_effects_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"scope_items": {
                  Row: {
                    "archived_at": string | null,"category_id": string,"cost_domain": string,"created_at": string,"created_by": string,"environment_id": string | null,"id": string,"item_type": string,"name": string,"stage_id": string | null,"unit": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "archived_at"?: string | null,"category_id": string,"cost_domain"?: string,"created_at"?: string,"created_by"?: string,"environment_id"?: string | null,"id"?: string,"item_type": string,"name": string,"stage_id"?: string | null,"unit": string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"category_id"?: string,"cost_domain"?: string,"created_at"?: string,"created_by"?: string,"environment_id"?: string | null,"id"?: string,"item_type"?: string,"name"?: string,"stage_id"?: string | null,"unit"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scope_items_category_work_fk"
      columns: ["work_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "scope_items_environment_work_fk"
      columns: ["work_id","environment_id"]
isOneToOne: false
      referencedRelation: "environments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "scope_items_stage_work_fk"
      columns: ["work_id","stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "scope_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"stage_progress_heads": {
                  Row: {
                    "created_at": string,"created_by": string,"note": string | null,"percentage": number,"progress_on": string | null,"revision": number,"stage_id": string,"updated_at": string,"updated_by": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"note"?: string | null,"percentage"?: number,"progress_on"?: string | null,"revision"?: number,"stage_id": string,"updated_at"?: string,"updated_by": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"note"?: string | null,"percentage"?: number,"progress_on"?: string | null,"revision"?: number,"stage_id"?: string,"updated_at"?: string,"updated_by"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stage_progress_heads_stage_work_fk"
      columns: ["work_id","stage_id"]
isOneToOne: true
      referencedRelation: "stages"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"stage_progress_revisions": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"note": string | null,"percentage": number,"progress_on": string,"revision": number,"stage_id": string,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"note"?: string | null,"percentage": number,"progress_on": string,"revision": number,"stage_id": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"note"?: string | null,"percentage"?: number,"progress_on"?: string,"revision"?: number,"stage_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stage_progress_revisions_head_fk"
      columns: ["work_id","stage_id"]
isOneToOne: false
      referencedRelation: "stage_progress_heads"
      referencedColumns: ["work_id","stage_id"]
    }
                  ]
                },"stages": {
                  Row: {
                    "actual_end_on": string | null,"actual_start_on": string | null,"archived_at": string | null,"created_at": string,"created_by": string,"id": string,"name": string,"planned_end_on": string | null,"planned_start_on": string | null,"sort_order": number,"status": string,"updated_at": string,"version": number,"work_id": string
                  }
                  Insert: {
                    "actual_end_on"?: string | null,"actual_start_on"?: string | null,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name": string,"planned_end_on"?: string | null,"planned_start_on"?: string | null,"sort_order"?: number,"status"?: string,"updated_at"?: string,"version"?: number,"work_id": string
                  }
                  Update: {
                    "actual_end_on"?: string | null,"actual_start_on"?: string | null,"archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"planned_end_on"?: string | null,"planned_start_on"?: string | null,"sort_order"?: number,"status"?: string,"updated_at"?: string,"version"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stages_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_credit_claim_decisions": {
                  Row: {
                    "amount_cents": number,"claim_id": string,"created_at": string,"decision": string,"finance_event_id": string,"id": string,"reason": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"claim_id": string,"created_at"?: string,"decision": string,"finance_event_id": string,"id"?: string,"reason": string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"claim_id"?: string,"created_at"?: string,"decision"?: string,"finance_event_id"?: string,"id"?: string,"reason"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_credit_claim_decision_claim_work_fk"
      columns: ["work_id","claim_id"]
isOneToOne: false
      referencedRelation: "supplier_credit_claims"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claim_decision_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claim_decisions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_credit_claims": {
                  Row: {
                    "amount_cents": number,"counterparty_id": string,"created_at": string,"finance_event_id": string,"id": string,"operation_id": string,"payment_id": string,"reason": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"counterparty_id": string,"created_at"?: string,"finance_event_id": string,"id"?: string,"operation_id": string,"payment_id": string,"reason": string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"counterparty_id"?: string,"created_at"?: string,"finance_event_id"?: string,"id"?: string,"operation_id"?: string,"payment_id"?: string,"reason"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_credit_claim_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claim_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claim_operation_work_fk"
      columns: ["work_id","operation_id"]
isOneToOne: false
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claim_payment_work_fk"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_claims_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_credit_effects": {
                  Row: {
                    "counterparty_id": string,"created_at": string,"delta_cents": number,"effect_type": string,"finance_event_id": string,"id": string,"payment_id": string | null,"reason": string,"source_effect_id": string | null,"work_id": string
                  }
                  Insert: {
                    "counterparty_id": string,"created_at"?: string,"delta_cents": number,"effect_type": string,"finance_event_id": string,"id"?: string,"payment_id"?: string | null,"reason": string,"source_effect_id"?: string | null,"work_id": string
                  }
                  Update: {
                    "counterparty_id"?: string,"created_at"?: string,"delta_cents"?: number,"effect_type"?: string,"finance_event_id"?: string,"id"?: string,"payment_id"?: string | null,"reason"?: string,"source_effect_id"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_credit_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_effects_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "supplier_credit_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_payment_work_fk"
      columns: ["work_id","payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_credit_source_work_fk"
      columns: ["work_id","source_effect_id"]
isOneToOne: false
      referencedRelation: "supplier_credit_effects"
      referencedColumns: ["work_id","id"]
    }
                  ]
                },"supplier_deliveries": {
                  Row: {
                    "created_at": string,"created_by": string,"finance_event_id": string,"id": string,"notes": string,"occurred_on": string,"order_id": string,"recognized_total_cents": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"finance_event_id": string,"id"?: string,"notes"?: string,"occurred_on": string,"order_id": string,"recognized_total_cents": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"finance_event_id"?: string,"id"?: string,"notes"?: string,"occurred_on"?: string,"order_id"?: string,"recognized_total_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_deliveries_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: true
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_deliveries_order_work_fk"
      columns: ["work_id","order_id"]
isOneToOne: false
      referencedRelation: "supplier_orders"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_deliveries_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_delivery_items": {
                  Row: {
                    "created_at": string,"delivery_id": string,"id": string,"order_item_id": string,"quantity": number,"recognized_cents": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"delivery_id": string,"id"?: string,"order_item_id": string,"quantity": number,"recognized_cents": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"delivery_id"?: string,"id"?: string,"order_item_id"?: string,"quantity"?: number,"recognized_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_delivery_items_delivery_work_fk"
      columns: ["work_id","delivery_id"]
isOneToOne: false
      referencedRelation: "supplier_deliveries"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_delivery_items_order_item_work_fk"
      columns: ["work_id","order_item_id"]
isOneToOne: false
      referencedRelation: "supplier_order_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_delivery_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_order_items": {
                  Row: {
                    "created_at": string,"discount_cents": number,"effective_unit_price": number,"freight_cents": number,"gross_cents": number,"id": string,"net_cents": number,"operation_item_id": string,"order_id": string,"quantity": number,"quote_item_id": string,"quoted_unit_price": number,"work_id": string
                  }
                  Insert: {
                    "created_at"?: string,"discount_cents": number,"effective_unit_price": number,"freight_cents": number,"gross_cents": number,"id"?: string,"net_cents": number,"operation_item_id": string,"order_id": string,"quantity": number,"quote_item_id": string,"quoted_unit_price": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"discount_cents"?: number,"effective_unit_price"?: number,"freight_cents"?: number,"gross_cents"?: number,"id"?: string,"net_cents"?: number,"operation_item_id"?: string,"order_id"?: string,"quantity"?: number,"quote_item_id"?: string,"quoted_unit_price"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_order_items_operation_item_work_fk"
      columns: ["work_id","operation_item_id"]
isOneToOne: true
      referencedRelation: "operation_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_order_items_order_work_fk"
      columns: ["work_id","order_id"]
isOneToOne: false
      referencedRelation: "supplier_orders"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_order_items_quote_item_work_fk"
      columns: ["work_id","quote_item_id"]
isOneToOne: false
      referencedRelation: "supplier_quote_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_order_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_orders": {
                  Row: {
                    "confirmed_total_cents": number,"created_at": string,"created_by": string,"finance_event_id": string,"id": string,"operation_id": string,"quote_id": string,"work_id": string
                  }
                  Insert: {
                    "confirmed_total_cents": number,"created_at"?: string,"created_by"?: string,"finance_event_id": string,"id"?: string,"operation_id": string,"quote_id": string,"work_id": string
                  }
                  Update: {
                    "confirmed_total_cents"?: number,"created_at"?: string,"created_by"?: string,"finance_event_id"?: string,"id"?: string,"operation_id"?: string,"quote_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_orders_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_orders_operation_work_fk"
      columns: ["work_id","operation_id"]
isOneToOne: true
      referencedRelation: "operations"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_orders_quote_work_fk"
      columns: ["work_id","quote_id"]
isOneToOne: true
      referencedRelation: "supplier_quotes"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_orders_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_quote_decisions": {
                  Row: {
                    "decided_at": string,"decided_by": string,"decision": string,"finance_event_id": string | null,"id": string,"quote_id": string,"reason": string,"work_id": string
                  }
                  Insert: {
                    "decided_at"?: string,"decided_by"?: string,"decision": string,"finance_event_id"?: string | null,"id"?: string,"quote_id": string,"reason": string,"work_id": string
                  }
                  Update: {
                    "decided_at"?: string,"decided_by"?: string,"decision"?: string,"finance_event_id"?: string | null,"id"?: string,"quote_id"?: string,"reason"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_quote_decisions_event_work_fk"
      columns: ["work_id","finance_event_id"]
isOneToOne: false
      referencedRelation: "finance_events"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quote_decisions_quote_work_fk"
      columns: ["work_id","quote_id"]
isOneToOne: true
      referencedRelation: "supplier_quotes"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quote_decisions_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_quote_items": {
                  Row: {
                    "cost_domain_snapshot": string,"created_at": string,"id": string,"item_type_snapshot": string,"line_total_cents": number | null,"quantity": number,"quote_id": string,"scope_item_id": string,"scope_name_snapshot": string,"unit_price": number,"unit_snapshot": string,"work_id": string
                  }
                  Insert: {
                    "cost_domain_snapshot": string,"created_at"?: string,"id"?: string,"item_type_snapshot": string,"line_total_cents"?: never,"quantity": number,"quote_id": string,"scope_item_id": string,"scope_name_snapshot": string,"unit_price": number,"unit_snapshot": string,"work_id": string
                  }
                  Update: {
                    "cost_domain_snapshot"?: string,"created_at"?: string,"id"?: string,"item_type_snapshot"?: string,"line_total_cents"?: never,"quantity"?: number,"quote_id"?: string,"scope_item_id"?: string,"scope_name_snapshot"?: string,"unit_price"?: number,"unit_snapshot"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_quote_items_quote_work_fk"
      columns: ["work_id","quote_id"]
isOneToOne: false
      referencedRelation: "supplier_quotes"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quote_items_scope_work_fk"
      columns: ["work_id","scope_item_id"]
isOneToOne: false
      referencedRelation: "scope_items"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quote_items_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"supplier_quotes": {
                  Row: {
                    "counterparty_id": string,"created_at": string,"created_by": string,"discount_cents": number,"expected_delivery_on": string | null,"expires_on": string | null,"freight_cents": number,"id": string,"payment_terms": string,"quote_group_id": string,"quoted_on": string,"revision_number": number,"supersedes_quote_id": string | null,"title": string,"work_id": string
                  }
                  Insert: {
                    "counterparty_id": string,"created_at"?: string,"created_by"?: string,"discount_cents"?: number,"expected_delivery_on"?: string | null,"expires_on"?: string | null,"freight_cents"?: number,"id"?: string,"payment_terms"?: string,"quote_group_id": string,"quoted_on": string,"revision_number": number,"supersedes_quote_id"?: string | null,"title": string,"work_id": string
                  }
                  Update: {
                    "counterparty_id"?: string,"created_at"?: string,"created_by"?: string,"discount_cents"?: number,"expected_delivery_on"?: string | null,"expires_on"?: string | null,"freight_cents"?: number,"id"?: string,"payment_terms"?: string,"quote_group_id"?: string,"quoted_on"?: string,"revision_number"?: number,"supersedes_quote_id"?: string | null,"title"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "supplier_quotes_counterparty_work_fk"
      columns: ["work_id","counterparty_id"]
isOneToOne: false
      referencedRelation: "counterparties"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quotes_parent_work_fk"
      columns: ["work_id","supersedes_quote_id"]
isOneToOne: true
      referencedRelation: "supplier_quotes"
      referencedColumns: ["work_id","id"]
    },{
      foreignKeyName: "supplier_quotes_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"works": {
                  Row: {
                    "characteristics": NonNullable<Json>,"created_at": string,"created_by": string,"id": string,"name": string,"owner_id": string,"status": string,"timezone": string,"updated_at": string,"version": number
                  }
                  Insert: {
                    "characteristics"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"id"?: string,"name": string,"owner_id": string,"status"?: string,"timezone"?: string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "characteristics"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"status"?: string,"timezone"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "append_document_library_version":
{ Args: { "p_document_id": string,"p_library_item_id": string,"p_version_note": string,"p_work_id": string }; Returns: number
                           },
"apply_professional_credit":
{ Args: { "p_amount_cents": string,"p_contract_id": string,"p_credit_effect_id": string,"p_idempotency_key": string,"p_installment_id": string,"p_occurred_on": string,"p_work_id": string }; Returns: Json
                           },
"approve_professional_measurement":
{ Args: { "p_due_on": string,"p_expected_revision": number,"p_idempotency_key": string,"p_measurement_id": string,"p_work_id": string }; Returns: Json
                           },
"assistant_configuration_available":
{ Args: { "p_env_monthly_budget_usd": number,"p_work_id": string }; Returns: boolean
                           },
"budget_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"cancel_professional_measurement":
{ Args: { "p_cancelled_on": string,"p_expected_revision": number,"p_idempotency_key": string,"p_measurement_id": string,"p_reason": string,"p_work_id": string }; Returns: Json
                           },
"cancel_supplier_order_balance":
{ Args: { "p_key": string,"p_occurred_on": string,"p_order_id": string,"p_reason": string,"p_work_id": string }; Returns: Json
                           },
"claim_private_document_upload":
{ Args: { "p_document_id": string,"p_sha256_hex": string,"p_work_id": string }; Returns: string
                           },
"confirm_private_document":
{ Args: { "p_document_id": string,"p_file_size_bytes": number,"p_mime_type": string,"p_sha256_hex": string,"p_work_id": string }; Returns: string
                           },
"confirm_supplier_quote":
{ Args: { "p_key": string,"p_occurred_on": string,"p_quote_id": string,"p_work_id": string }; Returns: Json
                           },
"construction_journal_timeline":
{ Args: { "p_work_id": string }; Returns: {
              "body": string,"created_at": string,"created_by": string,"entry_id": string,"entry_type": string,"field_conditions": string,"occurred_on": string,"priority": string,"resolution_note": string,"resolved_on": string,"stage_id": string,"title": string,"weather": string
            }[]
                           },
"construction_photo_timeline":
{ Args: { "p_work_id": string }; Returns: {
              "captured_at": string,"created_at": string,"description": string,"document_id": string,"journal_entry_id": string,"photo_id": string,"stage_id": string
            }[]
                           },
"cost_reference_source_record":
{ Args: { "p_version_id": string,"p_work_id": string }; Returns: string
                           },
"create_budget_draft":
{ Args: { "p_reason": string,"p_work_id": string }; Returns: string
                           },
"create_construction_journal_entry":
{ Args: { "p_body": string,"p_entry_type": string,"p_field_conditions": string,"p_occurred_on": string,"p_priority": string,"p_stage_id": string,"p_title": string,"p_weather": string,"p_work_id": string }; Returns: Json
                           },
"create_document_library_item":
{ Args: { "p_category": string,"p_description": string,"p_document_id": string,"p_title": string,"p_version_note": string,"p_warranty_expires_on": string,"p_warranty_provider": string,"p_warranty_reference": string,"p_warranty_starts_on": string,"p_work_id": string }; Returns: string
                           },
"create_document_library_item_with_metadata":
{ Args: { "p_category": string,"p_counterparty_id": string,"p_description": string,"p_document_id": string,"p_effective_on": string,"p_environment_id": string,"p_expires_on": string,"p_stage_id": string,"p_tags": (string)[],"p_title": string,"p_version_note": string,"p_warranty_provider": string,"p_warranty_reference": string,"p_work_id": string }; Returns: string
                           },
"create_forecast_draft":
{ Args: { "p_as_of": string,"p_coverage_complete": boolean,"p_reason": string,"p_work_id": string }; Returns: string
                           },
"create_professional_measurement":
{ Args: { "p_contract_id": string,"p_lines": Json,"p_measured_on": string,"p_work_id": string }; Returns: Json
                           },
"create_supplier_quote":
{ Args: { "p_key": string,"p_payload": Json,"p_work_id": string }; Returns: Json
                           },
"current_actor_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"delete_budget_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_line_id": string,"p_work_id": string }; Returns: number
                           },
"delete_empty_work":
{ Args: { "p_work_id": string }; Returns: undefined
                           },
"document_library_settings_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"document_library_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"document_workflow_record":
{ Args: { "p_document_id": string,"p_required_status": string,"p_work_id": string }; Returns: Json
                           },
"execute_financial_command":
{ Args: { "p_command": Json,"p_key": string,"p_work_id": string }; Returns: Json
                           },
"execute_financial_command_legacy":
{ Args: { "p_command": Json,"p_key": string,"p_work_id": string }; Returns: Json
                           },
"financial_accounts_summary":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"financial_activity":
{ Args: { "p_category_id"?: string,"p_counterparty_id"?: string,"p_environment_id"?: string,"p_from"?: string,"p_limit"?: number,"p_offset"?: number,"p_stage_id"?: string,"p_to"?: string,"p_work_id": string }; Returns: Json
                           },
"financial_cost_dimensions":
{ Args: { "p_category_id"?: string,"p_counterparty_id"?: string,"p_environment_id"?: string,"p_from"?: string,"p_stage_id"?: string,"p_to"?: string,"p_work_id": string }; Returns: Json
                           },
"financial_event_detail":
{ Args: { "p_event_id": string,"p_work_id": string }; Returns: Json
                           },
"financial_payables":
{ Args: { "p_category_id"?: string,"p_counterparty_id"?: string,"p_environment_id"?: string,"p_from"?: string,"p_limit"?: number,"p_offset"?: number,"p_stage_id"?: string,"p_status"?: string,"p_to"?: string,"p_work_id": string }; Returns: Json
                           },
"financial_report_snapshot":
{ Args: { "p_category_id"?: string,"p_counterparty_id"?: string,"p_environment_id"?: string,"p_from"?: string,"p_stage_id"?: string,"p_to"?: string,"p_work_id": string }; Returns: Json
                           },
"financial_summary":
{ Args: { "p_as_of"?: string,"p_work_id": string }; Returns: Json
                           },
"find_budget_reference_code":
{ Args: { "p_code": string,"p_version_id": string,"p_work_id": string }; Returns: Json
                           },
"finish_assistant_request":
{ Args: { "p_actual_cost_usd": number,"p_input_tokens": number,"p_model": string,"p_output_tokens": number,"p_request_id": string,"p_status": string,"p_user_id": string }; Returns: boolean
                           },
"forecast_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"get_supplier_purchasing_workspace":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"import_cost_reference_version":
{ Args: { "p_dataset_id": string,"p_payload": Json,"p_work_id": string }; Returns: Json
                           },
"link_private_document":
{ Args: { "p_document_id": string,"p_finance_event_id": string,"p_operation_id": string,"p_payment_id": string,"p_work_id": string }; Returns: string
                           },
"list_cost_reference_items":
{ Args: { "p_offset"?: number,"p_query"?: string,"p_version_id": string,"p_work_id": string }; Returns: {
              "code": string,"description": string,"id": string,"unit": string,"unit_price_cents": string
            }[]
                           },
"owns_work":
{ Args: { "p_work_id": string }; Returns: boolean
                           },
"professional_overview":
{ Args: { "p_work_id": string }; Returns: Json
                           } |
{ Args: { "p_limit_per_contract": number,"p_work_id": string }; Returns: Json
                           },
"publish_budget":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_work_id": string }; Returns: string
                           },
"publish_budget_version":
{ Args: { "p_is_initial"?: boolean,"p_version_id": string,"p_work_id": string }; Returns: string
                           },
"publish_forecast":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_work_id": string }; Returns: string
                           },
"publish_forecast_version":
{ Args: { "p_version_id": string,"p_work_id": string }; Returns: string
                           },
"record_professional_advance":
{ Args: { "p_account_id": string,"p_amount_cents": string,"p_contract_id": string,"p_idempotency_key": string,"p_occurred_on": string,"p_reason": string,"p_work_id": string }; Returns: Json
                           },
"record_stage_progress":
{ Args: { "p_expected_revision": number,"p_note": string,"p_percentage": number,"p_progress_on": string,"p_stage_id": string,"p_work_id": string }; Returns: Json
                           },
"record_supplier_delivery":
{ Args: { "p_key": string,"p_order_id": string,"p_payload": Json,"p_work_id": string }; Returns: Json
                           },
"register_construction_photo":
{ Args: { "p_captured_at": string,"p_description": string,"p_document_id": string,"p_journal_entry_id": string,"p_stage_id": string,"p_work_id": string }; Returns: string
                           },
"reject_supplier_quote":
{ Args: { "p_key": string,"p_quote_id": string,"p_reason": string,"p_work_id": string }; Returns: Json
                           },
"reserve_assistant_request":
{ Args: { "p_expires_at": string,"p_input_characters": number,"p_model": string,"p_monthly_budget_usd": number,"p_provider": string,"p_request_id": string,"p_reserved_cost_usd": number,"p_user_id": string,"p_work_id": string }; Returns: string
                           },
"reserve_private_document":
{ Args: { "p_file_size_bytes": number,"p_mime_type": string,"p_original_filename": string,"p_work_id": string }; Returns: Json
                           },
"resolve_construction_occurrence":
{ Args: { "p_entry_id": string,"p_note": string,"p_work_id": string }; Returns: Json
                           },
"save_budget_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_line": Json,"p_work_id": string }; Returns: Json
                           },
"save_forecast_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_note": string,"p_remaining_cost_cents": string,"p_scope_item_id": string,"p_work_id": string }; Returns: Json
                           },
"save_professional_contract":
{ Args: { "p_contract_id": string,"p_counterparty_id": string,"p_email": string,"p_expected_version": number,"p_lines": Json,"p_payment_terms": string,"p_phone": string,"p_professional_name": string,"p_profile_notes": string,"p_reason": string,"p_specialty": string,"p_valid_from": string,"p_valid_until": string,"p_work_id": string }; Returns: Json
                           },
"set_budget_line_reference":
{ Args: { "p_apply_price"?: boolean,"p_draft_id": string,"p_expected_version": number,"p_item_id": string,"p_line_id": string,"p_work_id": string }; Returns: number
                           },
"set_document_library_notice_window":
{ Args: { "p_notice_window_days": number,"p_work_id": string }; Returns: number
                           },
"stage_progress_history":
{ Args: { "p_stage_id": string,"p_work_id": string }; Returns: {
              "created_at": string,"created_by": string,"note": string,"percentage": number,"progress_on": string,"revision": number
            }[]
                           },
"stage_progress_overview":
{ Args: { "p_work_id": string }; Returns: {
              "actual_end_on": string,"actual_start_on": string,"derived_status": string,"percentage": number,"planned_end_on": string,"planned_start_on": string,"progress_note": string,"progress_on": string,"progress_revision": number,"stage_id": string,"stage_name": string,"stage_version": number,"work_id": string
            }[]
                           },
"stage_progress_timeline":
{ Args: { "p_work_id": string }; Returns: {
              "created_at": string,"note": string,"percentage": number,"progress_on": string,"revision": number,"stage_id": string
            }[]
                           },
"update_document_library_item":
{ Args: { "p_category": string,"p_description": string,"p_library_item_id": string,"p_title": string,"p_warranty_expires_on": string,"p_warranty_provider": string,"p_warranty_reference": string,"p_warranty_starts_on": string,"p_work_id": string }; Returns: string
                           },
"update_document_library_item_with_metadata":
{ Args: { "p_category": string,"p_counterparty_id": string,"p_description": string,"p_effective_on": string,"p_environment_id": string,"p_expires_on": string,"p_library_item_id": string,"p_stage_id": string,"p_tags": (string)[],"p_title": string,"p_warranty_provider": string,"p_warranty_reference": string,"p_work_id": string }; Returns: string
                           },
"update_professional_measurement":
{ Args: { "p_expected_revision": number,"p_lines": Json,"p_measured_on": string,"p_measurement_id": string,"p_work_id": string }; Returns: Json
                           },
"update_stage_schedule":
{ Args: { "p_actual_end_on": string,"p_actual_start_on": string,"p_expected_version": number,"p_planned_end_on": string,"p_planned_start_on": string,"p_stage_id": string,"p_work_id": string }; Returns: Json
                           },
"work_export_payload":
{ Args: { "p_work_id": string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {

          }
        }
} as const
