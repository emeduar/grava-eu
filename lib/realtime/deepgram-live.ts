/**
 * Transcrição ao vivo (enquanto grava) com o Deepgram, direto do navegador.
 * O servidor só entrega um token temporário (30–60 s); a chave fica no servidor.
 * O texto ao vivo é só para acompanhar: a transcrição oficial continua sendo
 * feita depois, com o arquivo completo (mais precisa e com quem falou).
 */

export const LIVE_MODEL = "nova-3";

export function buildLiveUrl(): string {
  const q = new URLSearchParams({
    model: LIVE_MODEL,
    language: "pt-BR",
    interim_results: "true",
    smart_format: "true",
    punctuate: "true",
  });
  return `wss://api.deepgram.com/v1/listen?${q}`;
}

export type LiveUpdate = { text: string; isFinal: boolean };

/** Lê uma mensagem do Deepgram. Só interessa "Results" com texto. */
export function parseLiveMessage(raw: unknown): LiveUpdate | null {
  let msg: unknown = raw;
  if (typeof raw === "string") {
    try {
      msg = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== "object") return null;
  const m = msg as { type?: string; is_final?: boolean; channel?: { alternatives?: { transcript?: string }[] } };
  if (m.type !== "Results") return null;
  const text = m.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
  if (!text && !m.is_final) return null;
  return { text, isFinal: Boolean(m.is_final) };
}

/** Junta os trechos finais com o trecho provisório atual. */
export function liveText(finals: string[], interim: string): string {
  return [...finals, interim].filter(Boolean).join(" ");
}

export type LiveSession = { pause(): void; resume(): void; stop(): void };

type Options = {
  stream: MediaStream;
  getToken: () => Promise<string>;
  onText: (text: string) => void;
  onStatus: (status: "connecting" | "live" | "error" | "closed") => void;
  WebSocketImpl?: typeof WebSocket;
};

/** Abre o canal ao vivo e manda pedaços de 250 ms do microfone. */
export async function startLiveTranscription(opts: Options): Promise<LiveSession> {
  const WS = opts.WebSocketImpl ?? WebSocket;
  opts.onStatus("connecting");
  const token = await opts.getToken();
  const ws = new WS(buildLiveUrl(), ["bearer", token]);
  ws.binaryType = "arraybuffer";

  const finals: string[] = [];
  let recorder: MediaRecorder | null = null;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  ws.onopen = () => {
    opts.onStatus("live");
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported?.(t));
    recorder = new MediaRecorder(opts.stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0 && ws.readyState === WS.OPEN) ws.send(e.data);
    };
    recorder.start(250);
  };
  ws.onmessage = (e) => {
    const u = parseLiveMessage(e.data);
    if (!u) return;
    if (u.isFinal) {
      if (u.text) finals.push(u.text);
      opts.onText(liveText(finals, ""));
    } else {
      opts.onText(liveText(finals, u.text));
    }
  };
  ws.onerror = () => {
    if (!stopped) opts.onStatus("error");
  };
  ws.onclose = () => {
    if (keepAlive) clearInterval(keepAlive);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    opts.onStatus(stopped ? "closed" : "error");
  };

  return {
    pause() {
      if (recorder?.state === "recording") recorder.pause();
      // Sem áudio por ~10 s o Deepgram fecha; o KeepAlive mantém a conexão.
      keepAlive ??= setInterval(() => {
        if (ws.readyState === WS.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" }));
      }, 5000);
    },
    resume() {
      if (keepAlive) clearInterval(keepAlive);
      keepAlive = null;
      if (recorder?.state === "paused") recorder.resume();
    },
    stop() {
      stopped = true;
      if (keepAlive) clearInterval(keepAlive);
      if (recorder && recorder.state !== "inactive") recorder.stop();
      if (ws.readyState === WS.OPEN) {
        ws.send(JSON.stringify({ type: "CloseStream" }));
        setTimeout(() => ws.close(), 1500);
      } else if (ws.readyState === WS.CONNECTING) {
        ws.close();
      }
    },
  };
}
