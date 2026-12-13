/**
 * Transcrição ao vivo (enquanto grava) com o Deepgram, direto do navegador.
 * O servidor só entrega um token temporário (30–60 s); a chave fica no servidor.
 * O texto ao vivo é só para acompanhar: a transcrição oficial continua sendo
 * feita depois, com o arquivo completo (mais precisa e com quem falou).
 */

export const LIVE_MODEL = "nova-3";
export const LIVE_SAMPLE_RATE = 16000;

/** Reduz a taxa (ex.: 48 kHz → 16 kHz) e converte para PCM 16 bits. */
export function toPcm16(input: Float32Array, fromRate: number, toRate = LIVE_SAMPLE_RATE): Int16Array {
  const ratio = fromRate / toRate;
  const length = Math.floor(input.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, end > start ? sum / (end - start) : 0));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export function buildLiveUrl(): string {
  const q = new URLSearchParams({
    model: LIVE_MODEL,
    language: "pt-BR",
    interim_results: "true",
    smart_format: "true",
    punctuate: "true",
    // Áudio cru (PCM 16 bits, 16 kHz, mono): funciona igual em todos os navegadores,
    // inclusive no iPhone, onde os pedaços de MediaRecorder (mp4) não são lidos ao vivo.
    encoding: "linear16",
    sample_rate: String(LIVE_SAMPLE_RATE),
    channels: "1",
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

/** Abre o canal ao vivo e manda o áudio do microfone em PCM (~250 ms por pedaço). */
export async function startLiveTranscription(opts: Options): Promise<LiveSession> {
  const WS = opts.WebSocketImpl ?? WebSocket;
  opts.onStatus("connecting");
  const token = await opts.getToken();
  const ws = new WS(buildLiveUrl(), ["bearer", token]);
  ws.binaryType = "arraybuffer";

  const finals: string[] = [];
  let ctx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let paused = false;
  let keepAlive: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const stopAudio = () => {
    processor?.disconnect();
    source?.disconnect();
    if (ctx && ctx.state !== "closed") void ctx.close();
    processor = null;
    source = null;
    ctx = null;
  };

  ws.onopen = () => {
    opts.onStatus("live");
    const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = (g.AudioContext ?? g.webkitAudioContext)!;
    ctx = new AC();
    void ctx.resume();
    source = ctx.createMediaStreamSource(opts.stream);
    processor = ctx.createScriptProcessor(4096, 1, 1);
    const rate = ctx.sampleRate;
    processor.onaudioprocess = (e) => {
      if (paused || ws.readyState !== WS.OPEN) return;
      ws.send(toPcm16(e.inputBuffer.getChannelData(0), rate).buffer);
    };
    source.connect(processor);
    // O processador só roda ligado a uma saída; o ganho zero evita eco no alto-falante.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    processor.connect(mute);
    mute.connect(ctx.destination);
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
    stopAudio();
    opts.onStatus(stopped ? "closed" : "error");
  };

  return {
    pause() {
      paused = true;
      // Sem áudio por ~10 s o Deepgram fecha; o KeepAlive mantém a conexão.
      keepAlive ??= setInterval(() => {
        if (ws.readyState === WS.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" }));
      }, 5000);
    },
    resume() {
      if (keepAlive) clearInterval(keepAlive);
      keepAlive = null;
      paused = false;
    },
    stop() {
      stopped = true;
      if (keepAlive) clearInterval(keepAlive);
      stopAudio();
      if (ws.readyState === WS.OPEN) {
        ws.send(JSON.stringify({ type: "CloseStream" }));
        setTimeout(() => ws.close(), 1500);
      } else if (ws.readyState === WS.CONNECTING) {
        ws.close();
      }
    },
  };
}
