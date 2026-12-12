/** Erro de processamento com mensagem amigável e indicação se vale tentar de novo. */
export class JobError extends Error {
  constructor(
    public code: string,
    public userMessage: string,
    public retryable = true,
  ) {
    super(code);
  }
}
