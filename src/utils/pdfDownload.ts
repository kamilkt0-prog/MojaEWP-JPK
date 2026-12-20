import type { TDocumentDefinitions } from 'pdfmake/interfaces';

interface PdfMakeLike {
  vfs?: Record<string, string>;
  createPdf: (docDefinition: TDocumentDefinitions) => { download: (fileName: string) => void };
}

/**
 * Leniwie ładuje pdfmake i wbudowaną czcionkę Roboto (pełne polskie znaki UTF-8 offline),
 * po czym pobiera gotowy plik PDF bezpośrednio w przeglądarce użytkownika.
 */
export async function downloadPdfDocument(
  docDefinition: TDocumentDefinitions,
  fileName: string,
): Promise<void> {
  const pdfMakeModule = (await import('pdfmake/build/pdfmake')) as unknown as {
    default?: PdfMakeLike;
  } & PdfMakeLike;
  const vfsModule = (await import('pdfmake/build/vfs_fonts')) as unknown as {
    default?: { pdfMake?: { vfs?: Record<string, string> } } & Record<string, string>;
    pdfMake?: { vfs?: Record<string, string> };
  } & Record<string, string>;

  const pdfMake: PdfMakeLike = pdfMakeModule.default ?? pdfMakeModule;
  const resolvedVfs =
    vfsModule.pdfMake?.vfs ??
    vfsModule.default?.pdfMake?.vfs ??
    (vfsModule.default as Record<string, string> | undefined) ??
    (vfsModule as Record<string, string>);

  if (!pdfMake.vfs && resolvedVfs) {
    pdfMake.vfs = resolvedVfs;
  }

  pdfMake.createPdf(docDefinition).download(fileName);
}
