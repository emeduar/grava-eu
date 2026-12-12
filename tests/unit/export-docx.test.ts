// @vitest-environment node
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { imageSize, markdownToDocx } from "@/lib/export/docx";

const SAMPLE = `# ATA DE REUNIÃO Nº 001/2026
> ⚠️ Documento de TESTE
## Informações gerais
**Assunto:** Planejamento comercial
**Data:** 12/12/2026
## Participantes
- Eduardo
- Mariana Silva (Empresa XYZ, Diretora)

1. Primeiro
2. Segundo
## 5. Plano de ação
| Atividade | Responsável | Prazo |
|---|---|---|
| Enviar contrato | Mariana | 18/12/2026 |
| Revisar orçamento final | Não definido | Não definido |
### Detalhes
## Assinaturas
______________________________
Eduardo
`;

const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
);

/** Leitor mínimo de ZIP (diretório central) para inspecionar o .docx. */
function unzip(data: Uint8Array): Map<string, string> {
  const buf = Buffer.from(data);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("não é um zip");
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(ptr + 10);
    const size = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const local = buf.readUInt32LE(ptr + 42);
    const name = buf.toString("utf8", ptr + 46, ptr + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const chunk = buf.subarray(start, start + size);
    files.set(name, (method === 8 ? inflateRawSync(chunk) : chunk).toString("utf8"));
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

describe("markdownToDocx", () => {
  it("gera um .docx (zip) com títulos Word, tabela e listas", async () => {
    const docx = await markdownToDocx(SAMPLE, {
      title: "Ata 001/2026",
      header: "Grava Eu",
      footer: "Confidencial",
      watermark: "RASCUNHO",
      logo: { data: PNG, mime: "image/png" },
    });
    expect(Buffer.from(docx.subarray(0, 2)).toString("latin1")).toBe("PK");
    const files = unzip(docx);
    const xml = files.get("word/document.xml") ?? "";
    expect(xml).toContain("Plano de ação");
    expect(xml).toContain("REUNIÃO Nº 001/2026");
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain('<w:pStyle w:val="Heading1"/>');
    expect(xml).toContain('<w:pStyle w:val="Heading2"/>');
    expect(xml).toContain('<w:pStyle w:val="Heading3"/>');
    expect(xml).toContain("<w:tblHeader");
    expect(xml).toContain('w:fill="F7F8F5"');
    expect(xml).toContain("<w:numPr>");
    expect(xml).toContain("Eduardo");

    const headerXml = [...files.entries()].filter(([n]) => /^word\/header\d*\.xml$/.test(n)).map(([, x]) => x).join("");
    expect(headerXml).toContain("RASCUNHO");
    expect(headerXml).toContain("Grava Eu");
    expect([...files.keys()].some((n) => n.startsWith("word/media/"))).toBe(true);

    const footerXml = [...files.entries()].filter(([n]) => /^word\/footer\d*\.xml$/.test(n)).map(([, x]) => x).join("");
    expect(footerXml).toContain("Página");
    expect(footerXml).toContain("NUMPAGES");
    expect(footerXml).toContain("Confidencial");

    const styles = files.get("word/styles.xml") ?? "";
    expect(styles).toContain('w:styleId="Heading1"');
    expect(styles).toContain("pt-BR");

    const core = files.get("docProps/core.xml") ?? "";
    expect(core).toContain("Ata 001/2026");
  });

  it("lê dimensões de PNG e JPEG", () => {
    expect(imageSize(PNG)).toEqual({ width: 1, height: 1 });
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0]);
    expect(imageSize(jpeg)).toEqual({ width: 64, height: 32 });
    expect(imageSize(Uint8Array.from([1, 2, 3]))).toBeNull();
  });
});
