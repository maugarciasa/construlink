
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "budget_items": {
                  Row: {
                    "category_id": string,"created_at": string,"id": string,"owner_id": string,"planned_cents": number,"updated_at": string,"work_id": string
                  }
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
                },"expenses": {
                  Row: {
                    "amount_cents": number,"category_id": string,"counterparty": string | null,"created_at": string,"description": string,"id": string,"notes": string | null,"occurred_on": string,"owner_id": string,"updated_at": string,"work_id": string
                  }
                  Insert: {
                    "amount_cents": number,"category_id": string,"counterparty"?: string | null,"created_at"?: string,"description": string,"id"?: string,"notes"?: string | null,"occurred_on"?: string,"owner_id": string,"updated_at"?: string,"work_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"category_id"?: string,"counterparty"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"notes"?: string | null,"occurred_on"?: string,"owner_id"?: string,"updated_at"?: string,"work_id"?: string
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
                },"receipts": {
                  Row: {
                    "created_at": string,"expense_id": string,"id": string,"mime_type": string,"owner_id": string,"size_bytes": number,"storage_path": string
                  }
                  Insert: {
                    "created_at"?: string,"expense_id": string,"id"?: string,"mime_type": string,"owner_id": string,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string,"id"?: string,"mime_type"?: string,"owner_id"?: string,"size_bytes"?: number,"storage_path"?: string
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
                },"works": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string,"status": string,"updated_at": string
                  }
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            "work_category_totals": {
                  Row: {
                    "category_id": string | null,"kind": string | null,"name": string | null,"planned_cents": number | null,"position": number | null,"spent_cents": number | null,"work_id": string | null
                  }
                  Insert: {
                           "category_id"?: string | null,"kind"?: string | null,"name"?: string | null,"planned_cents"?: never,"position"?: number | null,"spent_cents"?: never,"work_id"?: string | null
                         }
                        Update: {
                           "category_id"?: string | null,"kind"?: string | null,"name"?: string | null,"planned_cents"?: never,"position"?: number | null,"spent_cents"?: never,"work_id"?: string | null
                         }
                        Relationships: [

                  ]
                },"work_month_totals": {
                  Row: {
                    "expense_count": number | null,"month": string | null,"spent_cents": number | null,"work_id": string | null
                  }
                  Relationships: [

                  ]
                }
          }
          Functions: {
            [_ in never]: never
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
