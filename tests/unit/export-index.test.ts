// @vitest-environment node
import { describe, expect, it } from "vitest";
import { contentDisposition, exportDocument, safeFilename } from "@/lib/export";
import { markdownToMarkdownFile } from "@/lib/export/markdown";

describe("safeFilename", () => {
  it("remove acentos e gera slug ASCII", () => {
    expect(safeFilename("ATA DE REUNIÃO Nº 001/2026 — Ação & Orçamento", "pdf")).toBe(
      "ata-de-reuniao-no-001-2026-acao-orcamento.pdf",
    );
    expect(safeFilename("Reunião", ".DOCX")).toBe("reuniao.docx");
  });
  it("limita a 80 caracteres e tem fallback", () => {
    const name = safeFilename("Planejamento comercial ".repeat(10), "docx");
    expect(name.length).toBeLessThanOrEqual(80);
    expect(name.endsWith(".docx")).toBe(true);
    expect(name).not.toMatch(/-\.docx$/);
    expect(safeFilename("⚠️ 😀", "md")).toBe("documento.md");
    expect(safeFilename("../../etc/passwd", "md")).toBe("etc-passwd.md");
  });
});

describe("contentDisposition", () => {
  it("usa fallback ASCII e filename* UTF-8", () => {
    expect(contentDisposition("Ata de reunião (1).pdf")).toBe(
      `attachment; filename="Ata de reuniao (1).pdf"; filename*=UTF-8''Ata%20de%20reuni%C3%A3o%20%281%29.pdf`,
    );
    expect(contentDisposition('a"b\\c.md', "inline")).toBe(`inline; filename="a_b_c.md"; filename*=UTF-8''a%22b%5Cc.md`);
  });
});

describe("markdownToMarkdownFile", () => {
  it("adiciona comentário de cabeçalho e normaliza quebras", () => {
    const out = markdownToMarkdownFile("﻿# Título\r\n\r\nLinha  \r\nOutra   \r\n", {
      title: "Ata --> x",
      generatedAt: new Date("2026-12-12T10:00:00Z"),
    });
    expect(out).toBe(
      "<!--\n  title: Ata –> x\n  generatedAt: 2026-12-12T10:00:00.000Z\n  generator: Grava Eu\n-->\n\n# Título\n\nLinha  \nOutra\n",
    );
  });
});

describe("exportDocument", () => {
  const md = "# Ata\n\nPlano de ação";
  it("md", async () => {
    const r = await exportDocument("md", md, { title: "Ata" });
    expect(r.extension).toBe("md");
    expect(r.contentType).toBe("text/markdown; charset=utf-8");
    expect(typeof r.body).toBe("string");
  });
  it("pdf e docx", async () => {
    const pdf = await exportDocument("pdf", md, { title: "Ata" });
    expect(pdf.contentType).toBe("application/pdf");
    expect(pdf.body).toBeInstanceOf(Uint8Array);
    const docx = await exportDocument("docx", md, { title: "Ata" });
    expect(docx.extension).toBe("docx");
    expect(docx.contentType).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });
});
