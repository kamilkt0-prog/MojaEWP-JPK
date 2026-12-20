import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import {
  ASSET_ACQUISITION_PLAIN_LABELS,
  ASSET_DISPOSAL_PLAIN_LABELS,
  getTaxOfficeName,
  OFFICIAL_TABLE_RATES,
  RYCZALT_RATE_MAP,
} from './dictionaries';
import {
  formatBpsPl,
  formatGroszePln,
  getEntryTotalGrosze,
  sumGrosze,
} from './money';
import type {
  AppSettings,
  FixedAssetEntry,
  RevenueEntry,
  RyczaltRate,
} from './types';

function formatTaxpayerHeader(settings: AppSettings): string {
  const name =
    settings.entityType === 'OSOBA_FIZYCZNA'
      ? `${settings.firstName} ${settings.lastName}`.trim()
      : settings.fullName.trim();
  const office = `${settings.taxOfficeCode} — ${getTaxOfficeName(settings.taxOfficeCode)}`;
  return `${name || '—'}   |   NIP: ${settings.nip || '—'}   |   Urząd skarbowy: ${office}`;
}

function formatGeneratedDatePl(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface EwpPdfBuildResult {
  docDefinition: TDocumentDefinitions;
  fileName: string;
  activeEntriesCount: number;
  totalRevenueGrosze: number;
  columnTotalsGrosze: Record<RyczaltRate, number>;
}

/**
 * Buduje urzędowy dokument PDF (A4 poziomo) dla 17-kolumnowej Ewidencji Przychodów
 * (Dz.U. 2025 poz. 1294). Kwoty i sumy pochodzą wyłącznie z deterministycznego silnika w groszach.
 */
export function buildEwpPdfDocument(params: {
  settings: AppSettings;
  entries: readonly RevenueEntry[];
  dateFrom: string;
  dateTo: string;
  generatedAt?: Date;
}): EwpPdfBuildResult {
  const { settings, entries, dateFrom, dateTo } = params;
  const generatedAt = params.generatedAt ?? new Date();

  const activeEntries = [...entries]
    .filter(
      (entry) =>
        entry.status === 'ACTIVE' &&
        entry.revenueDate >= dateFrom &&
        entry.revenueDate <= dateTo,
    )
    .sort((a, b) => a.lp - b.lp || a.revenueDate.localeCompare(b.revenueDate));

  const columnTotalsGrosze: Record<RyczaltRate, number> = {
    '17': 0,
    '15': 0,
    '14': 0,
    '12.5': 0,
    '12': 0,
    '10': 0,
    '8.5': 0,
    '5.5': 0,
    '3': 0,
  };

  for (const entry of activeEntries) {
    for (const line of entry.lines) {
      columnTotalsGrosze[line.rate] += line.amountGrosze;
    }
  }

  const totalRevenueGrosze = sumGrosze(activeEntries.map(getEntryTotalGrosze));

  const headerRow: TableCell[] = [
    { text: '1.\nLp.', style: 'th', alignment: 'center' },
    { text: '2.\nData wpisu', style: 'th', alignment: 'center' },
    { text: '3.\nData przychodu', style: 'th', alignment: 'center' },
    { text: '4.\nNr KSeF', style: 'th' },
    { text: '5.\nNr dowodu', style: 'th' },
    { text: '6.\nID kontr.', style: 'th' },
    ...OFFICIAL_TABLE_RATES.map(
      (rate, idx): TableCell => ({
        text: `${idx + 7}.\n${RYCZALT_RATE_MAP[rate].label}`,
        style: 'th',
        alignment: 'right',
      }),
    ),
    { text: '16.\nOgółem', style: 'th', alignment: 'right' },
    { text: '17.\nUwagi', style: 'th' },
  ];

  const bodyRows: TableCell[][] = activeEntries.map((entry) => {
    const rowByRate = new Map<RyczaltRate, number>();
    for (const line of entry.lines) {
      rowByRate.set(line.rate, (rowByRate.get(line.rate) ?? 0) + line.amountGrosze);
    }
    const rowTotal = getEntryTotalGrosze(entry);
    const contractorId = entry.contractorTaxId
      ? `${entry.contractorCountryCode ? `${entry.contractorCountryCode} ` : ''}${entry.contractorTaxId}`
      : '';

    return [
      { text: String(entry.lp), style: 'td', alignment: 'center' },
      { text: entry.entryDate, style: 'td', alignment: 'center' },
      { text: entry.revenueDate, style: 'td', alignment: 'center' },
      { text: entry.ksefNumber ?? '', style: 'tdSmall' },
      { text: entry.documentNumber, style: 'tdBold' },
      { text: contractorId, style: 'tdSmall' },
      ...OFFICIAL_TABLE_RATES.map((rate): TableCell => {
        const val = rowByRate.get(rate);
        return {
          text: val !== undefined && val !== 0 ? formatGroszePln(val, false) : '',
          style: 'tdNum',
          alignment: 'right',
        };
      }),
      { text: formatGroszePln(rowTotal, false), style: 'tdNumBold', alignment: 'right' },
      { text: entry.notes ?? '', style: 'tdSmall' },
    ];
  });

  if (bodyRows.length === 0) {
    bodyRows.push([
      {
        text: 'Brak aktywnych wpisów przychodu w wybranym okresie.',
        colSpan: 17,
        alignment: 'center',
        margin: [0, 8, 0, 8],
        fontSize: 8,
        color: '#475569',
      },
      ...Array.from({ length: 16 }, (): TableCell => ({ text: '' })),
    ]);
  }

  const totalRow: TableCell[] = [
    {
      text: 'RAZEM (aktywne wpisy, bez anulowanych):',
      colSpan: 6,
      style: 'tf',
      alignment: 'right',
    },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    ...OFFICIAL_TABLE_RATES.map(
      (rate): TableCell => ({
        text:
          columnTotalsGrosze[rate] !== 0
            ? formatGroszePln(columnTotalsGrosze[rate], false)
            : '0,00',
        style: 'tfNum',
        alignment: 'right',
      }),
    ),
    { text: formatGroszePln(totalRevenueGrosze, false), style: 'tfNum', alignment: 'right' },
    { text: 'PLN', style: 'tf', alignment: 'center' },
  ];

  const content: Content[] = [
    {
      text: 'EWIDENCJA PRZYCHODÓW',
      fontSize: 13,
      bold: true,
      color: '#0F2942',
      margin: [0, 0, 0, 2],
    },
    {
      text: `Wzór urzędowy 17-kolumnowy (Dz.U. 2025 poz. 1294) • Zgodne z JPK_EWP(4) v1-0 • Okres: ${dateFrom} — ${dateTo}`,
      fontSize: 8,
      color: '#475569',
      margin: [0, 0, 0, 3],
    },
    {
      text: formatTaxpayerHeader(settings),
      fontSize: 8,
      bold: true,
      color: '#0F172A',
      margin: [0, 0, 0, 8],
    },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [
          20, 46, 46, 92, 58, 54,
          36, 36, 36, 36, 36, 36, 36, 38, 34,
          46, '*',
        ],
        body: [headerRow, ...bodyRows, totalRow],
      },
      layout: {
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        paddingLeft: () => 2.5,
        paddingRight: () => 2.5,
        paddingTop: () => 3,
        paddingBottom: () => 3,
      },
    },
    {
      text: `Liczba aktywnych dokumentów: ${activeEntries.length} • Łączny przychód: ${formatGroszePln(totalRevenueGrosze)} • Wygenerowano lokalnie: ${formatGeneratedDatePl(generatedAt)}`,
      fontSize: 7.5,
      color: '#475569',
      margin: [0, 8, 0, 0],
    },
  ];

  const docDefinition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [18, 22, 18, 24],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 7,
      color: '#0F172A',
    },
    styles: {
      th: {
        fillColor: '#0F2942',
        color: '#FFFFFF',
        bold: true,
        fontSize: 6.2,
      },
      td: { fontSize: 6.4 },
      tdBold: { fontSize: 6.4, bold: true },
      tdSmall: { fontSize: 5.5, color: '#334155' },
      tdNum: { fontSize: 6.3 },
      tdNumBold: { fontSize: 6.4, bold: true, color: '#0F2942' },
      tf: { fillColor: '#F1F5F9', bold: true, fontSize: 6.5 },
      tfNum: { fillColor: '#F1F5F9', bold: true, fontSize: 6.4, color: '#0F2942' },
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: `MojaEWP-JPK • Ewidencja Przychodów (${dateFrom} – ${dateTo})`,
          fontSize: 6.5,
          color: '#64748B',
          margin: [18, 6, 0, 0],
        },
        {
          text: `Strona ${currentPage} z ${pageCount}`,
          alignment: 'right',
          fontSize: 6.5,
          color: '#64748B',
          margin: [0, 6, 18, 0],
        },
      ],
    }),
    content,
  };

  return {
    docDefinition,
    fileName: `Ewidencja_Przychodow_EWP_${dateFrom}_${dateTo}.pdf`,
    activeEntriesCount: activeEntries.length,
    totalRevenueGrosze,
    columnTotalsGrosze,
  };
}

