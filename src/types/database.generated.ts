
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "budget_items": {
                  Row: {
                    "category_id": string,"created_at": string,"id": string,"owner_id": string,"planned_cents": number,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"created_at"?: string,"id"?: string,"owner_id": string,"planned_cents": number,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "category_id"?: string,"created_at"?: string,"id"?: string,"owner_id"?: string,"planned_cents"?: number,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_items_category_id_work_id_fkey"
      columns: ["category_id","work_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "budget_items_category_id_work_id_fkey"
      columns: ["category_id","work_id"]
isOneToOne: false
      referencedRelation: "work_category_totals"
      referencedColumns: ["category_id","work_id"]
    },{
      foreignKeyName: "budget_items_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"name": string,"owner_id": string,"position": number,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"name": string,"owner_id": string,"position"?: number,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"position"?: number,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"expense_creation_requests": {
                  Row: {
                    "created_at": string,"creation_key": string,"expense_id": string | null,"owner_id": string,"payload": NonNullable<Json>,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"creation_key": string,"expense_id"?: string | null,"owner_id": string,"payload": NonNullable<Json>,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"creation_key"?: string,"expense_id"?: string | null,"owner_id"?: string,"payload"?: NonNullable<Json>,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_creation_requests_expense_fkey"
      columns: ["expense_id","work_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "expense_creation_requests_work_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_items": {
                  Row: {
                    "created_at": string,"expense_id": string,"id": string,"owner_id": string,"position": number,"product_id": string,"quantity": number,"total_cents": number,"unit": string,"unit_price_cents": number,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expense_id": string,"id"?: string,"owner_id": string,"position"?: number,"product_id": string,"quantity": number,"total_cents": number,"unit": string,"unit_price_cents": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string,"id"?: string,"owner_id"?: string,"position"?: number,"product_id"?: string,"quantity"?: number,"total_cents"?: number,"unit"?: string,"unit_price_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_items_expense_id_work_id_fkey"
      columns: ["expense_id","work_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "expense_items_product_id_work_id_fkey"
      columns: ["product_id","work_id"]
isOneToOne: false
      referencedRelation: "work_products"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "expense_items_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"expense_payments": {
                  Row: {
                    "amount_cents": number,"corrects_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"expense_id": string,"id": string,"method": string | null,"notes": string | null,"owner_id": string,"paid_on": string,"request_key": string,"reversal_reason": string | null,"reversed_at": string | null,"reversed_by": string | null,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"corrects_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"expense_id": string,"id"?: string,"method"?: string | null,"notes"?: string | null,"owner_id": string,"paid_on": string,"request_key": string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"corrects_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"expense_id"?: string,"id"?: string,"method"?: string | null,"notes"?: string | null,"owner_id"?: string,"paid_on"?: string,"request_key"?: string,"reversal_reason"?: string | null,"reversed_at"?: string | null,"reversed_by"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_payments_corrects_id_expense_id_fkey"
      columns: ["corrects_id","expense_id"]
isOneToOne: false
      referencedRelation: "expense_payments"
      referencedColumns: ["id","expense_id"]
    },{
      foreignKeyName: "expense_payments_expense_id_work_id_fkey"
      columns: ["expense_id","work_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "expense_payments_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount_cents": number,"category_id": string,"counterparty": string | null,"created_at": string,"created_by": string | null,"description": string,"due_on": string | null,"id": string,"installment_count": number | null,"installment_group": string | null,"installment_number": number | null,"notes": string | null,"occurred_on": string,"owner_id": string,"paid": boolean,"paid_cents": number,"partial": boolean,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category_id": string,"counterparty"?: string | null,"created_at"?: string,"created_by"?: string | null,"description": string,"due_on"?: string | null,"id"?: string,"installment_count"?: number | null,"installment_group"?: string | null,"installment_number"?: number | null,"notes"?: string | null,"occurred_on"?: string,"owner_id": string,"paid"?: boolean,"paid_cents"?: number,"partial"?: boolean,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"category_id"?: string,"counterparty"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string,"due_on"?: string | null,"id"?: string,"installment_count"?: number | null,"installment_group"?: string | null,"installment_number"?: number | null,"notes"?: string | null,"occurred_on"?: string,"owner_id"?: string,"paid"?: boolean,"paid_cents"?: number,"partial"?: boolean,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_category_id_work_id_fkey"
      columns: ["category_id","work_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "expenses_category_id_work_id_fkey"
      columns: ["category_id","work_id"]
isOneToOne: false
      referencedRelation: "work_category_totals"
      referencedColumns: ["category_id","work_id"]
    },{
      foreignKeyName: "expenses_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"notification_prefs": {
                  Row: {
                    "days_before": number,"enabled": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "days_before"?: number,"enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "days_before"?: number,"enabled"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"professional_agreements": {
                  Row: {
                    "agreed_cents": number,"created_at": string,"id": string,"kind": string,"name": string,"owner_id": string,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreed_cents": number,"created_at"?: string,"id"?: string,"kind": string,"name": string,"owner_id"?: string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "agreed_cents"?: number,"created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"owner_id"?: string,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "professional_agreements_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"p256dh": string,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [

                  ]
                },"receipts": {
                  Row: {
                    "content_sha256": string | null,"created_at": string,"expense_id": string,"id": string,"mime_type": string,"owner_id": string,"size_bytes": number,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_sha256"?: string | null,"created_at"?: string,"expense_id": string,"id"?: string,"mime_type": string,"owner_id": string,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "content_sha256"?: string | null,"created_at"?: string,"expense_id"?: string,"id"?: string,"mime_type"?: string,"owner_id"?: string,"size_bytes"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipts_expense_id_owner_id_fkey"
      columns: ["expense_id","owner_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_diary_entries": {
                  Row: {
                    "created_at": string,"created_by": string | null,"entry_on": string,"id": string,"note": string,"owner_id": string,"progress_pct": number | null,"updated_at": string,"weather": string | null,"work_id": string,"workers": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"entry_on"?: string,"id"?: string,"note": string,"owner_id": string,"progress_pct"?: number | null,"updated_at"?: string,"weather"?: string | null,"work_id": string,"workers"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"entry_on"?: string,"id"?: string,"note"?: string,"owner_id"?: string,"progress_pct"?: number | null,"updated_at"?: string,"weather"?: string | null,"work_id"?: string,"workers"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_diary_entries_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_files": {
                  Row: {
                    "created_at": string,"created_by": string | null,"doc_type": string | null,"expires_on": string | null,"id": string,"kind": string,"mime_type": string,"owner_id": string,"ref_id": string | null,"size_bytes": number,"storage_path": string,"title": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"doc_type"?: string | null,"expires_on"?: string | null,"id"?: string,"kind": string,"mime_type": string,"owner_id": string,"ref_id"?: string | null,"size_bytes": number,"storage_path": string,"title": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"doc_type"?: string | null,"expires_on"?: string | null,"id"?: string,"kind"?: string,"mime_type"?: string,"owner_id"?: string,"ref_id"?: string | null,"size_bytes"?: number,"storage_path"?: string,"title"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_files_ref_id_work_id_fkey"
      columns: ["ref_id","work_id"]
isOneToOne: false
      referencedRelation: "work_diary_entries"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_files_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"expires_at": string,"invitee_email": string | null,"owner_id": string,"role": string,"token": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"expires_at"?: string,"invitee_email"?: string | null,"owner_id"?: string,"role"?: string,"token"?: string,"work_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"expires_at"?: string,"invitee_email"?: string | null,"owner_id"?: string,"role"?: string,"token"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_invites_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_measurements": {
                  Row: {
                    "agreement_id": string,"amount_cents": number,"created_at": string,"expense_id": string | null,"id": string,"measured_on": string,"note": string | null,"owner_id": string,"percent_cumulative": number,"released_at": string | null,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "agreement_id": string,"amount_cents": number,"created_at"?: string,"expense_id"?: string | null,"id"?: string,"measured_on"?: string,"note"?: string | null,"owner_id": string,"percent_cumulative": number,"released_at"?: string | null,"work_id": string
                  }
                  Update: {
                    "agreement_id"?: string,"amount_cents"?: number,"created_at"?: string,"expense_id"?: string | null,"id"?: string,"measured_on"?: string,"note"?: string | null,"owner_id"?: string,"percent_cumulative"?: number,"released_at"?: string | null,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_measurements_agreement_id_work_id_fkey"
      columns: ["agreement_id","work_id"]
isOneToOne: false
      referencedRelation: "professional_agreements"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_measurements_expense_id_owner_id_fkey"
      columns: ["expense_id","owner_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","owner_id"]
    },{
      foreignKeyName: "work_measurements_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_members_work_id_fkey"
      columns: ["work_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id"]
    }
                  ]
                },"work_phases": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string,"percent_done": number,"planned_end": string,"planned_start": string,"position": number,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id": string,"percent_done"?: number,"planned_end": string,"planned_start": string,"position"?: number,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"percent_done"?: number,"planned_end"?: string,"planned_start"?: string,"position"?: number,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_phases_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_products": {
                  Row: {
                    "created_at": string,"created_by": string | null,"default_category_id": string | null,"default_unit": string,"id": string,"name": string,"normalized_name": string,"owner_id": string,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"default_category_id"?: string | null,"default_unit"?: string,"id"?: string,"name": string,"normalized_name": string,"owner_id": string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"default_category_id"?: string | null,"default_unit"?: string,"id"?: string,"name"?: string,"normalized_name"?: string,"owner_id"?: string,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_products_default_category_id_work_id_fkey"
      columns: ["default_category_id","work_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_products_default_category_id_work_id_fkey"
      columns: ["default_category_id","work_id"]
isOneToOne: false
      referencedRelation: "work_category_totals"
      referencedColumns: ["category_id","work_id"]
    },{
      foreignKeyName: "work_products_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_public_links": {
                  Row: {
                    "created_at": string,"expires_at": string | null,"owner_id": string,"show_budget": boolean,"show_categories": boolean,"show_progress": boolean,"show_totals": boolean,"title": string | null,"token": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string | null,"owner_id"?: string,"show_budget"?: boolean,"show_categories"?: boolean,"show_progress"?: boolean,"show_totals"?: boolean,"title"?: string | null,"token"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string | null,"owner_id"?: string,"show_budget"?: boolean,"show_categories"?: boolean,"show_progress"?: boolean,"show_totals"?: boolean,"title"?: string | null,"token"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_public_links_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_quote_offers": {
                  Row: {
                    "chosen": boolean,"created_at": string,"delivery_days": number | null,"id": string,"note": string | null,"owner_id": string,"quote_id": string,"supplier": string,"total_cents": number,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chosen"?: boolean,"created_at"?: string,"delivery_days"?: number | null,"id"?: string,"note"?: string | null,"owner_id": string,"quote_id": string,"supplier": string,"total_cents": number,"work_id": string
                  }
                  Update: {
                    "chosen"?: boolean,"created_at"?: string,"delivery_days"?: number | null,"id"?: string,"note"?: string | null,"owner_id"?: string,"quote_id"?: string,"supplier"?: string,"total_cents"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_quote_offers_quote_id_work_id_fkey"
      columns: ["quote_id","work_id"]
isOneToOne: false
      referencedRelation: "work_quotes"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_quote_offers_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_quotes": {
                  Row: {
                    "created_at": string,"expense_id": string | null,"id": string,"item": string,"launched_at": string | null,"owner_id": string,"quantity": number,"status": string,"unit": string,"updated_at": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expense_id"?: string | null,"id"?: string,"item": string,"launched_at"?: string | null,"owner_id": string,"quantity"?: number,"status"?: string,"unit"?: string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string | null,"id"?: string,"item"?: string,"launched_at"?: string | null,"owner_id"?: string,"quantity"?: number,"status"?: string,"unit"?: string,"updated_at"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_quotes_expense_id_work_id_fkey"
      columns: ["expense_id","work_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_quotes_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_stock_items": {
                  Row: {
                    "created_at": string,"id": string,"min_qty": number,"name": string,"owner_id": string,"unit": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"min_qty"?: number,"name": string,"owner_id": string,"unit"?: string,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"min_qty"?: number,"name"?: string,"owner_id"?: string,"unit"?: string,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_stock_items_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"work_stock_moves": {
                  Row: {
                    "created_at": string,"expense_id": string | null,"id": string,"item_id": string,"kind": string,"moved_on": string,"note": string | null,"owner_id": string,"qty": number,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expense_id"?: string | null,"id"?: string,"item_id": string,"kind": string,"moved_on"?: string,"note"?: string | null,"owner_id": string,"qty": number,"work_id": string
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string | null,"id"?: string,"item_id"?: string,"kind"?: string,"moved_on"?: string,"note"?: string | null,"owner_id"?: string,"qty"?: number,"work_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_stock_moves_expense_id_work_id_fkey"
      columns: ["expense_id","work_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_stock_moves_item_id_work_id_fkey"
      columns: ["item_id","work_id"]
isOneToOne: false
      referencedRelation: "work_stock_balance"
      referencedColumns: ["item_id","work_id"]
    },{
      foreignKeyName: "work_stock_moves_item_id_work_id_fkey"
      columns: ["item_id","work_id"]
isOneToOne: false
      referencedRelation: "work_stock_items"
      referencedColumns: ["id","work_id"]
    },{
      foreignKeyName: "work_stock_moves_work_id_owner_id_fkey"
      columns: ["work_id","owner_id"]
isOneToOne: false
      referencedRelation: "works"
      referencedColumns: ["id","owner_id"]
    }
                  ]
                },"works": {
                  Row: {
                    "created_at": string,"expected_end_on": string | null,"id": string,"name": string,"owner_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expected_end_on"?: string | null,"id"?: string,"name": string,"owner_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"expected_end_on"?: string | null,"id"?: string,"name"?: string,"owner_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            "work_category_totals": {
                  Row: {
                    "category_id": string,"kind": string,"name": string,"paid_cents": number | null,"pending_cents": number | null,"planned_cents": number | null,"position": number,"spent_cents": number | null,"work_id": string
                  }
                  ComputedFields: never
                  Relationships: [

                  ]
                },"work_counterparties": {
                  Row: {
                    "counterparty": string | null,"work_id": string
                  }
                  ComputedFields: never
                  Relationships: [

                  ]
                },"work_month_totals": {
                  Row: {
                    "expense_count": number | null,"month": string | null,"paid_cents": number | null,"pending_cents": number | null,"spent_cents": number | null,"work_id": string
                  }
                  ComputedFields: never
                  Relationships: [

                  ]
                },"work_stock_balance": {
                  Row: {
                    "balance": number | null,"item_id": string,"min_qty": number,"name": string,"unit": string,"work_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "balance"?: never,"item_id"?: string | null,"min_qty"?: number | null,"name"?: string | null,"unit"?: string | null,"work_id"?: string | null
                         }
                        Update: {
                           "balance"?: never,"item_id"?: string | null,"min_qty"?: number | null,"name"?: string | null,"unit"?: string | null,"work_id"?: string | null
                         }
                        Relationships: [

                  ]
                }
          }
          Functions: {
            "accept_work_invite":
{ Args: { "p_token": string }; Returns: string
                           },
"choose_quote_offer":
{ Args: { "p_offer_id": string }; Returns: undefined
                           },
"claim_due_alerts":
{ Args: { "p_secret": string }; Returns: {
              "o_count": number,"o_days_before": number,"o_endpoints": Json,"o_expense_ids": (string)[],"o_kind": string,"o_total_cents": number,"o_user_id": string,"o_work_id": string,"o_work_name": string
            }[]
                           },
"consume_ai_call":
{ Args: { "p_global_limit": number,"p_user_limit": number }; Returns: boolean
                           },
"create_expense_once":
{ Args: { "p_creation_key": string,"p_rows": Json }; Returns: string
                           },
"delete_empty_work":
{ Args: { "p_work_id": string }; Returns: string
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"drop_dead_subscriptions":
{ Args: { "p_endpoints": (string)[],"p_secret": string }; Returns: number
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_public_summary":
{ Args: { "p_token": string }; Returns: Json
                           },
"get_work_summary":
{ Args: { "p_work_id": string }; Returns: Json
                           },
"launch_quote_offer":
{ Args: { "p_category_id": string,"p_due_on": string,"p_occurred_on": string,"p_quote_id": string,"p_work_id": string }; Returns: string
                           },
"list_expenses_filtered":
{ Args: { "p_category_id"?: string,"p_month"?: string,"p_page"?: number,"p_product_id"?: string,"p_search"?: string,"p_situation"?: string,"p_work_id": string }; Returns: Json
                           },
"list_expenses_page":
{ Args: { "p_category_id"?: string,"p_month"?: string,"p_page"?: number,"p_situation"?: string,"p_work_id": string }; Returns: Json
                           },
"list_work_product_catalog":
{ Args: { "p_include_last_price"?: boolean,"p_work_id": string }; Returns: {
              "default_category_id": string,"default_unit": string,"id": string,"last_unit_price_cents": number,"name": string
            }[]
                           },
"list_work_product_summary":
{ Args: { "p_category_id"?: string,"p_month"?: string,"p_situation"?: string,"p_work_id": string }; Returns: Json
                           },
"list_work_spent_totals":
{ Args: Record<PropertyKey, never>; Returns: {
              "spent_cents": number,"work_id": string
            }[]
                           },
"mark_due_alerts_sent":
{ Args: { "p_expense_ids": (string)[],"p_kind": string,"p_secret": string }; Returns: number
                           },
"merge_work_products":
{ Args: { "p_source_id": string,"p_target_id": string,"p_work_id": string }; Returns: undefined
                           },
"register_expense_payment":
{ Args: { "p_amount_cents": number,"p_corrects_id"?: string,"p_description"?: string,"p_expense_id": string,"p_method"?: string,"p_notes"?: string,"p_paid_on": string,"p_request_key": string }; Returns: string
                           },
"release_due_alerts":
{ Args: { "p_expense_ids": (string)[],"p_kind": string,"p_secret": string }; Returns: number
                           },
"release_work_measurement":
{ Args: { "p_category_id": string,"p_due_on": string,"p_measurement_id": string,"p_occurred_on": string,"p_work_id": string }; Returns: string
                           },
"rename_work_product":
{ Args: { "p_default_category_id"?: string,"p_default_unit": string,"p_name": string,"p_product_id": string,"p_work_id": string }; Returns: undefined
                           },
"reverse_expense_payment":
{ Args: { "p_payment_id": string,"p_reason"?: string }; Returns: string
                           },
"save_expense_items":
{ Args: { "p_expense_id": string,"p_items": Json,"p_work_id": string }; Returns: undefined
                           },
"save_professional_agreement":
{ Args: { "p_agreed_cents": number,"p_kind": string,"p_name": string,"p_owner_id": string,"p_work_id": string }; Returns: string
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"update_expense_with_items":
{ Args: { "p_expense_id": string,"p_items": Json,"p_row": Json,"p_work_id": string }; Returns: undefined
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
