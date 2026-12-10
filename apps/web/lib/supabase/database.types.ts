export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type CaseCategory = 'code' | 'design' | 'text'
export type CaseVerdict = 'GUILTY' | 'CASE DISMISSED'

export interface Database {
  public: {
    Tables: {
      cases: {
        Row: {
          id: string
          user_id: string | null
          defendant_name: string
          category: CaseCategory
          source_url: string | null
          evidence_text: string | null
          evidence_image_url: string | null
          charges: Json
          verdict: CaseVerdict | null
          sentence: string | null
          fine_usd: number
          one_liner: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id?: string | null
          defendant_name?: string
          category: CaseCategory
          source_url?: string | null
          evidence_text?: string | null
          evidence_image_url?: string | null
          charges?: Json
          verdict?: CaseVerdict | null
          sentence?: string | null
          fine_usd?: number
          one_liner?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string | null
          defendant_name?: string
          category?: CaseCategory
          source_url?: string | null
          evidence_text?: string | null
          evidence_image_url?: string | null
          charges?: Json
          verdict?: CaseVerdict | null
          sentence?: string | null
          fine_usd?: number
          one_liner?: string | null
          created_at?: string
        }
        Relationships: []
      }
      judge_notes: {
        Row: {
          id: string
          case_id: string
          severity_score: number | null
          internal_note: string | null
          created_at: string
        }
        Insert: {
          id?: string
          case_id: string
          severity_score?: number | null
          internal_note?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          case_id?: string
          severity_score?: number | null
          internal_note?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'judge_notes_case_id_fkey'
            columns: ['case_id']
            isOneToOne: false
            referencedRelation: 'cases'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: {
      find_precedent_case: {
        Args: {
          p_category: CaseCategory
          p_charges_text: string
          p_exclude_case_id?: string | null
        }
        Returns: {
          id: string
          defendant_name: string
          charges: Json
          similarity_score: number
        }[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type CaseRow = Database['public']['Tables']['cases']['Row']
export type CaseInsert = Database['public']['Tables']['cases']['Insert']
export type JudgeNoteRow = Database['public']['Tables']['judge_notes']['Row']
export type PrecedentCase =
  Database['public']['Functions']['find_precedent_case']['Returns'][number]
