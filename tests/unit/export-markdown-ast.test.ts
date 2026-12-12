// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeEntities, parseMarkdown, plainText, type Block } from "@/lib/export/markdown-ast";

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

function find<T extends Block["type"]>(blocks: Block[], type: T): Extract<Block, { type: T }>[] {
  return blocks.filter((b): b is Extract<Block, { type: T }> => b.type === type);
}

describe("parseMarkdown", () => {
  const blocks = parseMarkdown(SAMPLE);

  it("lê títulos com nível", () => {
    const headings = find(blocks, "heading").map((h) => [h.level, plainText(h.runs)]);
    expect(headings).toEqual([
      [1, "ATA DE REUNIÃO Nº 001/2026"],
      [2, "Informações gerais"],
      [2, "Participantes"],
      [2, "5. Plano de ação"],
      [2, "Assinaturas"],
    ]);
  });

  it("mantém negrito e quebras de linha no parágrafo", () => {
    const [p] = find(blocks, "paragraph");
    expect(p.runs[0]).toEqual({ text: "Assunto:", bold: true });
    expect(plainText(p.runs)).toBe("Assunto: Planejamento comercial\nData: 12/12/2026");
  });

  it("citação, lista e tabela", () => {
    expect(plainText(find(blocks, "blockquote")[0].runs)).toBe("⚠️ Documento de TESTE");
    const [list] = find(blocks, "list");
    expect(list.ordered).toBe(false);
    expect(list.items.map((i) => plainText(i.runs))).toEqual(["Eduardo", "Mariana Silva (Empresa XYZ, Diretora)"]);
    const [table] = find(blocks, "table");
    expect(table.header.map(plainText)).toEqual(["Atividade", "Responsável", "Prazo"]);
    expect(table.rows[1].map(plainText)).toEqual(["Revisar orçamento final", "Não definido", "Não definido"]);
  });

  it("converte linhas de assinatura em blocos de assinatura", () => {
    expect(find(blocks, "hr")).toHaveLength(0);
    const [sig] = find(blocks, "signatures");
    expect(sig.items).toEqual([{ name: "Eduardo", details: [] }]);
  });

  it("várias assinaturas com detalhes", () => {
    const md = `## Assinaturas\n\n_______________\nEduardo\nGerente\n\n_______________\nMariana Silva\n\n## Anexos\n\n---\n\nTexto`;
    const b = parseMarkdown(md);
    expect(find(b, "signatures")[0].items).toEqual([
      { name: "Eduardo", details: ["Gerente"] },
      { name: "Mariana Silva", details: [] },
    ]);
    // Fora da seção de assinaturas, a linha horizontal continua sendo hr.
    expect(find(b, "hr")).toHaveLength(1);
  });

  it("listas aninhadas (um nível), numeradas e itálico/código/links", () => {
    const md = `3. um *it* \`cod\`\n   - sub [link](https://x.y)\n     - neto\n4. dois ~~risco~~`;
    const [list] = find(parseMarkdown(md), "list");
    expect(list.ordered).toBe(true);
    expect(list.start).toBe(3);
    expect(list.items[0].runs).toEqual([
      { text: "um " },
      { text: "it", italic: true },
      { text: " " },
      { text: "cod", code: true },
    ]);
    expect(list.items[0].children.map(plainText)).toEqual(["sub link", "neto"]);
    expect(list.items[1].runs[1]).toEqual({ text: "risco", strike: true });
  });

  it("é seguro com HTML e entidades", () => {
    const md = `Olá <script>alert(1)</script> &amp; <b>negrito</b> \\*literal\\* &#231;`;
    const [p] = find(parseMarkdown(md), "paragraph");
    const text = plainText(p.runs);
    expect(text).not.toContain("<script>");
    expect(text).toContain("& negrito *literal* ç");
    expect(decodeEntities("&lt;&#x41;&unknown;")).toBe("<A&unknown;");
  });
});