export interface StPdfBuildResult {
  docDefinition: TDocumentDefinitions;
  fileName: string;
  rowCount: number;
  activeCount: number;
  disposedCount: number;
  totalInitialValueGrosze: number;
  totalActiveInitialValueGrosze: number;
  totalEffectiveActiveValueGrosze: number;
}

/**
 * Buduje urzędowy dokument PDF (A4 poziomo) dla Wykazu Środków Trwałych i WNiP
 * w czytelnym układzie 11-kolumnowym (bez technicznych nazw pól XML).
 * Kwoty i sumy pochodzą wyłącznie z deterministycznego silnika w groszach.
 */
export function buildStPdfDocument(params: {
  settings: AppSettings;
  assets: readonly FixedAssetEntry[];
  dateFrom: string;
  dateTo: string;
  generatedAt?: Date;
}): StPdfBuildResult {
  const { settings, assets, dateFrom, dateTo } = params;
  const generatedAt = params.generatedAt ?? new Date();

  const sortedAssets = [...assets].sort(
    (a, b) => a.lp - b.lp || a.acceptanceDate.localeCompare(b.acceptanceDate),
  );
  const activeAssets = sortedAssets.filter((a) => !a.disposal);
  const disposedCount = sortedAssets.length - activeAssets.length;

  const totalInitialValueGrosze = sumGrosze(
    sortedAssets.map((a) => a.initialValueGrosze),
  );
  const totalActiveInitialValueGrosze = sumGrosze(
    activeAssets.map((a) => a.initialValueGrosze),
  );
  const totalEffectiveActiveValueGrosze = sumGrosze(
    activeAssets.map((a) => a.updatedInitialValueGrosze ?? a.initialValueGrosze),
  );

  const headerRow: TableCell[] = [
    { text: 'Lp.', style: 'th', alignment: 'center' },
    { text: 'Data nabycia', style: 'th', alignment: 'center' },
    { text: 'Data przyjęcia\ndo używania', style: 'th', alignment: 'center' },
    { text: 'Nazwa i nr dokumentu\nstwierdzającego nabycie', style: 'th' },
    { text: 'Nazwa środka trwałego lub\nwartości niematerialnej i prawnej', style: 'th' },
    { text: 'Symbol Klasyfikacji\nŚrodków Trwałych\n(KŚT)', style: 'th', alignment: 'center' },
    { text: 'Wartość\npoczątkowa', style: 'th', alignment: 'right' },
    { text: 'Stawka\namortyzacyjna', style: 'th', alignment: 'right' },
    { text: 'Zaktualizowana\nwartość początkowa', style: 'th', alignment: 'right' },
    { text: 'Data\nlikwidacji/zbycia', style: 'th', alignment: 'center' },
    { text: 'Przyczyna\nlikwidacji/zbycia', style: 'th' },
  ];

  const bodyRows: TableCell[][] = sortedAssets.map((asset) => {
    const kindShort = asset.assetKind === 'ST' ? 'ST' : 'WNiP';
    const acqLabel = ASSET_ACQUISITION_PLAIN_LABELS[asset.acquisitionType];
    const docText = asset.acceptanceDocumentNumber?.trim()
      ? `${acqLabel}\n${asset.acceptanceDocumentNumber.trim()}`
      : acqLabel;

    let disposalReasonText = '—';
    if (asset.disposal) {
      const reason = ASSET_DISPOSAL_PLAIN_LABELS[asset.disposal.reason];
      const ksefList = asset.disposal.ksefNumbers.map((k) => k.trim()).filter(Boolean);
      disposalReasonText = `${reason}\nDok.: ${asset.disposal.documentNumber}`;
      if (ksefList.length > 0) {
        disposalReasonText += `\nKSeF: ${ksefList.join(', ')}`;
      }
    }

    return [
      { text: String(asset.lp), style: 'td', alignment: 'center' },
      {
        text: [
          { text: `${asset.acquisitionDate}\n`, style: 'td' },
          { text: kindShort, style: 'tdSmall' },
        ],
        alignment: 'center',
      },
      { text: asset.acceptanceDate, style: 'td', alignment: 'center' },
      { text: docText, style: 'tdSmall' },
      { text: asset.name, style: 'tdBold' },
      { text: asset.kstSymbol?.trim() || '—', style: 'td', alignment: 'center' },
      {
        text: formatGroszePln(asset.initialValueGrosze, false),
        style: 'tdNumBold',
        alignment: 'right',
      },
      { text: formatBpsPl(asset.depreciationRateBps), style: 'tdNum', alignment: 'right' },
      {
        text:
          asset.updatedInitialValueGrosze !== undefined
            ? formatGroszePln(asset.updatedInitialValueGrosze, false)
            : '—',
        style: 'tdNum',
        alignment: 'right',
      },
      {
        text: asset.disposal ? asset.disposal.date : '—',
        style: 'td',
        alignment: 'center',
      },
      { text: disposalReasonText, style: 'tdSmall' },
    ];
  });

  if (bodyRows.length === 0) {
    bodyRows.push([
      {
        text: 'Brak składników majątku w wykazie w wybranym okresie.',
        colSpan: 11,
        alignment: 'center',
        margin: [0, 8, 0, 8],
        fontSize: 8,
        color: '#475569',
      },
      ...Array.from({ length: 10 }, (): TableCell => ({ text: '' })),
    ]);
  }

  const totalRow: TableCell[] = [
    {
      text: 'RAZEM wartość początkowa:',
      colSpan: 6,
      style: 'tf',
      alignment: 'right',
    },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    { text: '', style: 'tf' },
    {
      text: formatGroszePln(totalInitialValueGrosze, false),
      style: 'tfNum',
      alignment: 'right',
    },
    { text: '—', style: 'tf', alignment: 'center' },
    {
      text: formatGroszePln(totalEffectiveActiveValueGrosze, false),
      style: 'tfNum',
      alignment: 'right',
    },
    {
      text: `Aktywne: ${activeAssets.length} | Wykreślone: ${disposedCount} (PLN)`,
      colSpan: 2,
      style: 'tf',
      alignment: 'center',
    },
    { text: '', style: 'tf' },
  ];

  const content: Content[] = [
    {
      text: 'WYKAZ ŚRODKÓW TRWAŁYCH ORAZ WARTOŚCI NIEMATERIALNYCH I PRAWNYCH',
      fontSize: 12.5,
      bold: true,
      color: '#0F2942',
      margin: [0, 0, 0, 2],
    },
    {
      text: `Wykaz dla podmiotów prowadzących ewidencję przychodów (ryczałt) • Okres: ${dateFrom} — ${dateTo}`,
      fontSize: 8,
      color: '#475569',
      margin: [0, 0, 0, 3],
    },
    {
      text: formatTaxpayerHeader(settings),
      fontSize: 8,
      bold: true,
      color: '#0F172A',
      margin: [0, 0, 0, 6],
    },
    {
      text: 'Uwaga prawna: na podstawie Dz.U. 2026 poz. 1697 ryczałtowcy są zwolnieni z obowiązku wysyłki pliku JPK_ST(1) za lata 2026–2028, jednak sam wykaz należy prowadzić na bieżąco.',
      fontSize: 6.8,
      italics: true,
      color: '#475569',
      margin: [0, 0, 0, 6],
    },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [24, 58, 56, 86, 130, 56, 58, 48, 62, 56, '*'],
        body: [headerRow, ...bodyRows, totalRow],
      },
      layout: {
        hLineColor: () => '#CBD5E1',
        vLineColor: () => '#CBD5E1',
        hLineWidth: () => 0.5,
        vLineWidth: () => 0.5,
        paddingLeft: () => 3,
        paddingRight: () => 3,
        paddingTop: () => 3.5,
        paddingBottom: () => 3.5,
      },
    },
    {
      text: `Łączna wartość początkowa aktywnych: ${formatGroszePln(totalActiveInitialValueGrosze)} • Z uwzględnieniem ulepszeń: ${formatGroszePln(totalEffectiveActiveValueGrosze)} • Wygenerowano lokalnie: ${formatGeneratedDatePl(generatedAt)}`,
      fontSize: 7.2,
      color: '#475569',
      margin: [0, 8, 0, 0],
    },
  ];

  const docDefinition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [18, 22, 18, 24],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 7,
      color: '#0F172A',
    },
    styles: {
      th: {
        fillColor: '#0F2942',
        color: '#FFFFFF',
        bold: true,
        fontSize: 6.5,
      },
      td: { fontSize: 6.5 },
      tdBold: { fontSize: 6.6, bold: true },
      tdSmall: { fontSize: 5.8, color: '#334155' },
      tdNum: { fontSize: 6.5 },
      tdNumBold: { fontSize: 6.5, bold: true, color: '#0F2942' },
      tf: { fillColor: '#F1F5F9', bold: true, fontSize: 6.5 },
      tfNum: { fillColor: '#F1F5F9', bold: true, fontSize: 6.5, color: '#0F2942' },
    },
    footer: (currentPage: number, pageCount: number) => ({
      columns: [
        {
          text: `MojaEWP-JPK • Wykaz ST i WNiP — JPK_ST(1) EWP (${dateFrom} – ${dateTo})`,
          fontSize: 6.5,
          color: '#64748B',
          margin: [18, 6, 0, 0],
        },
        {
          text: `Strona ${currentPage} z ${pageCount}`,
          alignment: 'right',
          fontSize: 6.5,
          color: '#64748B',
          margin: [0, 6, 18, 0],
        },
      ],
    }),
    content,
  };

  return {
    docDefinition,
    fileName: `Wykaz_ST_WNiP_EWP_${dateFrom}_${dateTo}.pdf`,
    rowCount: sortedAssets.length,
    activeCount: activeAssets.length,
    disposedCount,
    totalInitialValueGrosze,
    totalActiveInitialValueGrosze,
    totalEffectiveActiveValueGrosze,
  };
}
