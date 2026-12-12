
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "action_items": {
                  Row: {
                    "assignee_id": string | null,"assignee_name": string | null,"completed_at": string | null,"created_at": string,"created_by": string,"description": string | null,"due_at": string | null,"id": string,"meeting_id": string | null,"organization_id": string,"priority": Database["public"]['Enums']["task_priority"],"status": Database["public"]['Enums']["task_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_id"?: string | null,"assignee_name"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"due_at"?: string | null,"id"?: string,"meeting_id"?: string | null,"organization_id": string,"priority"?: Database["public"]['Enums']["task_priority"],"status"?: Database["public"]['Enums']["task_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_id"?: string | null,"assignee_name"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"due_at"?: string | null,"id"?: string,"meeting_id"?: string | null,"organization_id"?: string,"priority"?: Database["public"]['Enums']["task_priority"],"status"?: Database["public"]['Enums']["task_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "action_items_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "action_items_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"created_at": string,"entity_id": string | null,"entity_type": string | null,"id": number,"ip_address": unknown,"metadata": NonNullable<Json>,"organization_id": string | null,"user_agent": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"ip_address"?: unknown,"metadata"?: NonNullable<Json>,"organization_id"?: string | null,"user_agent"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"ip_address"?: unknown,"metadata"?: NonNullable<Json>,"organization_id"?: string | null,"user_agent"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "browser": string | null,"created_at": string,"first_seen_at": string,"id": string,"is_pwa": boolean,"label": string | null,"last_seen_at": string,"platform": string | null,"revoked_at": string | null,"updated_at": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "browser"?: string | null,"created_at"?: string,"first_seen_at"?: string,"id"?: string,"is_pwa"?: boolean,"label"?: string | null,"last_seen_at"?: string,"platform"?: string | null,"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "browser"?: string | null,"created_at"?: string,"first_seen_at"?: string,"id"?: string,"is_pwa"?: boolean,"label"?: string | null,"last_seen_at"?: string,"platform"?: string | null,"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"meetings": {
                  Row: {
                    "created_at": string,"deleted_at": string | null,"duration_seconds": number | null,"id": string,"is_favorite": boolean,"organization_id": string,"owner_id": string,"source": Database["public"]['Enums']["meeting_source"],"started_at": string | null,"status": Database["public"]['Enums']["meeting_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deleted_at"?: string | null,"duration_seconds"?: number | null,"id"?: string,"is_favorite"?: boolean,"organization_id": string,"owner_id": string,"source"?: Database["public"]['Enums']["meeting_source"],"started_at"?: string | null,"status"?: Database["public"]['Enums']["meeting_status"],"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"deleted_at"?: string | null,"duration_seconds"?: number | null,"id"?: string,"is_favorite"?: boolean,"organization_id"?: string,"owner_id"?: string,"source"?: Database["public"]['Enums']["meeting_source"],"started_at"?: string | null,"status"?: Database["public"]['Enums']["meeting_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meetings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"notes": {
                  Row: {
                    "author_id": string,"body": string | null,"client_ref": string | null,"created_at": string,"id": string,"kind": Database["public"]['Enums']["note_kind"],"meeting_id": string,"offset_seconds": number,"organization_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body"?: string | null,"client_ref"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["note_kind"],"meeting_id": string,"offset_seconds"?: number,"organization_id": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string | null,"client_ref"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["note_kind"],"meeting_id"?: string,"offset_seconds"?: number,"organization_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organization_members": {
                  Row: {
                    "created_at": string,"id": string,"invited_by": string | null,"organization_id": string,"role": Database["public"]['Enums']["org_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"invited_by"?: string | null,"organization_id": string,"role"?: Database["public"]['Enums']["org_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"invited_by"?: string | null,"organization_id"?: string,"role"?: Database["public"]['Enums']["org_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_members_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_personal": boolean,"name": string,"plan_id": string,"slug": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_personal"?: boolean,"name": string,"plan_id"?: string,"slug"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_personal"?: boolean,"name"?: string,"plan_id"?: string,"slug"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organizations_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "audio_retention_days": number | null,"created_at": string,"currency": string,"id": string,"is_public": boolean,"max_batch_files": number,"max_duration_seconds": number,"max_file_bytes": number,"monthly_minutes": number,"name": string,"per_seat": boolean,"phase": number,"price_cents": number,"sort_order": number,"storage_bytes": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_retention_days"?: number | null,"created_at"?: string,"currency"?: string,"id": string,"is_public"?: boolean,"max_batch_files"?: number,"max_duration_seconds": number,"max_file_bytes": number,"monthly_minutes": number,"name": string,"per_seat"?: boolean,"phase"?: number,"price_cents"?: number,"sort_order"?: number,"storage_bytes": number,"updated_at"?: string
                  }
                  Update: {
                    "audio_retention_days"?: number | null,"created_at"?: string,"currency"?: string,"id"?: string,"is_public"?: boolean,"max_batch_files"?: number,"max_duration_seconds"?: number,"max_file_bytes"?: number,"monthly_minutes"?: number,"name"?: string,"per_seat"?: boolean,"phase"?: number,"price_cents"?: number,"sort_order"?: number,"storage_bytes"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"processing_errors": {
                  Row: {
                    "attempt": number,"created_at": string,"error_code": string,"id": number,"job_id": string,"message": string | null,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt": number,"created_at"?: string,"error_code": string,"id"?: never,"job_id": string,"message"?: string | null,"organization_id": string
                  }
                  Update: {
                    "attempt"?: number,"created_at"?: string,"error_code"?: string,"id"?: never,"job_id"?: string,"message"?: string | null,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "processing_errors_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "processing_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "processing_errors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"processing_jobs": {
                  Row: {
                    "attempts": number,"created_at": string,"created_by": string | null,"external_run_id": string | null,"finished_at": string | null,"id": string,"idempotency_key": string,"kind": Database["public"]['Enums']["job_kind"],"last_error": string | null,"max_attempts": number,"meeting_id": string,"organization_id": string,"payload": NonNullable<Json>,"recording_id": string | null,"result": Json | null,"run_after": string,"started_at": string | null,"status": Database["public"]['Enums']["job_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"created_by"?: string | null,"external_run_id"?: string | null,"finished_at"?: string | null,"id"?: string,"idempotency_key": string,"kind": Database["public"]['Enums']["job_kind"],"last_error"?: string | null,"max_attempts"?: number,"meeting_id": string,"organization_id": string,"payload"?: NonNullable<Json>,"recording_id"?: string | null,"result"?: Json | null,"run_after"?: string,"started_at"?: string | null,"status"?: Database["public"]['Enums']["job_status"],"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"created_by"?: string | null,"external_run_id"?: string | null,"finished_at"?: string | null,"id"?: string,"idempotency_key"?: string,"kind"?: Database["public"]['Enums']["job_kind"],"last_error"?: string | null,"max_attempts"?: number,"meeting_id"?: string,"organization_id"?: string,"payload"?: NonNullable<Json>,"recording_id"?: string | null,"result"?: Json | null,"run_after"?: string,"started_at"?: string | null,"status"?: Database["public"]['Enums']["job_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "processing_jobs_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "processing_jobs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "processing_jobs_recording_id_fkey"
      columns: ["recording_id"]
isOneToOne: false
      referencedRelation: "recordings"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"company": string | null,"created_at": string,"default_organization_id": string | null,"department": string | null,"display_name": string | null,"email": string | null,"full_name": string | null,"id": string,"is_platform_admin": boolean,"job_title": string | null,"last_seen_at": string | null,"locale": string,"onboarding_completed_at": string | null,"phone": string | null,"primary_use": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"company"?: string | null,"created_at"?: string,"default_organization_id"?: string | null,"department"?: string | null,"display_name"?: string | null,"email"?: string | null,"full_name"?: string | null,"id": string,"is_platform_admin"?: boolean,"job_title"?: string | null,"last_seen_at"?: string | null,"locale"?: string,"onboarding_completed_at"?: string | null,"phone"?: string | null,"primary_use"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"company"?: string | null,"created_at"?: string,"default_organization_id"?: string | null,"department"?: string | null,"display_name"?: string | null,"email"?: string | null,"full_name"?: string | null,"id"?: string,"is_platform_admin"?: boolean,"job_title"?: string | null,"last_seen_at"?: string | null,"locale"?: string,"onboarding_completed_at"?: string | null,"phone"?: string | null,"primary_use"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_default_organization_id_fkey"
      columns: ["default_organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"recording_consents": {
                  Row: {
                    "confirmed_at": string,"device_id": string | null,"id": string,"meeting_id": string | null,"notice_text": string,"notice_version": string,"organization_id": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string,"device_id"?: string | null,"id"?: string,"meeting_id"?: string | null,"notice_text": string,"notice_version": string,"organization_id": string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "confirmed_at"?: string,"device_id"?: string | null,"id"?: string,"meeting_id"?: string | null,"notice_text"?: string,"notice_version"?: string,"organization_id"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recording_consents_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recording_consents_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recording_consents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"recordings": {
                  Row: {
                    "audio_path": string | null,"client_ref": string | null,"created_at": string,"deleted_at": string | null,"device_label": string | null,"duration_seconds": number | null,"external_id": string | null,"id": string,"imported_at": string,"kind": Database["public"]['Enums']["recording_kind"],"language": string,"meeting_id": string,"mime_type": string,"organization_id": string,"original_device": string | null,"original_filename": string | null,"owner_id": string,"peaks": Json | null,"processing_options": NonNullable<Json>,"recorded_at": string | null,"sha256": string | null,"size_bytes": number,"source": Database["public"]['Enums']["import_source"],"status": Database["public"]['Enums']["recording_status"],"storage_path": string,"updated_at": string,"uploaded_at": string | null,"verified_sha256": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_path"?: string | null,"client_ref"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"device_label"?: string | null,"duration_seconds"?: number | null,"external_id"?: string | null,"id"?: string,"imported_at"?: string,"kind": Database["public"]['Enums']["recording_kind"],"language"?: string,"meeting_id": string,"mime_type": string,"organization_id": string,"original_device"?: string | null,"original_filename"?: string | null,"owner_id": string,"peaks"?: Json | null,"processing_options"?: NonNullable<Json>,"recorded_at"?: string | null,"sha256"?: string | null,"size_bytes": number,"source"?: Database["public"]['Enums']["import_source"],"status"?: Database["public"]['Enums']["recording_status"],"storage_path": string,"updated_at"?: string,"uploaded_at"?: string | null,"verified_sha256"?: boolean | null
                  }
                  Update: {
                    "audio_path"?: string | null,"client_ref"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"device_label"?: string | null,"duration_seconds"?: number | null,"external_id"?: string | null,"id"?: string,"imported_at"?: string,"kind"?: Database["public"]['Enums']["recording_kind"],"language"?: string,"meeting_id"?: string,"mime_type"?: string,"organization_id"?: string,"original_device"?: string | null,"original_filename"?: string | null,"owner_id"?: string,"peaks"?: Json | null,"processing_options"?: NonNullable<Json>,"recorded_at"?: string | null,"sha256"?: string | null,"size_bytes"?: number,"source"?: Database["public"]['Enums']["import_source"],"status"?: Database["public"]['Enums']["recording_status"],"storage_path"?: string,"updated_at"?: string,"uploaded_at"?: string | null,"verified_sha256"?: boolean | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recordings_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recordings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "created_at": string,"current_period_end": string,"current_period_start": string,"id": string,"organization_id": string,"plan_id": string,"status": Database["public"]['Enums']["subscription_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"current_period_end"?: string,"current_period_start"?: string,"id"?: string,"organization_id": string,"plan_id": string,"status"?: Database["public"]['Enums']["subscription_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"current_period_end"?: string,"current_period_start"?: string,"id"?: string,"organization_id"?: string,"plan_id"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"usage_metrics": {
                  Row: {
                    "created_at": string,"id": string,"organization_id": string,"period_start": string,"storage_bytes": number,"transcription_seconds": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"organization_id": string,"period_start": string,"storage_bytes"?: number,"transcription_seconds"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"organization_id"?: string,"period_start"?: string,"storage_bytes"?: number,"transcription_seconds"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "usage_metrics_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"user_preferences": {
                  Row: {
                    "created_at": string,"preferences": NonNullable<Json>,"theme": Database["public"]['Enums']["theme_preference"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"preferences"?: NonNullable<Json>,"theme"?: Database["public"]['Enums']["theme_preference"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"preferences"?: NonNullable<Json>,"theme"?: Database["public"]['Enums']["theme_preference"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "claim_processing_job":
{ Args: { "p_job_id"?: string,"p_kinds": (Database["public"]['Enums']["job_kind"])[] }; Returns: {
              "attempts": number,
"created_at": string,
"created_by": string | null,
"external_run_id": string | null,
"finished_at": string | null,
"id": string,
"idempotency_key": string,
"kind": Database["public"]['Enums']["job_kind"],
"last_error": string | null,
"max_attempts": number,
"meeting_id": string,
"organization_id": string,
"payload": NonNullable<Json>,
"recording_id": string | null,
"result": Json | null,
"run_after": string,
"started_at": string | null,
"status": Database["public"]['Enums']["job_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "processing_jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"complete_upload":
{ Args: { "p_recording_id": string }; Returns: Json
                           },
"fail_processing_job":
{ Args: { "p_error_code": string,"p_job_id": string,"p_message"?: string,"p_retryable"?: boolean }; Returns: Database["public"]['Enums']["job_status"]
                           },
"finish_processing_job":
{ Args: { "p_job_id": string,"p_result"?: Json }; Returns: undefined
                           },
"log_event":
{ Args: { "p_action": string,"p_entity_id"?: string,"p_entity_type"?: string,"p_metadata"?: Json,"p_organization_id"?: string }; Returns: undefined
                           },
"register_upload":
{ Args: { "p_allow_duplicate"?: boolean,"p_client_ref"?: string,"p_device_label"?: string,"p_duration_seconds"?: number,"p_filename": string,"p_kind": Database["public"]['Enums']["recording_kind"],"p_mime_type": string,"p_recorded_at"?: string,"p_sha256"?: string,"p_size_bytes": number,"p_source"?: Database["public"]['Enums']["import_source"],"p_title": string }; Returns: Json
                           },
"retry_processing_job":
{ Args: { "p_job_id": string }; Returns: string
                           }
          }
          Enums: {
            "import_source": "device"|"whatsapp"|"phone_call"|"voice_recorder"|"telegram"|"video_call"|"other","job_kind": "extract_audio"|"transcribe"|"identify_speakers"|"summarize"|"generate_minutes"|"extract_tasks","job_status": "queued"|"running"|"succeeded"|"failed"|"awaiting_quota"|"canceled","meeting_source": "recording"|"upload"|"call_import"|"note","meeting_status": "draft"|"recording"|"uploaded"|"queued"|"awaiting_quota"|"processing"|"ready"|"failed","note_kind": "note"|"bookmark","org_role": "admin"|"manager"|"member"|"guest","recording_kind": "recording"|"import","recording_status": "uploading"|"uploaded"|"processing"|"ready"|"failed","subscription_status": "active"|"trialing"|"past_due"|"canceled","task_priority": "low"|"medium"|"high"|"urgent","task_status": "todo"|"in_progress"|"waiting"|"done"|"canceled","theme_preference": "light"|"dark"|"system"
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "import_source": ["device", "whatsapp", "phone_call", "voice_recorder", "telegram", "video_call", "other"],"job_kind": ["extract_audio", "transcribe", "identify_speakers", "summarize", "generate_minutes", "extract_tasks"],"job_status": ["queued", "running", "succeeded", "failed", "awaiting_quota", "canceled"],"meeting_source": ["recording", "upload", "call_import", "note"],"meeting_status": ["draft", "recording", "uploaded", "queued", "awaiting_quota", "processing", "ready", "failed"],"note_kind": ["note", "bookmark"],"org_role": ["admin", "manager", "member", "guest"],"recording_kind": ["recording", "import"],"recording_status": ["uploading", "uploaded", "processing", "ready", "failed"],"subscription_status": ["active", "trialing", "past_due", "canceled"],"task_priority": ["low", "medium", "high", "urgent"],"task_status": ["todo", "in_progress", "waiting", "done", "canceled"],"theme_preference": ["light", "dark", "system"]
          }
        }
} as const
