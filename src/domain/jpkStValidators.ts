import {
  ASSET_ACQUISITION_LABELS,
  ASSET_DISPOSAL_REASON_LABELS,
} from './dictionaries';
import type { FixedAssetEntry, ValidationIssue } from './types';
import {
  isValidDateString,
  isValidKsefNumber,
  MAX_NATURAL_JPK,
  normalizeXmlToken,
} from './validators';

/**
 * Waliduje pojedynczy składnik majątku z Wykazu ST i WNiP (JPK_ST(1) v1-2, węzeł EWP).
 * Pilnuje ścisłej rozłączności F_2/F_3, zakresów F_9 i F_10/F_11, niepodzielności
 * grupy wykreślenia F_12–F_14 oraz poprawności numerów KSeF (F_15).
 */
export function validateFixedAsset(
  asset: FixedAssetEntry,
  allAssets: readonly FixedAssetEntry[] = [],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const label = normalizeXmlToken(asset.name) || `Lp. ${asset.lp}`;

  // F_1: Lp. > 0 (limit 14 cyfr dla TNaturalnyJPK)
  if (!Number.isSafeInteger(asset.lp) || asset.lp <= 0 || asset.lp > MAX_NATURAL_JPK) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'lp',
      message: `Składnik „${label}”: liczba porządkowa (F_1) musi być liczbą naturalną z zakresu 1–${MAX_NATURAL_JPK}.`,
    });
  } else if (allAssets.length > 0) {
    const dup = allAssets.find((other) => other.id !== asset.id && other.lp === asset.lp);
    if (dup) {
      issues.push({
        severity: 'warning',
        entryId: asset.id,
        field: 'lp',
        message: `Powtórzony numer porządkowy F_1 = ${asset.lp} („${label}” oraz „${dup.name}”).`,
      });
    }
  }

  // Ścisły wybór F_2 (ST) ALBO F_3 (WNiP)
  if (asset.assetKind !== 'ST' && asset.assetKind !== 'WNIP') {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'assetKind',
      message: `Składnik „${label}”: musisz wskazać dokładnie jeden rodzaj — środek trwały (F_2) albo WNiP (F_3).`,
    });
  }

  const acqField = asset.assetKind === 'WNIP' ? 'F_3' : 'F_2';
  if (!isValidDateString(asset.acquisitionDate)) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'acquisitionDate',
      message: `Składnik „${label}”: nieprawidłowa data nabycia/wytworzenia (${acqField}). Wymagany format RRRR-MM-DD.`,
    });
  }

  // F_4: Data przyjęcia do używania
  if (!isValidDateString(asset.acceptanceDate)) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'acceptanceDate',
      message: `Składnik „${label}”: nieprawidłowa data przyjęcia do używania (F_4). Wymagany format RRRR-MM-DD.`,
    });
  } else if (
    isValidDateString(asset.acquisitionDate) &&
    asset.acquisitionDate > asset.acceptanceDate
  ) {
    issues.push({
      severity: 'warning',
      entryId: asset.id,
      field: 'acceptanceDate',
      message: `Składnik „${label}”: data przyjęcia do używania (F_4: ${asset.acceptanceDate}) jest wcześniejsza niż data nabycia (${acqField}: ${asset.acquisitionDate}).`,
    });
  }

  // F_5: Opcjonalny numer dokumentu przyjęcia
  if (
    asset.acceptanceDocumentNumber &&
    normalizeXmlToken(asset.acceptanceDocumentNumber).length > 256
  ) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'acceptanceDocumentNumber',
      message: `Składnik „${label}”: numer dokumentu przyjęcia (F_5) przekracza limit 256 znaków.`,
    });
  }

  // F_6: Sposób nabycia
  if (!(asset.acquisitionType in ASSET_ACQUISITION_LABELS)) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'acquisitionType',
      message: `Składnik „${label}”: nieprawidłowy kod sposobu nabycia (F_6).`,
    });
  }

  // F_7: Nazwa ST lub WNiP
  const nameTrimmed = normalizeXmlToken(asset.name);
  if (!nameTrimmed || nameTrimmed.length > 256) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'name',
      message: 'Nazwa środka trwałego lub WNiP (F_7) musi mieć od 1 do 256 znaków.',
    });
  }

  // F_8: Symbol KŚT (opcjonalny)
  if (asset.kstSymbol && normalizeXmlToken(asset.kstSymbol).length > 256) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'kstSymbol',
      message: `Składnik „${label}”: symbol KŚT (F_8) przekracza limit 256 znaków.`,
    });
  }

  // F_9: Stawka amortyzacyjna (0–10000 w setnych procenta)
  if (
    !Number.isSafeInteger(asset.depreciationRateBps) ||
    asset.depreciationRateBps < 0 ||
    asset.depreciationRateBps > 10_000
  ) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'depreciationRateBps',
      message: `Składnik „${label}”: stawka amortyzacyjna (F_9) musi mieścić się w zakresie 0,00% – 100,00%.`,
    });
  }

  // F_10: Wartość początkowa w groszach
  if (!Number.isSafeInteger(asset.initialValueGrosze) || asset.initialValueGrosze < 0) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'initialValueGrosze',
      message: `Składnik „${label}”: wartość początkowa (F_10) musi być nieujemną kwotą w groszach.`,
    });
  } else if (asset.initialValueGrosze === 0) {
    issues.push({
      severity: 'warning',
      entryId: asset.id,
      field: 'initialValueGrosze',
      message: `Składnik „${label}”: wartość początkowa (F_10) wynosi 0,00 zł — sprawdź, czy to zamierzone.`,
    });
  }

  // F_11: Zaktualizowana wartość początkowa (opcjonalna)
  if (
    asset.updatedInitialValueGrosze !== undefined &&
    (!Number.isSafeInteger(asset.updatedInitialValueGrosze) ||
      asset.updatedInitialValueGrosze < 0)
  ) {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'updatedInitialValueGrosze',
      message: `Składnik „${label}”: zaktualizowana wartość początkowa (F_11) musi być nieujemną kwotą w groszach.`,
    });
  }

  // Niepodzielna grupa wykreślenia (F_12 + F_13 + F_14 + opcjonalne KSeF/F_15)
  if (asset.disposal) {
    const date = asset.disposal.date ?? '';
    const reason = asset.disposal.reason;
    const documentNumber = asset.disposal.documentNumber ?? '';
    const ksefNumbers = Array.isArray(asset.disposal.ksefNumbers)
      ? asset.disposal.ksefNumbers
      : [];
    if (!isValidDateString(date)) {
      issues.push({
        severity: 'error',
        entryId: asset.id,
        field: 'disposal.date',
        message: `Składnik „${label}”: wykreślenie wymaga poprawnej daty likwidacji/zbycia (F_12).`,
      });
    } else if (isValidDateString(asset.acceptanceDate) && date < asset.acceptanceDate) {
      issues.push({
        severity: 'warning',
        entryId: asset.id,
        field: 'disposal.date',
        message: `Składnik „${label}”: data wykreślenia (F_12: ${date}) jest wcześniejsza niż data przyjęcia (F_4: ${asset.acceptanceDate}).`,
      });
    }

    if (!(reason in ASSET_DISPOSAL_REASON_LABELS)) {
      issues.push({
        severity: 'error',
        entryId: asset.id,
        field: 'disposal.reason',
        message: `Składnik „${label}”: wybierz poprawną przyczynę wykreślenia (F_13).`,
      });
    }

    const docTrim = normalizeXmlToken(documentNumber);
    if (!docTrim || docTrim.length > 256) {
      issues.push({
        severity: 'error',
        entryId: asset.id,
        field: 'disposal.documentNumber',
        message: `Składnik „${label}”: wykreślenie wymaga podania numeru dokumentu wykreślenia (F_14, 1–256 znaków).`,
      });
    }

    for (const rawKsef of ksefNumbers) {
      const ksef = typeof rawKsef === 'string' ? rawKsef.trim() : '';
      if (!ksef) continue;
      if (!isValidKsefNumber(ksef)) {
        issues.push({
          severity: 'error',
          entryId: asset.id,
          field: 'disposal.ksefNumbers',
          message: `Składnik „${label}”: nieprawidłowy numer KSeF (F_15): „${ksef}”.`,
        });
      }
    }
  }

  // F_16: Reklasyfikacja (1 = TAK, 2 = NIE)
  if (asset.reclassification !== '1' && asset.reclassification !== '2') {
    issues.push({
      severity: 'error',
      entryId: asset.id,
      field: 'reclassification',
      message: `Składnik „${label}”: pole reklasyfikacji (F_16) musi mieć wartość 1 (TAK) lub 2 (NIE).`,
    });
  }

  return issues;
}
