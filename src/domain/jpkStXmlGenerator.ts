import { validateFixedAsset } from './jpkStValidators';
import { ETD_NAMESPACE, escapeXml, KUS_NAMESPACE } from './jpkXmlGenerator';
import { assertGrosze, formatBpsXml, formatGroszeXml, sumGrosze } from './money';
import type {
  AppSettings,
  FixedAssetEntry,
  JpkCelZlozenia,
  JpkStGenerationResult,
  ValidationIssue,
} from './types';
import {
  isValidCelZlozenia,
  isValidDateString,
  normalizeTaxId,
  normalizeXmlToken,
  validateSettingsForJpk,
} from './validators';

export const JPK_ST_TARGET_NAMESPACE = 'http://jpk.mf.gov.pl/wzor/2024/11/26/11262/';

function formatIsoTimestampUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}Z`
  );
}

export interface GenerateJpkStParams {
  settings: AppSettings;
  assets: readonly FixedAssetEntry[];
  dateFrom: string;
  dateTo: string;
  celZlozenia: JpkCelZlozenia;
  generatedAt?: Date;
}

/**
 * Generuje plik XML zgodny ze strukturą JPK_ST(1) v1-2 (wyłącznie węzeł EWP, bez PKPIR).
 *
 * Kluczowe wymogi XSD:
 * - KodFormularza: kodSystemowy="JPK_ST (1)" wersjaSchemy="1-2", tekst "JPK_ST"
 * - WariantFormularza = 1
 * - Podmiot1 zawiera obowiązkowy element <ZnacznikST>1</ZnacznikST> (brak Kasowy_PIT!)
 * - Brak węzła PKPIR i brak sekcji sum kontrolnych EWPCtrl
 * - Pusty wykaz <EWP /> jest w pełni poprawny w świetle XSD
 * - Ścisły wybór albo F_2 (ST) albo F_3 (WNiP)
 * - Brak pustego węzła <KSeF/> gdy lista F_15 jest pusta
 */
export function generateJpkStXml(params: GenerateJpkStParams): JpkStGenerationResult {
  const { settings, assets, dateFrom, dateTo, celZlozenia } = params;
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

  const sortedAssets = [...assets].sort(
    (a, b) => a.lp - b.lp || a.acceptanceDate.localeCompare(b.acceptanceDate),
  );

  for (const asset of sortedAssets) {
    for (const issue of validateFixedAsset(asset, sortedAssets)) {
      if (issue.severity === 'error') errors.push(issue);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const nipClean = normalizeTaxId(settings.nip);
  const emailClean = normalizeXmlToken(settings.email);
  const phoneClean = normalizeXmlToken(settings.phone);

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<JPK xmlns="${JPK_ST_TARGET_NAMESPACE}" xmlns:etd="${ETD_NAMESPACE}" xmlns:kus="${KUS_NAMESPACE}">`,
    '  <Naglowek>',
    '    <KodFormularza kodSystemowy="JPK_ST (1)" wersjaSchemy="1-2">JPK_ST</KodFormularza>',
    '    <WariantFormularza>1</WariantFormularza>',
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

  // Obowiązkowy element dla JPK_ST(1) — wartość 1 = EWP (brak Kasowy_PIT w XSD!)
  lines.push('    <ZnacznikST>1</ZnacznikST>');
  lines.push('  </Podmiot1>');

  if (sortedAssets.length === 0) {
    lines.push('  <EWP />');
  } else {
    lines.push('  <EWP>');
    for (const asset of sortedAssets) {
      assertGrosze(asset.initialValueGrosze);
      lines.push('    <Wiersz>');
      lines.push(`      <F_1>${asset.lp}</F_1>`);
      if (asset.assetKind === 'ST') {
        lines.push(`      <F_2>${escapeXml(asset.acquisitionDate)}</F_2>`);
      } else {
        lines.push(`      <F_3>${escapeXml(asset.acquisitionDate)}</F_3>`);
      }
      lines.push(`      <F_4>${escapeXml(asset.acceptanceDate)}</F_4>`);
      if (asset.acceptanceDocumentNumber) {
        const f5 = normalizeXmlToken(asset.acceptanceDocumentNumber);
        if (f5) {
          lines.push(`      <F_5>${escapeXml(f5)}</F_5>`);
        }
      }
      lines.push(`      <F_6>${asset.acquisitionType}</F_6>`);
      lines.push(`      <F_7>${escapeXml(normalizeXmlToken(asset.name))}</F_7>`);
      if (asset.kstSymbol) {
        const f8 = normalizeXmlToken(asset.kstSymbol);
        if (f8) {
          lines.push(`      <F_8>${escapeXml(f8)}</F_8>`);
        }
      }
      lines.push(`      <F_9>${formatBpsXml(asset.depreciationRateBps)}</F_9>`);
      lines.push(`      <F_10>${formatGroszeXml(asset.initialValueGrosze)}</F_10>`);
      if (asset.updatedInitialValueGrosze !== undefined) {
        lines.push(
          `      <F_11>${formatGroszeXml(asset.updatedInitialValueGrosze)}</F_11>`,
        );
      }
      if (asset.disposal) {
        lines.push(`      <F_12>${escapeXml(asset.disposal.date)}</F_12>`);
        lines.push(`      <F_13>${asset.disposal.reason}</F_13>`);
        lines.push(
          `      <F_14>${escapeXml(normalizeXmlToken(asset.disposal.documentNumber))}</F_14>`,
        );
        const nonEmptyKsef = asset.disposal.ksefNumbers
          .map((n) => n.trim())
          .filter(Boolean);
        // Zakaz emitowania pustego <KSeF/> — tylko gdy jest >= 1 numer F_15
        if (nonEmptyKsef.length > 0) {
          lines.push('      <KSeF>');
          for (const ksef of nonEmptyKsef) {
            lines.push(`        <F_15>${escapeXml(ksef)}</F_15>`);
          }
          lines.push('      </KSeF>');
        }
      }
      lines.push(`      <F_16>${asset.reclassification}</F_16>`);
      lines.push('    </Wiersz>');
    }
    lines.push('  </EWP>');
  }

  lines.push('</JPK>');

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

  return {
    ok: true,
    xml: lines.join('\n'),
    rowCount: sortedAssets.length,
    activeCount: activeAssets.length,
    disposedCount,
    totalInitialValueGrosze,
    totalActiveInitialValueGrosze,
    totalEffectiveActiveValueGrosze,
  };
}
