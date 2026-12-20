import { assertGrosze, formatGroszeXml, sumGrosze } from './money';
import type {
  AppSettings,
  JpkCelZlozenia,
  JpkGenerationResult,
  JpkXmlRow,
  RevenueEntry,
  RyczaltRate,
  ValidationIssue,
} from './types';
import {
  isValidCelZlozenia,
  isValidDateString,
  mustOmitContractorAndKsef,
  normalizeTaxId,
  normalizeXmlToken,
  validateEntry,
  validateSettingsForJpk,
} from './validators';

export const JPK_TARGET_NAMESPACE = 'http://jpk.mf.gov.pl/wzor/2024/10/30/10301/';
export const ETD_NAMESPACE =
  'http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/';
export const KUS_NAMESPACE =
  'http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/KodyUrzedowSkarbowych/';

/**
 * Escapuje znaki specjalne XML zgodnie z wymogami kodowania UTF-8 w XML 1.0.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatIsoTimestampUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}Z`
  );
}

export function createEmptyRateBreakdown(): Record<RyczaltRate, number> {
  return {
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
}

/**
 * Przekształca listę logicznych dokumentów RevenueEntry w listę węzłów <EWPWiersz>:
 * - filtruje tylko wpisy ACTIVE mieszczące się w zakresie [dateFrom, dateTo] wg K_3,
 * - pomija linie z kwotą 0.00,
 * - rozwija dokumenty wielostawkowe na wiele węzłów z powielonymi K_1–K_7 i K_10,
 * - wymusza pominięcie K_5, K_6 i K_7 dla kasy fiskalnej i dowodów wewnętrznych.
 */
export function expandEntriesToXmlRows(
  entries: readonly RevenueEntry[],
  dateFrom: string,
  dateTo: string,
): JpkXmlRow[] {
  const sorted = [...entries]
    .filter(
      (entry) =>
        entry.status === 'ACTIVE' &&
        entry.revenueDate >= dateFrom &&
        entry.revenueDate <= dateTo,
    )
    .sort((a, b) => a.lp - b.lp || a.revenueDate.localeCompare(b.revenueDate));

  const rows: JpkXmlRow[] = [];

  for (const entry of sorted) {
    const omitKsefAndContractor = mustOmitContractorAndKsef(entry.documentType);
    const k5 = !omitKsefAndContractor && entry.ksefNumber?.trim()
      ? entry.ksefNumber.trim()
      : undefined;
    const k6 = !omitKsefAndContractor && entry.contractorCountryCode?.trim()
      ? entry.contractorCountryCode.trim().toUpperCase()
      : undefined;
    const k7 = !omitKsefAndContractor && entry.contractorTaxId?.trim()
      ? normalizeTaxId(entry.contractorTaxId)
      : undefined;
    const k10 = entry.notes ? normalizeXmlToken(entry.notes) || undefined : undefined;

    for (const line of entry.lines) {
      assertGrosze(line.amountGrosze);
      // Zakaz wierszy zerowych w XML JPK_EWP(4)
      if (line.amountGrosze === 0) continue;

      rows.push({
        k1: entry.lp,
        k2: entry.entryDate,
        k3: entry.revenueDate,
        k4: normalizeXmlToken(entry.documentNumber),
        k5,
        k6,
        k7,
        k8Grosze: line.amountGrosze,
        k8Formatted: formatGroszeXml(line.amountGrosze),
        k9: line.rate,
        k10,
      });
    }
  }

  return rows;
}

export interface GenerateJpkParams {
  settings: AppSettings;
  entries: readonly RevenueEntry[];
  dateFrom: string;
  dateTo: string;
  celZlozenia: JpkCelZlozenia;
  generatedAt?: Date;
}

/**
 * Generuje plik XML zgodny ze strukturą JPK_EWP(4) v1-0.
 * Wszystkie obliczenia kwot i sum kontrolnych wykonywane są wyłącznie w groszach.
 */
