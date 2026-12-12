import { ffmpeg } from "@trigger.dev/build/extensions/core";
import { defineConfig } from "@trigger.dev/sdk";

/**
 * Trigger.dev: fila e workers com FFmpeg (spec 30.2, decisão 4).
 * Defina TRIGGER_PROJECT_REF (ex.: proj_xxx) e, no painel do Trigger.dev,
 * SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. Deploy: npx trigger.dev deploy.
 */
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_definir",
  dirs: ["./trigger"],
  maxDuration: 3600,
  build: { extensions: [ffmpeg()] },
});
