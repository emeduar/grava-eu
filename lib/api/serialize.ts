import type { MeetingCore, MeetingListItem } from "@/lib/core/meetings";
import type { TaskItem } from "@/lib/core/tasks";

/** Formato público (snake_case) usado pela API REST e pelo MCP. */
export function meetingJson(m: MeetingListItem | MeetingCore) {
  return {
    id: m.id,
    title: m.title,
    source: m.source,
    status: m.status,
    started_at: m.startedAt,
    created_at: m.createdAt,
    duration_seconds: m.durationSeconds,
    is_favorite: m.isFavorite,
    archived: Boolean(m.archivedAt),
    in_trash: Boolean(m.deletedAt),
    deleted_at: m.deletedAt,
    folder_id: m.folderId,
    is_owner: m.isOwner,
    tags: m.tags.map((t) => ({ id: t.id, name: t.name })),
    ...(m.snippet ? { match: { text: m.snippet.text, start_seconds: m.snippet.startSeconds } } : {}),
    ...("recording" in m
      ? {
          recording: m.recording
            ? {
                id: m.recording.id,
                kind: m.recording.kind,
                source: m.recording.source,
                status: m.recording.status,
                original_filename: m.recording.originalFilename,
                mime_type: m.recording.mimeType,
                size_bytes: m.recording.sizeBytes,
                duration_seconds: m.recording.durationSeconds,
                sha256: m.recording.sha256,
                recorded_at: m.recording.recordedAt,
                imported_at: m.recording.importedAt,
                device: m.recording.deviceLabel,
              }
            : null,
        }
      : {}),
  };
}

export function taskJson(t: TaskItem) {
  return {
    id: t.id,
    meeting_id: t.meetingId,
    meeting_title: t.meetingTitle,
    title: t.title,
    description: t.description,
    assignee: t.assigneeName,
    status: t.status,
    priority: t.priority,
    due_at: t.dueAt,
    due_text: t.dueText,
    ai_generated: t.aiGenerated,
    evidence: t.evidence,
    created_at: t.createdAt,
    completed_at: t.completedAt,
  };
}
