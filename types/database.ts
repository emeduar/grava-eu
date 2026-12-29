export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      action_items: {
        Row: {
          ai_generated: boolean
          assignee_id: string | null
          assignee_name: string | null
          completed_at: string | null
          confirmed_at: string | null
          created_at: string
          created_by: string
          description: string | null
          due_at: string | null
          due_text: string | null
          evidence: Json
          id: string
          meeting_id: string | null
          notes: string | null
          organization_id: string
          priority: Database["public"]["Enums"]["task_priority"]
          source_speaker_id: string | null
          start_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          summary_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          ai_generated?: boolean
          assignee_id?: string | null
          assignee_name?: string | null
          completed_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          due_at?: string | null
          due_text?: string | null
          evidence?: Json
          id?: string
          meeting_id?: string | null
          notes?: string | null
          organization_id: string
          priority?: Database["public"]["Enums"]["task_priority"]
          source_speaker_id?: string | null
          start_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          summary_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          ai_generated?: boolean
          assignee_id?: string | null
          assignee_name?: string | null
          completed_at?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          due_at?: string | null
          due_text?: string | null
          evidence?: Json
          id?: string
          meeting_id?: string | null
          notes?: string | null
          organization_id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          source_speaker_id?: string | null
          start_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          summary_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_items_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_items_source_speaker_id_fkey"
            columns: ["source_speaker_id"]
            isOneToOne: false
            referencedRelation: "meeting_speakers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_items_summary_id_fkey"
            columns: ["summary_id"]
            isOneToOne: false
            referencedRelation: "summaries"
            referencedColumns: ["id"]
          },
        ]
      }
      api_idempotency: {
        Row: {
          created_at: string
          idem_key: string
          key_id: string
          request_hash: string
          response: Json
          status: number
        }
        Insert: {
          created_at?: string
          idem_key: string
          key_id: string
          request_hash: string
          response: Json
          status: number
        }
        Update: {
          created_at?: string
          idem_key?: string
          key_id?: string
          request_hash?: string
          response?: Json
          status?: number
        }
        Relationships: [
          {
            foreignKeyName: "api_idempotency_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          key_hash: string
          last_used_at: string | null
          last_used_via: string | null
          name: string
          organization_id: string
          prefix: string
          revoked_at: string | null
          scopes: string[]
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          key_hash: string
          last_used_at?: string | null
          last_used_via?: string | null
          name: string
          organization_id: string
          prefix: string
          revoked_at?: string | null
          scopes?: string[]
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          key_hash?: string
          last_used_at?: string | null
          last_used_via?: string | null
          name?: string
          organization_id?: string
          prefix?: string
          revoked_at?: string | null
          scopes?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_rate_limits: {
        Row: {
          hits: number
          key_id: string
          window_start: string
        }
        Insert: {
          hits?: number
          key_id: string
          window_start: string
        }
        Update: {
          hits?: number
          key_id?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_rate_limits_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: number
          ip_address: unknown
          metadata: Json
          organization_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip_address?: unknown
          metadata?: Json
          organization_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip_address?: unknown
          metadata?: Json
          organization_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          browser: string | null
          created_at: string
          first_seen_at: string
          id: string
          is_pwa: boolean
          label: string | null
          last_seen_at: string
          platform: string | null
          revoked_at: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          browser?: string | null
          created_at?: string
          first_seen_at?: string
          id?: string
          is_pwa?: boolean
          label?: string | null
          last_seen_at?: string
          platform?: string | null
          revoked_at?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          browser?: string | null
          created_at?: string
          first_seen_at?: string
          id?: string
          is_pwa?: boolean
          label?: string | null
          last_seen_at?: string
          platform?: string | null
          revoked_at?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      document_versions: {
        Row: {
          content_md: string
          created_at: string
          created_by: string | null
          id: string
          meeting_id: string
          minutes_id: string
          note: string | null
          organization_id: string
          source: string
          version: number
        }
        Insert: {
          content_md: string
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_id: string
          minutes_id: string
          note?: string | null
          organization_id: string
          source: string
          version: number
        }
        Update: {
          content_md?: string
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_id?: string
          minutes_id?: string
          note?: string | null
          organization_id?: string
          source?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_versions_minutes_id_fkey"
            columns: ["minutes_id"]
            isOneToOne: false
            referencedRelation: "meeting_minutes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
          owner_id: string
          parent_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
          owner_id?: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_locations: {
        Row: {
          accuracy_m: number | null
          captured_at: string
          city: string | null
          created_at: string
          label: string | null
          lat: number
          lng: number
          meeting_id: string
          owner_id: string
        }
        Insert: {
          accuracy_m?: number | null
          captured_at?: string
          city?: string | null
          created_at?: string
          label?: string | null
          lat: number
          lng: number
          meeting_id: string
          owner_id: string
        }
        Update: {
          accuracy_m?: number | null
          captured_at?: string
          city?: string | null
          created_at?: string
          label?: string | null
          lat?: number
          lng?: number
          meeting_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_locations_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_minutes: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_version: number | null
          created_at: string
          current_version: number
          footer_text: string | null
          header_text: string | null
          id: string
          is_test: boolean
          meeting_id: string
          needs_review: boolean
          number: string
          organization_id: string
          status: Database["public"]["Enums"]["minutes_status"]
          template: string
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_version?: number | null
          created_at?: string
          current_version?: number
          footer_text?: string | null
          header_text?: string | null
          id?: string
          is_test?: boolean
          meeting_id: string
          needs_review?: boolean
          number: string
          organization_id: string
          status?: Database["public"]["Enums"]["minutes_status"]
          template?: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_version?: number | null
          created_at?: string
          current_version?: number
          footer_text?: string | null
          header_text?: string | null
          id?: string
          is_test?: boolean
          meeting_id?: string
          needs_review?: boolean
          number?: string
          organization_id?: string
          status?: Database["public"]["Enums"]["minutes_status"]
          template?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_minutes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_minutes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_shares: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          meeting_id: string
          organization_id: string
          permission: Database["public"]["Enums"]["share_permission"]
          revoked_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          meeting_id: string
          organization_id: string
          permission?: Database["public"]["Enums"]["share_permission"]
          revoked_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          meeting_id?: string
          organization_id?: string
          permission?: Database["public"]["Enums"]["share_permission"]
          revoked_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_shares_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_shares_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_speakers: {
        Row: {
          color_index: number
          created_at: string
          id: string
          label: string
          meeting_id: string
          merged_into: string | null
          organization_id: string
          participant_id: string | null
          provider_label: string | null
          transcript_id: string | null
          updated_at: string
        }
        Insert: {
          color_index?: number
          created_at?: string
          id?: string
          label: string
          meeting_id: string
          merged_into?: string | null
          organization_id: string
          participant_id?: string | null
          provider_label?: string | null
          transcript_id?: string | null
          updated_at?: string
        }
        Update: {
          color_index?: number
          created_at?: string
          id?: string
          label?: string
          meeting_id?: string
          merged_into?: string | null
          organization_id?: string
          participant_id?: string | null
          provider_label?: string | null
          transcript_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_speakers_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_speakers_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "meeting_speakers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_speakers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_speakers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_speakers_transcript_id_fkey"
            columns: ["transcript_id"]
            isOneToOne: false
            referencedRelation: "transcripts"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_tags: {
        Row: {
          created_at: string
          meeting_id: string
          tag_id: string
        }
        Insert: {
          created_at?: string
          meeting_id: string
          tag_id: string
        }
        Update: {
          created_at?: string
          meeting_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_tags_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          archived_at: string | null
          created_at: string
          deleted_at: string | null
          duration_seconds: number | null
          folder_id: string | null
          id: string
          is_favorite: boolean
          organization_id: string
          owner_id: string
          sequence_number: number | null
          source: Database["public"]["Enums"]["meeting_source"]
          started_at: string | null
          status: Database["public"]["Enums"]["meeting_status"]
          title: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          deleted_at?: string | null
          duration_seconds?: number | null
          folder_id?: string | null
          id?: string
          is_favorite?: boolean
          organization_id: string
          owner_id: string
          sequence_number?: number | null
          source?: Database["public"]["Enums"]["meeting_source"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["meeting_status"]
          title?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          deleted_at?: string | null
          duration_seconds?: number | null
          folder_id?: string | null
          id?: string
          is_favorite?: boolean
          organization_id?: string
          owner_id?: string
          sequence_number?: number | null
          source?: Database["public"]["Enums"]["meeting_source"]
          started_at?: string | null
          status?: Database["public"]["Enums"]["meeting_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          author_id: string
          body: string | null
          client_ref: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["note_kind"]
          meeting_id: string
          offset_seconds: number
          organization_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          body?: string | null
          client_ref?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["note_kind"]
          meeting_id: string
          offset_seconds?: number
          organization_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string | null
          client_ref?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["note_kind"]
          meeting_id?: string
          offset_seconds?: number
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          organization_id: string
          role: Database["public"]["Enums"]["org_role"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["org_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["org_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_personal: boolean
          name: string
          plan_id: string
          slug: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_personal?: boolean
          name: string
          plan_id?: string
          slug?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_personal?: boolean
          name?: string
          plan_id?: string
          slug?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      participants: {
        Row: {
          company: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          organization_id: string
          owner_id: string
          role_title: string | null
          updated_at: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          organization_id: string
          owner_id: string
          role_title?: string | null
          updated_at?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string
          role_title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participants_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          audio_retention_days: number | null
          created_at: string
          currency: string
          id: string
          is_public: boolean
          max_batch_files: number
          max_duration_seconds: number
          max_file_bytes: number
          monthly_minutes: number
          name: string
          per_seat: boolean
          phase: number
          price_cents: number
          sort_order: number
          storage_bytes: number
          updated_at: string
        }
        Insert: {
          audio_retention_days?: number | null
          created_at?: string
          currency?: string
          id: string
          is_public?: boolean
          max_batch_files?: number
          max_duration_seconds: number
          max_file_bytes: number
          monthly_minutes: number
          name: string
          per_seat?: boolean
          phase?: number
          price_cents?: number
          sort_order?: number
          storage_bytes: number
          updated_at?: string
        }
        Update: {
          audio_retention_days?: number | null
          created_at?: string
          currency?: string
          id?: string
          is_public?: boolean
          max_batch_files?: number
          max_duration_seconds?: number
          max_file_bytes?: number
          monthly_minutes?: number
          name?: string
          per_seat?: boolean
          phase?: number
          price_cents?: number
          sort_order?: number
          storage_bytes?: number
          updated_at?: string
        }
        Relationships: []
      }
      processing_errors: {
        Row: {
          attempt: number
          created_at: string
          error_code: string
          id: number
          job_id: string
          message: string | null
          organization_id: string
        }
        Insert: {
          attempt: number
          created_at?: string
          error_code: string
          id?: never
          job_id: string
          message?: string | null
          organization_id: string
        }
        Update: {
          attempt?: number
          created_at?: string
          error_code?: string
          id?: never
          job_id?: string
          message?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "processing_errors_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "processing_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processing_errors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      processing_jobs: {
        Row: {
          attempts: number
          created_at: string
          created_by: string | null
          external_run_id: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          kind: Database["public"]["Enums"]["job_kind"]
          last_error: string | null
          max_attempts: number
          meeting_id: string
          organization_id: string
          payload: Json
          recording_id: string | null
          result: Json | null
          run_after: string
          started_at: string | null
          status: Database["public"]["Enums"]["job_status"]
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          external_run_id?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          kind: Database["public"]["Enums"]["job_kind"]
          last_error?: string | null
          max_attempts?: number
          meeting_id: string
          organization_id: string
          payload?: Json
          recording_id?: string | null
          result?: Json | null
          run_after?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          external_run_id?: string | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          kind?: Database["public"]["Enums"]["job_kind"]
          last_error?: string | null
          max_attempts?: number
          meeting_id?: string
          organization_id?: string
          payload?: Json
          recording_id?: string | null
          result?: Json | null
          run_after?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["job_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "processing_jobs_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processing_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processing_jobs_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          city: string | null
          company: string | null
          created_at: string
          default_organization_id: string | null
          department: string | null
          display_name: string | null
          email: string | null
          full_name: string | null
          id: string
          is_platform_admin: boolean
          job_title: string | null
          last_seen_at: string | null
          locale: string
          onboarding_completed_at: string | null
          phone: string | null
          primary_use: string | null
          timezone: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          default_organization_id?: string | null
          department?: string | null
          display_name?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          is_platform_admin?: boolean
          job_title?: string | null
          last_seen_at?: string | null
          locale?: string
          onboarding_completed_at?: string | null
          phone?: string | null
          primary_use?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          city?: string | null
          company?: string | null
          created_at?: string
          default_organization_id?: string | null
          department?: string | null
          display_name?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          is_platform_admin?: boolean
          job_title?: string | null
          last_seen_at?: string | null
          locale?: string
          onboarding_completed_at?: string | null
          phone?: string | null
          primary_use?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_organization_id_fkey"
            columns: ["default_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      recording_consents: {
        Row: {
          confirmed_at: string
          device_id: string | null
          id: string
          meeting_id: string | null
          notice_text: string
          notice_version: string
          organization_id: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          confirmed_at?: string
          device_id?: string | null
          id?: string
          meeting_id?: string | null
          notice_text: string
          notice_version: string
          organization_id: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          confirmed_at?: string
          device_id?: string | null
          id?: string
          meeting_id?: string | null
          notice_text?: string
          notice_version?: string
          organization_id?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recording_consents_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recording_consents_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recording_consents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      recordings: {
        Row: {
          audio_deleted_at: string | null
          audio_path: string | null
          client_ref: string | null
          created_at: string
          deleted_at: string | null
          device_label: string | null
          duration_seconds: number | null
          external_id: string | null
          id: string
          imported_at: string
          kind: Database["public"]["Enums"]["recording_kind"]
          language: string
          meeting_id: string
          mime_type: string
          organization_id: string
          original_device: string | null
          original_filename: string | null
          owner_id: string
          peaks: Json | null
          processing_options: Json
          recorded_at: string | null
          sha256: string | null
          size_bytes: number
          source: Database["public"]["Enums"]["import_source"]
          status: Database["public"]["Enums"]["recording_status"]
          storage_path: string
          updated_at: string
          uploaded_at: string | null
          verified_sha256: boolean | null
        }
        Insert: {
          audio_deleted_at?: string | null
          audio_path?: string | null
          client_ref?: string | null
          created_at?: string
          deleted_at?: string | null
          device_label?: string | null
          duration_seconds?: number | null
          external_id?: string | null
          id?: string
          imported_at?: string
          kind: Database["public"]["Enums"]["recording_kind"]
          language?: string
          meeting_id: string
          mime_type: string
          organization_id: string
          original_device?: string | null
          original_filename?: string | null
          owner_id: string
          peaks?: Json | null
          processing_options?: Json
          recorded_at?: string | null
          sha256?: string | null
          size_bytes: number
          source?: Database["public"]["Enums"]["import_source"]
          status?: Database["public"]["Enums"]["recording_status"]
          storage_path: string
          updated_at?: string
          uploaded_at?: string | null
          verified_sha256?: boolean | null
        }
        Update: {
          audio_deleted_at?: string | null
          audio_path?: string | null
          client_ref?: string | null
          created_at?: string
          deleted_at?: string | null
          device_label?: string | null
          duration_seconds?: number | null
          external_id?: string | null
          id?: string
          imported_at?: string
          kind?: Database["public"]["Enums"]["recording_kind"]
          language?: string
          meeting_id?: string
          mime_type?: string
          organization_id?: string
          original_device?: string | null
          original_filename?: string | null
          owner_id?: string
          peaks?: Json | null
          processing_options?: Json
          recorded_at?: string | null
          sha256?: string | null
          size_bytes?: number
          source?: Database["public"]["Enums"]["import_source"]
          status?: Database["public"]["Enums"]["recording_status"]
          storage_path?: string
          updated_at?: string
          uploaded_at?: string | null
          verified_sha256?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "recordings_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      share_links: {
        Row: {
          access_count: number
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          include_transcript: boolean
          last_accessed_at: string | null
          meeting_id: string
          organization_id: string
          revoked_at: string | null
          token: string
        }
        Insert: {
          access_count?: number
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          include_transcript?: boolean
          last_accessed_at?: string | null
          meeting_id: string
          organization_id: string
          revoked_at?: string | null
          token: string
        }
        Update: {
          access_count?: number
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          include_transcript?: boolean
          last_accessed_at?: string | null
          meeting_id?: string
          organization_id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "share_links_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "share_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      speaker_changes: {
        Row: {
          action: string
          created_at: string
          description: string
          id: number
          meeting_id: string
          new_value: string | null
          old_value: string | null
          organization_id: string
          undo: Json
          undone_at: string | null
          undone_by: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          description: string
          id?: never
          meeting_id: string
          new_value?: string | null
          old_value?: string | null
          organization_id: string
          undo?: Json
          undone_at?: string | null
          undone_by?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          description?: string
          id?: never
          meeting_id?: string
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
          undo?: Json
          undone_at?: string | null
          undone_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "speaker_changes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "speaker_changes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          created_at: string
          current_period_end: string
          current_period_start: string
          id: string
          organization_id: string
          plan_id: string
          status: Database["public"]["Enums"]["subscription_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          organization_id: string
          plan_id: string
          status?: Database["public"]["Enums"]["subscription_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_period_end?: string
          current_period_start?: string
          id?: string
          organization_id?: string
          plan_id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      summaries: {
        Row: {
          content: Json
          created_at: string
          id: string
          is_test: boolean
          meeting_id: string
          model: string
          needs_review: boolean
          organization_id: string
          provider: string
          template: string
          transcript_id: string | null
          usage: Json | null
          version: number
          warnings: Json
        }
        Insert: {
          content: Json
          created_at?: string
          id?: string
          is_test?: boolean
          meeting_id: string
          model: string
          needs_review?: boolean
          organization_id: string
          provider: string
          template?: string
          transcript_id?: string | null
          usage?: Json | null
          version: number
          warnings?: Json
        }
        Update: {
          content?: Json
          created_at?: string
          id?: string
          is_test?: boolean
          meeting_id?: string
          model?: string
          needs_review?: boolean
          organization_id?: string
          provider?: string
          template?: string
          transcript_id?: string | null
          usage?: Json | null
          version?: number
          warnings?: Json
        }
        Relationships: [
          {
            foreignKeyName: "summaries_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "summaries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "summaries_transcript_id_fkey"
            columns: ["transcript_id"]
            isOneToOne: false
            referencedRelation: "transcripts"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          color_index: number
          created_at: string
          id: string
          name: string
          organization_id: string
          owner_id: string
        }
        Insert: {
          color_index?: number
          created_at?: string
          id?: string
          name: string
          organization_id: string
          owner_id?: string
        }
        Update: {
          color_index?: number
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tags_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      task_history: {
        Row: {
          action_item_id: string
          created_at: string
          field: string
          id: number
          new_value: string | null
          old_value: string | null
          organization_id: string
          user_id: string | null
        }
        Insert: {
          action_item_id: string
          created_at?: string
          field: string
          id?: never
          new_value?: string | null
          old_value?: string | null
          organization_id: string
          user_id?: string | null
        }
        Update: {
          action_item_id?: string
          created_at?: string
          field?: string
          id?: never
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_history_action_item_id_fkey"
            columns: ["action_item_id"]
            isOneToOne: false
            referencedRelation: "action_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      transcript_segments: {
        Row: {
          confidence: number | null
          created_at: string
          edited_at: string | null
          edited_by: string | null
          end_seconds: number
          flags: string[]
          id: string
          meeting_id: string
          organization_id: string
          original_speaker_id: string | null
          speaker_id: string | null
          start_seconds: number
          text: string
          transcript_id: string
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          end_seconds: number
          flags?: string[]
          id?: string
          meeting_id: string
          organization_id: string
          original_speaker_id?: string | null
          speaker_id?: string | null
          start_seconds: number
          text: string
          transcript_id: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          end_seconds?: number
          flags?: string[]
          id?: string
          meeting_id?: string
          organization_id?: string
          original_speaker_id?: string | null
          speaker_id?: string | null
          start_seconds?: number
          text?: string
          transcript_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transcript_segments_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_original_speaker_id_fkey"
            columns: ["original_speaker_id"]
            isOneToOne: false
            referencedRelation: "meeting_speakers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_speaker_id_fkey"
            columns: ["speaker_id"]
            isOneToOne: false
            referencedRelation: "meeting_speakers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcript_segments_transcript_id_fkey"
            columns: ["transcript_id"]
            isOneToOne: false
            referencedRelation: "transcripts"
            referencedColumns: ["id"]
          },
        ]
      }
      transcripts: {
        Row: {
          confidence: number | null
          created_at: string
          duration_seconds: number | null
          id: string
          is_current: boolean
          is_test: boolean
          language: string | null
          meeting_id: string
          model: string
          organization_id: string
          provider: string
          recording_id: string | null
          request_id: string | null
          version: number
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          duration_seconds?: number | null
          id?: string
          is_current?: boolean
          is_test?: boolean
          language?: string | null
          meeting_id: string
          model: string
          organization_id: string
          provider: string
          recording_id?: string | null
          request_id?: string | null
          version?: number
        }
        Update: {
          confidence?: number | null
          created_at?: string
          duration_seconds?: number | null
          id?: string
          is_current?: boolean
          is_test?: boolean
          language?: string | null
          meeting_id?: string
          model?: string
          organization_id?: string
          provider?: string
          recording_id?: string | null
          request_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "transcripts_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcripts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transcripts_recording_id_fkey"
            columns: ["recording_id"]
            isOneToOne: false
            referencedRelation: "recordings"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_metrics: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          period_start: string
          storage_bytes: number
          transcription_seconds: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          period_start: string
          storage_bytes?: number
          transcription_seconds?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          period_start?: string
          storage_bytes?: number
          transcription_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_metrics_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          created_at: string
          preferences: Json
          theme: Database["public"]["Enums"]["theme_preference"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          preferences?: Json
          theme?: Database["public"]["Enums"]["theme_preference"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          preferences?: Json
          theme?: Database["public"]["Enums"]["theme_preference"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_list_users: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string }
        Returns: Json
      }
      admin_overview: { Args: never; Returns: Json }
      approve_minutes: { Args: { p_minutes: string }; Returns: number }
      authenticate_api_key: {
        Args: { p_hash: string; p_limit?: number; p_via: string }
        Returns: Json
      }
      claim_processing_job: {
        Args: {
          p_job_id?: string
          p_kinds: Database["public"]["Enums"]["job_kind"][]
        }
        Returns: {
          attempts: number
          created_at: string
          created_by: string | null
          external_run_id: string | null
          finished_at: string | null
          id: string
          idempotency_key: string
          kind: Database["public"]["Enums"]["job_kind"]
          last_error: string | null
          max_attempts: number
          meeting_id: string
          organization_id: string
          payload: Json
          recording_id: string | null
          result: Json | null
          run_after: string
          started_at: string | null
          status: Database["public"]["Enums"]["job_status"]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "processing_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      cleanup_api_idempotency: { Args: never; Returns: number }
      complete_upload: { Args: { p_recording_id: string }; Returns: Json }
      create_action_item: {
        Args: {
          p_assignee?: string
          p_due_at?: string
          p_meeting: string
          p_title: string
        }
        Returns: string
      }
      create_api_key: {
        Args: {
          p_expires_days: number
          p_hash: string
          p_name: string
          p_prefix: string
          p_scopes: string[]
        }
        Returns: string
      }
      create_share_link: {
        Args: {
          p_days?: number
          p_include_transcript?: boolean
          p_meeting: string
        }
        Returns: string
      }
      delete_action_item: { Args: { p_id: string }; Returns: undefined }
      edit_segment_text: {
        Args: { p_segment: string; p_text: string }
        Returns: undefined
      }
      fail_processing_job: {
        Args: {
          p_error_code: string
          p_job_id: string
          p_message?: string
          p_retryable?: boolean
        }
        Returns: Database["public"]["Enums"]["job_status"]
      }
      finish_processing_job: {
        Args: { p_job_id: string; p_result?: Json }
        Returns: undefined
      }
      get_shared_meeting: { Args: { p_token: string }; Returns: Json }
      identify_speaker: {
        Args: {
          p_meeting: string
          p_new?: Json
          p_participant?: string
          p_scope: string
          p_segment?: string
          p_speaker: string
        }
        Returns: Json
      }
      import_transcript: {
        Args: {
          p_analyze?: boolean
          p_payload: Json
          p_started_at: string
          p_template?: string
          p_title: string
        }
        Returns: Json
      }
      list_expired_recording_audio: {
        Args: never
        Returns: {
          path: string
          recording_id: string
        }[]
      }
      log_event: {
        Args: {
          p_action: string
          p_entity_id?: string
          p_entity_type?: string
          p_metadata?: Json
          p_organization_id?: string
        }
        Returns: undefined
      }
      mark_expired_recording_audio_deleted: {
        Args: { p_ids: string[] }
        Returns: number
      }
      merge_speakers: {
        Args: { p_meeting: string; p_source: string; p_target: string }
        Returns: Json
      }
      purge_expired_trash: {
        Args: { p_days?: number }
        Returns: {
          meeting_id: string
          paths: string[]
        }[]
      }
      purge_meetings: { Args: { p_ids: string[] }; Returns: number }
      reassign_segment: {
        Args: { p_segment: string; p_to_speaker?: string }
        Returns: Json
      }
      register_upload: {
        Args: {
          p_allow_duplicate?: boolean
          p_client_ref?: string
          p_device_label?: string
          p_duration_seconds?: number
          p_filename: string
          p_kind: Database["public"]["Enums"]["recording_kind"]
          p_mime_type: string
          p_recorded_at?: string
          p_sha256?: string
          p_size_bytes: number
          p_source?: Database["public"]["Enums"]["import_source"]
          p_title: string
        }
        Returns: Json
      }
      request_analysis: {
        Args: { p_meeting: string; p_template?: string }
        Returns: string
      }
      reserve_realtime_token: { Args: never; Returns: boolean }
      restore_minutes_version: {
        Args: { p_minutes: string; p_version: number }
        Returns: number
      }
      retry_processing_job: { Args: { p_job_id: string }; Returns: string }
      revoke_api_key: { Args: { p_id: string }; Returns: undefined }
      revoke_share: { Args: { p_share: string }; Returns: undefined }
      revoke_share_link: { Args: { p_link: string }; Returns: undefined }
      save_analysis: {
        Args: { p_job_id: string; p_payload: Json }
        Returns: Json
      }
      save_minutes_version: {
        Args: { p_content: string; p_minutes: string; p_note?: string }
        Returns: number
      }
      save_transcript: {
        Args: { p_job_id: string; p_payload: Json }
        Returns: Json
      }
      search_meetings: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          meeting_id: string
          rank: number
          snippet: string
          start_seconds: number
          title: string
        }[]
      }
      share_meeting: {
        Args: {
          p_email: string
          p_meeting: string
          p_permission: Database["public"]["Enums"]["share_permission"]
        }
        Returns: string
      }
      split_segment: {
        Args: {
          p_char_index: number
          p_second_speaker?: string
          p_segment: string
        }
        Returns: Json
      }
      trash_storage_paths: { Args: { p_ids: string[] }; Returns: string[] }
      undo_speaker_change: { Args: { p_change: number }; Returns: Json }
      update_action_item: {
        Args: { p_fields: Json; p_id: string }
        Returns: undefined
      }
      update_minutes_settings: {
        Args: { p_footer: string; p_header: string; p_minutes: string }
        Returns: undefined
      }
    }
    Enums: {
      import_source:
        | "device"
        | "whatsapp"
        | "phone_call"
        | "voice_recorder"
        | "telegram"
        | "video_call"
        | "other"
      job_kind:
        | "extract_audio"
        | "transcribe"
        | "identify_speakers"
        | "summarize"
        | "generate_minutes"
        | "extract_tasks"
      job_status:
        | "queued"
        | "running"
        | "succeeded"
        | "failed"
        | "awaiting_quota"
        | "canceled"
      meeting_source:
        | "recording"
        | "upload"
        | "call_import"
        | "note"
        | "transcript"
      meeting_status:
        | "draft"
        | "recording"
        | "uploaded"
        | "queued"
        | "awaiting_quota"
        | "processing"
        | "ready"
        | "failed"
      minutes_status: "draft" | "approved"
      note_kind: "note" | "bookmark"
      org_role: "admin" | "manager" | "member" | "guest"
      recording_kind: "recording" | "import"
      recording_status:
        | "uploading"
        | "uploaded"
        | "processing"
        | "ready"
        | "failed"
      share_permission: "viewer" | "editor"
      subscription_status: "active" | "trialing" | "past_due" | "canceled"
      task_priority: "low" | "medium" | "high" | "urgent"
      task_status:
        | "awaiting_confirmation"
        | "todo"
        | "in_progress"
        | "waiting"
        | "blocked"
        | "done"
        | "canceled"
      theme_preference: "light" | "dark" | "system"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      import_source: [
        "device",
        "whatsapp",
        "phone_call",
        "voice_recorder",
        "telegram",
        "video_call",
        "other",
      ],
      job_kind: [
        "extract_audio",
        "transcribe",
        "identify_speakers",
        "summarize",
        "generate_minutes",
        "extract_tasks",
      ],
      job_status: [
        "queued",
        "running",
        "succeeded",
        "failed",
        "awaiting_quota",
        "canceled",
      ],
      meeting_source: [
        "recording",
        "upload",
        "call_import",
        "note",
        "transcript",
      ],
      meeting_status: [
        "draft",
        "recording",
        "uploaded",
        "queued",
        "awaiting_quota",
        "processing",
        "ready",
        "failed",
      ],
      minutes_status: ["draft", "approved"],
      note_kind: ["note", "bookmark"],
      org_role: ["admin", "manager", "member", "guest"],
      recording_kind: ["recording", "import"],
      recording_status: [
        "uploading",
        "uploaded",
        "processing",
        "ready",
        "failed",
      ],
      share_permission: ["viewer", "editor"],
      subscription_status: ["active", "trialing", "past_due", "canceled"],
      task_priority: ["low", "medium", "high", "urgent"],
      task_status: [
        "awaiting_confirmation",
        "todo",
        "in_progress",
        "waiting",
        "blocked",
        "done",
        "canceled",
      ],
      theme_preference: ["light", "dark", "system"],
    },
  },
} as const

