import { apiRoute, ApiError } from "@/lib/api/http";
import { meetingJson } from "@/lib/api/serialize";
import { getMeeting } from "@/lib/core/meetings";

/** GET /api/v1/calls/{id} */
export const GET = apiRoute<{ id: string }>({ scope: "read", action: "calls.get" }, async (ctx, _req, { id }) => {
  const m = await getMeeting(ctx.sb, ctx.userId, id);
  if (m.source !== "call_import" && m.recording?.source !== "phone_call") throw new ApiError(404, "not_found", "Ligação não encontrada.");
  return { data: meetingJson(m) };
});