export function generateJpkEwpXml(params: GenerateJpkParams): JpkGenerationResult {
  const { settings, entries, dateFrom, dateTo, celZlozenia } = params;
  const generatedAt = params.generatedAt ?? new Date();
  const errors: ValidationIssue[] = [];

  if (!isValidCelZlozenia(celZlozenia)) {
    errors.push({
      severity: 'error',
      field: 'celZlozenia',
      message: 'Cel złożenia (CelZlozenia) musi mieć wartość 0 (na żądanie), 1 (pierwsze złożenie) lub 2 (korekta).',
    });
  }

  if (Number.isNaN(generatedAt.getTime())) {
    errors.push({
      severity: 'error',
      field: 'generatedAt',
      message: 'Data i czas wytworzenia pliku JPK (DataWytworzeniaJPK) są nieprawidłowe.',
    });
  }

  if (!isValidDateString(dateFrom) || !isValidDateString(dateTo)) {
    errors.push({
      severity: 'error',
      field: 'dateRange',
      message: 'Zakres dat (DataOd / DataDo) musi być w formacie RRRR-MM-DD (1900–2050).',
    });
  } else if (dateFrom > dateTo) {
    errors.push({
      severity: 'error',
      field: 'dateRange',
      message: 'Data początkowa (DataOd) nie może być późniejsza niż data końcowa (DataDo).',
    });
  }

  for (const issue of validateSettingsForJpk(settings)) {
    if (issue.severity === 'error') errors.push(issue);
  }

  const relevantEntries = entries.filter(
    (e) =>
      e.status === 'ACTIVE' && e.revenueDate >= dateFrom && e.revenueDate <= dateTo,
  );

  for (const entry of relevantEntries) {
    for (const issue of validateEntry(entry, relevantEntries)) {
      if (issue.severity === 'error') errors.push(issue);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const rows = expandEntriesToXmlRows(entries, dateFrom, dateTo);

  // Pułapka XSD: EWPCtrl/LiczbaWierszy jest typu tns:TNaturalnyJPK (minExclusive="0")
  if (rows.length === 0) {
    return {
      ok: false,
      errors: [
        {
          severity: 'error',
          message:
            'Brak aktywnych niezerowych wierszy przychodu w wybranym okresie. Schemat JPK_EWP(4) wymaga co najmniej 1 wiersza (EWPCtrl/LiczbaWierszy > 0).',
        },
      ],
    };
  }

  const totalRevenueGrosze = sumGrosze(rows.map((r) => r.k8Grosze));
  const totalRevenueFormatted = formatGroszeXml(totalRevenueGrosze);

  const rateBreakdownGrosze = createEmptyRateBreakdown();
  for (const row of rows) {
    rateBreakdownGrosze[row.k9] = assertGrosze(
      rateBreakdownGrosze[row.k9] + row.k8Grosze,
    );
  }

  const nipClean = normalizeTaxId(settings.nip);
  const emailClean = normalizeXmlToken(settings.email);
  const phoneClean = normalizeXmlToken(settings.phone);

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<JPK xmlns="${JPK_TARGET_NAMESPACE}" xmlns:etd="${ETD_NAMESPACE}" xmlns:kus="${KUS_NAMESPACE}">`,
    '  <Naglowek>',
    '    <KodFormularza kodSystemowy="JPK_EWP (4)" wersjaSchemy="1-0">JPK_EWP</KodFormularza>',
    '    <WariantFormularza>4</WariantFormularza>',
    `    <CelZlozenia>${escapeXml(celZlozenia)}</CelZlozenia>`,
    `    <DataWytworzeniaJPK>${formatIsoTimestampUtc(generatedAt)}</DataWytworzeniaJPK>`,
    `    <DataOd>${escapeXml(dateFrom)}</DataOd>`,
    `    <DataDo>${escapeXml(dateTo)}</DataDo>`,
    `    <KodUrzedu>${escapeXml(settings.taxOfficeCode.trim())}</KodUrzedu>`,
    '  </Naglowek>',
    '  <Podmiot1 rola="Podatnik">',
  ];

  if (settings.entityType === 'OSOBA_FIZYCZNA') {
    lines.push('    <OsobaFizyczna>');
    lines.push(`      <etd:NIP>${escapeXml(nipClean)}</etd:NIP>`);
    lines.push(
      `      <etd:ImiePierwsze>${escapeXml(normalizeXmlToken(settings.firstName))}</etd:ImiePierwsze>`,
    );
    lines.push(
      `      <etd:Nazwisko>${escapeXml(normalizeXmlToken(settings.lastName))}</etd:Nazwisko>`,
    );
    lines.push(
      `      <etd:DataUrodzenia>${escapeXml(settings.birthDate.trim())}</etd:DataUrodzenia>`,
    );
    if (emailClean) {
      lines.push(`      <Email>${escapeXml(emailClean)}</Email>`);
    }
    if (phoneClean) {
      lines.push(`      <Telefon>${escapeXml(phoneClean)}</Telefon>`);
    }
    lines.push('    </OsobaFizyczna>');
  } else {
    lines.push('    <OsobaNiefizyczna>');
    lines.push(`      <NIP>${escapeXml(nipClean)}</NIP>`);
    lines.push(
      `      <PelnaNazwa>${escapeXml(normalizeXmlToken(settings.fullName))}</PelnaNazwa>`,
    );
    if (emailClean) {
      lines.push(`      <Email>${escapeXml(emailClean)}</Email>`);
    }
    if (phoneClean) {
      lines.push(`      <Telefon>${escapeXml(phoneClean)}</Telefon>`);
    }
    lines.push('    </OsobaNiefizyczna>');
  }

  if (settings.modules.kasowyPit) {
    lines.push('    <Kasowy_PIT>1</Kasowy_PIT>');
  }

  lines.push('  </Podmiot1>');

  for (const row of rows) {
    lines.push('  <EWPWiersz>');
    lines.push(`    <K_1>${row.k1}</K_1>`);
    lines.push(`    <K_2>${escapeXml(row.k2)}</K_2>`);
    lines.push(`    <K_3>${escapeXml(row.k3)}</K_3>`);
    lines.push(`    <K_4>${escapeXml(row.k4)}</K_4>`);
    if (row.k5) {
      lines.push(`    <K_5>${escapeXml(row.k5)}</K_5>`);
    }
    if (row.k6) {
      lines.push(`    <K_6>${escapeXml(row.k6)}</K_6>`);
    }
    if (row.k7) {
      lines.push(`    <K_7>${escapeXml(row.k7)}</K_7>`);
    }
    lines.push(`    <K_8>${row.k8Formatted}</K_8>`);
    lines.push(`    <K_9>${row.k9}</K_9>`);
    if (row.k10) {
      lines.push(`    <K_10>${escapeXml(row.k10)}</K_10>`);
    }
    lines.push('  </EWPWiersz>');
  }

  lines.push('  <EWPCtrl>');
  lines.push(`    <LiczbaWierszy>${rows.length}</LiczbaWierszy>`);
  lines.push(`    <SumaPrzychodow>${totalRevenueFormatted}</SumaPrzychodow>`);
  lines.push('  </EWPCtrl>');
  lines.push('</JPK>');

  return {
    ok: true,
    xml: lines.join('\n'),
    rows,
    rowCount: rows.length,
    totalRevenueGrosze,
    totalRevenueFormatted,
    rateBreakdownGrosze,
  };
}
