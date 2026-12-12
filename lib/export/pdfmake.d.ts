// Tipagem mínima do pdfmake 0.3 (servidor/Node). O pacote não traz tipos próprios
// e `@types/pdfmake` descreve a API 0.2, que é diferente.
declare module "pdfmake" {
  type FontFamily = { normal: string; bold: string; italics: string; bolditalics: string };

  interface PdfMakeVirtualFs {
    existsSync(filename: string): boolean;
    writeFileSync(filename: string, content: Uint8Array | string): void;
  }

  interface PdfMakeOutputDocument {
    getBuffer(): Promise<Uint8Array>;
  }

  interface PdfMakeServer {
    /** VFS compartilhado entre documentos (fontes registradas uma única vez). */
    sharedVirtualfs: PdfMakeVirtualFs;
    setFonts(fonts: Record<string, FontFamily>): void;
    addFonts(fonts: Record<string, FontFamily>): void;
    setUrlAccessPolicy(callback: (url: string) => boolean): void;
    setLocalAccessPolicy(callback: (path: string) => boolean): void;
    createPdf(docDefinition: object, options?: object): PdfMakeOutputDocument;
  }

  const pdfmake: PdfMakeServer;
  export default pdfmake;
}
