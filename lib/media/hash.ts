import { createSHA256 } from "hash-wasm";

const SLICE = 4 * 1024 * 1024;

/**
 * SHA-256 de um arquivo, lido em fatias de 4 MB para não carregar arquivos
 * grandes (até 1 GB) inteiros na memória. Usado para detectar duplicidade
 * e verificar integridade no worker.
 */
export async function sha256OfBlob(
  blob: Blob,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  const hasher = await createSHA256();
  hasher.init();
  for (let offset = 0; offset < blob.size; offset += SLICE) {
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    const buf = await blob.slice(offset, offset + SLICE).arrayBuffer();
    hasher.update(new Uint8Array(buf));
    onProgress?.(Math.min(1, (offset + SLICE) / blob.size));
  }
  return hasher.digest("hex");
}
