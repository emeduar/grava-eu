import { describe, expect, it, vi } from "vitest";
import { buildLiveUrl, liveText, parseLiveMessage, startLiveTranscription } from "@/lib/realtime/deepgram-live";

const results = (transcript: string, is_final: boolean) =>
  JSON.stringify({ type: "Results", is_final, channel: { alternatives: [{ transcript }] } });

describe("transcrição ao vivo", () => {
  it("usa o modelo nova-3 em português com resultados provisórios", () => {
    const u = new URL(buildLiveUrl());
    expect(u.origin + u.pathname).toBe("wss://api.deepgram.com/v1/listen");
    expect(u.searchParams.get("language")).toBe("pt-BR");
    expect(u.searchParams.get("model")).toBe("nova-3");
    expect(u.searchParams.get("interim_results")).toBe("true");
    expect(u.searchParams.get("encoding")).toBe("linear16");
    expect(u.searchParams.get("sample_rate")).toBe("16000");
  });

  it("lê só os resultados com texto", () => {
    expect(parseLiveMessage(results(" Bom dia ", false))).toEqual({ text: "Bom dia", isFinal: false });
    expect(parseLiveMessage(results("Vamos começar.", true))).toEqual({ text: "Vamos começar.", isFinal: true });
    expect(parseLiveMessage(results("", false))).toBeNull();
    expect(parseLiveMessage(JSON.stringify({ type: "Metadata" }))).toBeNull();
    expect(parseLiveMessage("não é json")).toBeNull();
  });

  it("junta trechos finais com o provisório", () => {
    expect(liveText(["Bom dia.", "Pauta curta."], "e o")).toBe("Bom dia. Pauta curta. e o");
    expect(liveText([], "")).toBe("");
  });

  it("conecta com o token temporário e acumula o texto", async () => {
    const sockets: FakeWS[] = [];
    class FakeWS {
      static OPEN = 1;
      static CONNECTING = 0;
      readyState = 0;
      binaryType = "";
      sent: unknown[] = [];
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
      onerror?: () => void;
      onclose?: () => void;
      constructor(
        public url: string,
        public protocols: string[],
      ) {
        sockets.push(this);
      }
      send(d: unknown) {
        this.sent.push(d);
      }
      close() {
        this.readyState = 3;
      }
    }
    const processors: { onaudioprocess?: (e: unknown) => void }[] = [];
    const node = () => ({ connect() {}, disconnect() {} });
    class FakeAudioContext {
      sampleRate = 48000;
      state = "running";
      destination = {};
      resume() {
        return Promise.resolve();
      }
      close() {
        this.state = "closed";
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return node();
      }
      createGain() {
        return { ...node(), gain: { value: 1 } };
      }
      createScriptProcessor() {
        const p = { ...node(), onaudioprocess: undefined as undefined | ((e: unknown) => void) };
        processors.push(p);
        return p;
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const texts: string[] = [];
    const statuses: string[] = [];
    const session = await startLiveTranscription({
      stream: {} as MediaStream,
      getToken: async () => "tok-123",
      onText: (t) => texts.push(t),
      onStatus: (s) => statuses.push(s),
      WebSocketImpl: FakeWS as unknown as typeof WebSocket,
    });
    const ws = sockets[0]!;
    expect(ws.protocols).toEqual(["bearer", "tok-123"]);
    ws.readyState = 1;
    ws.onopen?.();
    // 4800 amostras a 48 kHz viram 1600 amostras PCM de 16 bits (3200 bytes) a 16 kHz.
    processors[0]!.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4800).fill(0.5) } });
    expect((ws.sent[0] as ArrayBuffer).byteLength).toBe(3200);
    ws.onmessage?.({ data: results("Bom", false) });
    ws.onmessage?.({ data: results("Bom dia.", true) });
    ws.onmessage?.({ data: results("Pauta", false) });
    expect(texts).toEqual(["Bom", "Bom dia.", "Bom dia. Pauta"]);
    session.stop();
    expect(ws.sent.at(-1)).toBe(JSON.stringify({ type: "CloseStream" }));
    expect(statuses.slice(0, 2)).toEqual(["connecting", "live"]);
    vi.unstubAllGlobals();
  });
});
