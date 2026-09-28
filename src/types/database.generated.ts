
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "audit_log": {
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
                    "budget_version_id": string,"category_id_snapshot": string,"category_name_snapshot": string,"cost_domain_snapshot": string,"created_at": string,"created_by": string,"environment_id_snapshot": string | null,"environment_name_snapshot": string | null,"id": string,"item_type_snapshot": string,"line_total_cents": number | null,"notes": string | null,"quantity": number,"scope_item_id": string,"scope_name_snapshot": string,"stage_id_snapshot": string | null,"stage_name_snapshot": string | null,"unit": string,"unit_price": number,"work_id": string
                  }
                  Insert: {
                    "budget_version_id": string,"category_id_snapshot": string,"category_name_snapshot": string,"cost_domain_snapshot": string,"created_at"?: string,"created_by"?: string,"environment_id_snapshot"?: string | null,"environment_name_snapshot"?: string | null,"id"?: string,"item_type_snapshot": string,"line_total_cents"?: never,"notes"?: string | null,"quantity": number,"scope_item_id": string,"scope_name_snapshot": string,"stage_id_snapshot"?: string | null,"stage_name_snapshot"?: string | null,"unit": string,"unit_price": number,"work_id": string
                  }
                  Update: {
                    "budget_version_id"?: string,"category_id_snapshot"?: string,"category_name_snapshot"?: string,"cost_domain_snapshot"?: string,"created_at"?: string,"created_by"?: string,"environment_id_snapshot"?: string | null,"environment_name_snapshot"?: string | null,"id"?: string,"item_type_snapshot"?: string,"line_total_cents"?: never,"notes"?: string | null,"quantity"?: number,"scope_item_id"?: string,"scope_name_snapshot"?: string,"stage_id_snapshot"?: string | null,"stage_name_snapshot"?: string | null,"unit"?: string,"unit_price"?: number,"work_id"?: string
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
            "budget_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"create_budget_draft":
{ Args: { "p_reason": string,"p_work_id": string }; Returns: string
                           },
"create_forecast_draft":
{ Args: { "p_as_of": string,"p_coverage_complete": boolean,"p_reason": string,"p_work_id": string }; Returns: string
                           },
"current_actor_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"delete_budget_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_line_id": string,"p_work_id": string }; Returns: number
                           },
"execute_financial_command":
{ Args: { "p_command": Json,"p_key": string,"p_work_id": string }; Returns: Json
                           },
"forecast_snapshot":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"owns_work":
{ Args: { "p_work_id": string }; Returns: boolean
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
"save_budget_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_line": Json,"p_work_id": string }; Returns: Json
                           },
"save_forecast_line":
{ Args: { "p_draft_id": string,"p_expected_version": number,"p_note": string,"p_remaining_cost_cents": string,"p_scope_item_id": string,"p_work_id": string }; Returns: Json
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
