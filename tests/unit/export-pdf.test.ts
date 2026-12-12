// @vitest-environment node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { markdownToPdf } from "@/lib/export/pdf";

const SAMPLE = `# ATA DE REUNIÃO Nº 001/2026
> ⚠️ Documento de TESTE
## Informações gerais
**Assunto:** Planejamento comercial
**Data:** 12/12/2026
## Participantes
- Eduardo
- Mariana Silva (Empresa XYZ, Diretora)
## 5. Plano de ação
| Atividade | Responsável | Prazo |
|---|---|---|
| Enviar contrato | Mariana | 18/12/2026 |
| Revisar orçamento final | Não definido | Não definido |
## Assinaturas
______________________________
Eduardo
`;

// PNG 1x1 válido.
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);

function hasBinary(name: string): boolean {
  try {
    execFileSync("which", [name], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function pdfText(pdf: Uint8Array): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "export-pdf-"));
  const file = path.join(dir, "doc.pdf");
  fs.writeFileSync(file, pdf);
  try {
    return execFileSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("markdownToPdf", () => {
  it("gera um PDF válido com fontes embutidas", async () => {
    const pdf = await markdownToPdf(SAMPLE, {
      title: "Ata 001/2026",
      header: "Grava Eu",
      footer: "Confidencial",
      watermark: "RASCUNHO",
      logo: { data: PNG, mime: "image/png" },
      meta: { author: "Eduardo", subject: "Planejamento" },
    });
    expect(pdf).toBeInstanceOf(Uint8Array);
    const head = Buffer.from(pdf.subarray(0, 5)).toString("latin1");
    expect(head).toBe("%PDF-");
    const raw = Buffer.from(pdf).toString("latin1");
    expect(raw).toContain("Roboto");
    expect(raw).toContain("/Image");
    expect(raw.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("funciona sem cabeçalho, logo ou marca d'água", async () => {
    const pdf = await markdownToPdf("Só um parágrafo.", { title: "x", header: null, logo: null, watermark: null });
    expect(Buffer.from(pdf.subarray(0, 4)).toString("latin1")).toBe("%PDF");
  });

  it.skipIf(!hasBinary("pdftotext"))("texto extraído preserva acentos, paginação e marca d'água", async () => {
    const pdf = await markdownToPdf(SAMPLE, { title: "Ata", header: "Grava Eu", footer: "Rodapé", watermark: "TESTE" });
    const text = pdfText(pdf);
    for (const word of ["REUNIÃO", "Nº 001/2026", "Informações gerais", "Plano de ação", "Responsável", "Revisar orçamento final", "Não definido", "Eduardo", "Página 1 de 1", "Rodapé", "Grava Eu"]) {
      expect(text).toContain(word);
    }
    // Emoji removido (a fonte não tem o glifo).
    expect(text).not.toContain("⚠");
  });

  it.skipIf(!hasBinary("pdftotext"))("tabela longa quebra página e repete o cabeçalho", async () => {
    const rows = Array.from({ length: 80 }, (_, i) => `| Atividade ${i + 1} | Responsável ${i + 1} | 18/12/2026 |`).join("\n");
    const md = `# Ata\n\n| Atividade | Responsável | Prazo |\n|---|---|---|\n${rows}\n`;
    const text = pdfText(await markdownToPdf(md, { title: "Ata" }));
    const pages = text.split("\f").filter((p) => p.trim());
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) expect(page).toMatch(/Atividade\s+Responsável\s+Prazo/);
    expect(text).toContain(`Página ${pages.length} de ${pages.length}`);
  });
});
