import { describe, expect, it } from 'vitest';
import { generateJpkStXml } from '../jpkStXmlGenerator';
import { generateJpkEwpXml } from '../jpkXmlGenerator';
import {
  buildEwpPdfDocument,
  buildStPdfDocument,
  formatPeriodLabelPl,
  getAvailableTaxYears,
  getLedgerPeriodRange,
  resolveDefaultTaxYear,
} from '../pdfDocuments';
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

  it('formatuje etykiety okresów (miesiąc, rok przestępny, cały rok i zakres własny)', () => {
    expect(formatPeriodLabelPl('2027-01-01', '2027-12-31')).toBe('2027');
    expect(formatPeriodLabelPl('2027-01-01', '2027-01-31')).toBe('Styczeń 2027');
    expect(formatPeriodLabelPl('2028-02-01', '2028-02-29')).toBe('Luty 2028');
    expect(formatPeriodLabelPl('2027-01-10', '2027-03-15')).toBe('2027-01-10 — 2027-03-15');

    expect(getLedgerPeriodRange(2027, 'ALL')).toEqual({
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      label: '2027',
    });
    expect(getLedgerPeriodRange(2027, '01')).toEqual({
      dateFrom: '2027-01-01',
      dateTo: '2027-01-31',
      label: 'Styczeń 2027',
    });
    expect(getLedgerPeriodRange(2028, '02')).toEqual({
      dateFrom: '2028-02-01',
      dateTo: '2028-02-29',
      label: 'Luty 2028',
    });
  });

  it('w PDF Ewidencji Przychodów ustawia nagłówek okresu i usuwa zakres dat ze stopki', () => {
    const yearlyPdf = buildEwpPdfDocument({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
    });
    const yearlyContent = JSON.stringify(yearlyPdf.docDefinition.content);
    expect(yearlyContent).toContain('Okres: 2027');
    expect(yearlyContent).not.toContain('2027-01-01 — 2027-12-31');

    const yearlyFooter =
      typeof yearlyPdf.docDefinition.footer === 'function'
        ? JSON.stringify(yearlyPdf.docDefinition.footer(1, 1, { width: 842, height: 595, orientation: 'landscape' }))
        : '';
    expect(yearlyFooter).toContain('MojaEWP-JPK • Ewidencja Przychodów');
    expect(yearlyFooter).not.toContain('2027-01-01');
    expect(yearlyFooter).not.toContain('2027-12-31');

    const monthlyPdf = buildEwpPdfDocument({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-01-31',
    });
    const monthlyContent = JSON.stringify(monthlyPdf.docDefinition.content);
    expect(monthlyContent).toContain('Okres: Styczeń 2027');

    const monthlyFooter =
      typeof monthlyPdf.docDefinition.footer === 'function'
        ? JSON.stringify(monthlyPdf.docDefinition.footer(1, 1, { width: 842, height: 595, orientation: 'landscape' }))
        : '';
    expect(monthlyFooter).toContain('MojaEWP-JPK • Ewidencja Przychodów');
    expect(monthlyFooter).not.toContain('2027-01-01');
    expect(monthlyFooter).not.toContain('2027-01-31');
  });

  it('wyznacza dostępne i domyślne lata podatkowe na przełomie lat (2026 / 2027 / 2028+)', () => {
    const entry2028 = {
      ...SAMPLE_ENTRIES[0]!,
      id: 'y-2028',
      revenueDate: '2028-02-29',
    };

    // Przełom 2027 -> 2028: lista lat zawiera 2028, 2027 (rok bieżący, poprzedni i z wpisów)
    expect(getAvailableTaxYears([...SAMPLE_ENTRIES, entry2028], 2028, true)).toEqual([2028, 2027]);
    expect(resolveDefaultTaxYear([...SAMPLE_ENTRIES, entry2028], 2028)).toBe(2028);

    // Pusta baza w 2028 r.
    expect(getAvailableTaxYears([], 2028, true)).toEqual([2028, 2027]);
    expect(resolveDefaultTaxYear([], 2028)).toBe(2028);

    // Dane demo 2027 przy zegarze 2026
    expect(getAvailableTaxYears(SAMPLE_ENTRIES, 2026, true)).toEqual([2027, 2026, 2025]);
    expect(resolveDefaultTaxYear(SAMPLE_ENTRIES, 2026)).toBe(2027);
  });

  it('w PDF Wykazu ST i WNiP ustawia dynamiczny nagłówek okresu i usuwa zakres dat ze stopki', () => {
    const stPdf = buildStPdfDocument({
      settings: DEFAULT_SETTINGS,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2028-01-01',
      dateTo: '2028-12-31',
    });
    const stContent = JSON.stringify(stPdf.docDefinition.content);
    expect(stContent).toContain('Okres: 2028');
    expect(stContent).not.toContain('2028-01-01 — 2028-12-31');

    const stFooter =
      typeof stPdf.docDefinition.footer === 'function'
        ? JSON.stringify(stPdf.docDefinition.footer(1, 1, { width: 842, height: 595, orientation: 'landscape' }))
        : '';
    expect(stFooter).toContain('MojaEWP-JPK • Wykaz ST i WNiP — JPK_ST(1) EWP');
    expect(stFooter).not.toContain('2028-01-01');
    expect(stFooter).not.toContain('2028-12-31');
  });
});
