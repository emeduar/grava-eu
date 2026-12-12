/** Utilidades de gravação no navegador (MediaRecorder). */

const PREFERRED_TYPES = ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

export function pickMimeType(isSupported: (t: string) => boolean = (t) => MediaRecorder.isTypeSupported(t)): string | undefined {
  return PREFERRED_TYPES.find((t) => {
    try {
      return isSupported(t);
    } catch {
      return false;
    }
  });
}

export function extensionFor(mime: string): string {
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function micErrorMessage(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "O acesso ao microfone foi negado. Libere a permissão nas configurações do navegador e tente de novo.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Nenhum microfone foi encontrado neste aparelho.";
  if (name === "NotReadableError") return "O microfone está sendo usado por outro aplicativo. Feche-o e tente de novo.";
  return "Não foi possível acessar o microfone.";
}

export const CONSENT_NOTICE_VERSION = "2026-12-12";
export const CONSENT_NOTICE_TEXT =
  "Aviso: esta conversa será gravada com o Grava Eu para gerar transcrição, resumo e plano de ação. Se alguém não concordar, por favor avise agora.";
