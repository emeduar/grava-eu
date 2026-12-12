/**
 * Utilitários HTTP compartilhados pelos provedores de transcrição:
 * conversão de respostas de erro em ProviderError (mensagens em português)
 * e espera cancelável para o polling.
 */
import { ProviderError } from "@/lib/providers/errors";

export const AUTH_MESSAGE = "A chave do serviço de transcrição é inválida.";

/** Lê o corpo de erro sem nunca lançar (o corpo pode não ser JSON). */
export async function readErrorDetail(res: Response): Promise<string> {
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      const detail = json.err_msg ?? json.error ?? json.message ?? json.detail;
      if (typeof detail === "string") return detail;
    } catch {
      // corpo não é JSON: usa o texto puro
    }
    return text.slice(0, 500);
  } catch {
    return "";
  }
}

const AUDIO_PROBLEM = /(audio|áudio|media|file|corrupt|unsupported|decode|format|duration|no spoken|does not appear)/i;

/**
 * Converte um status HTTP de erro em ProviderError.
 * 401/403 → chave inválida (não adianta repetir); 429/5xx → repetir;
 * 400 → pedido/áudio inválido (não adianta repetir).
 */
export function httpError(status: number, detail: string): ProviderError {
  if (status === 401 || status === 403) {
    return new ProviderError("provider_auth", AUTH_MESSAGE, false, status);
  }
  if (status === 402) {
    return new ProviderError(
      "provider_quota",
      "O serviço de transcrição recusou o pedido por falta de créditos na conta.",
      false,
      status,
    );
  }
  if (status === 408 || status === 429) {
    return new ProviderError(
      "provider_rate_limited",
      "O serviço de transcrição está sobrecarregado. Vamos tentar de novo em instantes.",
      true,
      status,
    );
  }
  if (status >= 500) {
    return new ProviderError(
      "provider_unavailable",
      "O serviço de transcrição está fora do ar no momento. Vamos tentar de novo em instantes.",
      true,
      status,
    );
  }
  if (status === 413) {
    return new ProviderError(
      "provider_audio_too_large",
      "O áudio é grande demais para o serviço de transcrição.",
      false,
      status,
    );
  }
  if (status === 400 && AUDIO_PROBLEM.test(detail)) {
    return new ProviderError(
      "provider_bad_audio",
      "O serviço de transcrição não conseguiu ler este áudio. O formato pode não ser suportado ou o arquivo está danificado.",
      false,
      status,
    );
  }
  return new ProviderError(
    "provider_bad_request",
    "O serviço de transcrição recusou o pedido. Nossa equipe foi avisada.",
    false,
    status,
  );
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    ((err as { name: unknown }).name === "AbortError" || (err as { name: unknown }).name === "TimeoutError")
  );
}

/**
 * fetch que converte falhas de rede em ProviderError repetível e respostas
 * de erro via httpError. Cancelamentos (AbortSignal) são relançados como estão.
 */
export async function fetchOrThrow(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    if (isAbortError(err) || init.signal?.aborted) throw err;
    throw new ProviderError(
      "provider_network",
      "Não foi possível conectar ao serviço de transcrição. Vamos tentar de novo.",
      true,
    );
  }
  if (!res.ok) throw httpError(res.status, await readErrorDetail(res));
  return res;
}

export async function readJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    throw new ProviderError(
      "provider_invalid_response",
      "O serviço de transcrição respondeu de forma inesperada. Vamos tentar de novo.",
      true,
      res.status,
    );
  }
}

/** Espera `ms` milissegundos; rejeita imediatamente se o sinal for cancelado. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Operação cancelada", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Operação cancelada", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Garante número no intervalo 0..1 (ou null se ausente/inválido). */
export function clampConfidence(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(1, Math.max(0, value));
}
