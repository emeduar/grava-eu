/**
 * Erro de um serviço externo (transcrição, IA). O worker converte em JobError:
 * `retryable` diz se vale tentar de novo (rede, limite de uso, 5xx).
 * `userMessage` aparece para o usuário, em português simples.
 */
export class ProviderError extends Error {
  constructor(
    public code: string,
    public userMessage: string,
    public retryable = true,
    public status?: number,
  ) {
    super(`${code}${status ? ` (HTTP ${status})` : ""}`);
  }
}
