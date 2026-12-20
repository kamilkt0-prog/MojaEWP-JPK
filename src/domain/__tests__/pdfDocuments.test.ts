import { describe, expect, it } from 'vitest';
import { generateJpkStXml } from '../jpkStXmlGenerator';
import { generateJpkEwpXml } from '../jpkXmlGenerator';
import { buildEwpPdfDocument, buildStPdfDocument } from '../pdfDocuments';
import { DEFAULT_SETTINGS, SAMPLE_ENTRIES, SAMPLE_FIXED_ASSETS } from '../sampleData';

describe('Tabele urzędowe PDF — zgodność co do grosza z silnikami XML', () => {
  it('PDF Ewidencji Przychodów (17 kolumn) ma identyczną sumę jak XML JPK_EWP(4)', () => {
    const xmlRes = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
    });
    const pdfRes = buildEwpPdfDocument({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
    });

    expect(xmlRes.ok).toBe(true);
    if (!xmlRes.ok) return;

    expect(pdfRes.totalRevenueGrosze).toBe(xmlRes.totalRevenueGrosze);
    expect(pdfRes.columnTotalsGrosze).toEqual(xmlRes.rateBreakdownGrosze);
    expect(pdfRes.activeEntriesCount).toBe(6); // anulowana FV/05/2027 pominięta!
    expect(pdfRes.docDefinition.pageSize).toBe('A4');
    expect(pdfRes.docDefinition.pageOrientation).toBe('landscape');
    expect(JSON.stringify(pdfRes.docDefinition.content)).toContain('EWIDENCJA PRZYCHODÓW');
    expect(JSON.stringify(pdfRes.docDefinition.content)).toContain('41\u00A0691,08');
  });

  it('PDF Wykazu ST i WNiP ma identyczne sumy wartości początkowych jak XML JPK_ST(1)', () => {
    const xmlRes = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
    });
    const pdfRes = buildStPdfDocument({
      settings: DEFAULT_SETTINGS,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
    });

    expect(xmlRes.ok).toBe(true);
    if (!xmlRes.ok) return;

    expect(pdfRes.rowCount).toBe(xmlRes.rowCount);
    expect(pdfRes.activeCount).toBe(xmlRes.activeCount);
    expect(pdfRes.disposedCount).toBe(xmlRes.disposedCount);
    expect(pdfRes.totalInitialValueGrosze).toBe(xmlRes.totalInitialValueGrosze);
    expect(pdfRes.totalActiveInitialValueGrosze).toBe(xmlRes.totalActiveInitialValueGrosze);
    expect(pdfRes.totalEffectiveActiveValueGrosze).toBe(
      xmlRes.totalEffectiveActiveValueGrosze,
    );
    expect(pdfRes.docDefinition.pageSize).toBe('A4');
    expect(pdfRes.docDefinition.pageOrientation).toBe('landscape');
    const serialized = JSON.stringify(pdfRes.docDefinition.content).replace(/\\n/g, ' ');
    expect(serialized).toContain('WYKAZ ŚRODKÓW TRWAŁYCH');
    expect(serialized).toContain('118\u00A0500,00');
    expect(serialized).not.toMatch(/\bF_\d+\b/);
    expect(serialized).toContain('Lp.');
    expect(serialized).toContain('Data nabycia');
    expect(serialized).toContain('Data przyjęcia do używania');
    expect(serialized).toContain('Wartość początkowa');
    expect(serialized).toContain('Stawka amortyzacyjna');
    expect(serialized).toContain('Zaktualizowana wartość początkowa');
    expect(serialized).toContain('Data likwidacji');
    expect(serialized).toContain('Przyczyna likwidacji');
    expect(serialized).not.toContain('ZnacznikST');
  });
});
