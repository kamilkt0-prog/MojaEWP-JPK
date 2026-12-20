import {
  RYCZALT_RATE_MAP,
  VALID_COUNTRY_CODES,
  VALID_TAX_OFFICE_CODES,
} from './dictionaries';
import type { AppSettings, RevenueEntry, ValidationIssue } from './types';

/** Dokładny wzorzec TNumerKSeF ze schematu Struktura_Schemat_JPK_EWP(4)_v1-0.xsd */
export const KSEF_REGEX =
  /^([1-9]((\d[1-9])|([1-9]\d))\d{7}|M\d{9}|[A-Z]{3}\d{7})-(20[2-9][0-9]|2[1-9][0-9]{2}|[3-9][0-9]{3})(0[1-9]|1[0-2])(0[1-9]|[1-2][0-9]|3[0-1])-([0-9A-F]{6})-?([0-9A-F]{6})-([0-9A-F]{2})$/;

/** Wzorzec TAdresEmail z XSD */
export const EMAIL_REGEX = /^.+@.+$/;

/** Wzorzec etd:TData (YYYY-MM-DD) */
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Wzorzec etd:TNrNIP (10 cyfr bez kresek) */
export const NIP_FORMAT_REGEX = /^[1-9]((\d[1-9])|([1-9]\d))\d{7}$/;

/** Maksymalna wartość dla typu etd:TNaturalny / tns:TNaturalnyJPK (14 cyfr). */
export const MAX_NATURAL_JPK = 99_999_999_999_999;

/** Dozwolone wartości pola CelZlozenia wg schematów JPK_EWP(4) i JPK_ST(1). */
export const VALID_CEL_ZLOZENIA = new Set(['0', '1', '2']);

export function isValidCelZlozenia(value: string): boolean {
  return VALID_CEL_ZLOZENIA.has(value);
}

export function isValidTaxOfficeCode(code: string): boolean {
  return VALID_TAX_OFFICE_CODES.has(code.trim());
}

/**
 * Normalizuje tekst zgodnie z regułami typu xsd:token:
 * usuwa białe znaki z początku/końca oraz zamienia ciągi spacji, tabulatorów i nowych linii na pojedynczą spację.
 */
export function normalizeXmlToken(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeTaxId(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

export function isValidDateString(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false;
  if (dateStr < '1900-01-01' || dateStr > '2050-12-31') return false;

  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;

  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Sprawdza polski NIP: dokładnie 10 cyfr (bez kresek po normalizacji)
 * oraz poprawna suma kontrolna wg wag MF.
 */
export function isValidPolishNip(raw: string): boolean {
  const digits = normalizeTaxId(raw);
  if (!/^\d{10}$/.test(digits)) return false;
  if (!NIP_FORMAT_REGEX.test(digits)) return false;

  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const ch = digits[i];
    const w = weights[i];
    if (ch === undefined || w === undefined) return false;
    sum += Number(ch) * w;
  }
  const mod = sum % 11;
  if (mod === 10) return false;
  return mod === Number(digits[9]);
}

/**
 * Wykrywa, czy ciąg znaków wygląda jak 11-cyfrowy numer PESEL.
 * Zgodnie z wytycznymi MF z lutego 2026 r. w polu K_7 nie wolno wpisywać PESEL-u.
 */
export function looksLikePesel(raw: string): boolean {
  const cleaned = raw.replace(/[\s-]/g, '');
  return /^\d{11}$/.test(cleaned);
}

export function isValidKsefNumber(raw: string): boolean {
  return KSEF_REGEX.test(raw.trim());
}

/**
 * Czy typ dokumentu bezwzględnie wymaga pustych pól K_5, K_6 i K_7?
 * Dotyczy raportów z kasy fiskalnej oraz dowodów wewnętrznych (przypis 1 do wzoru).
 */
export function mustOmitContractorAndKsef(docType: RevenueEntry['documentType']): boolean {
  return docType === 'FISCAL_REPORT' || docType === 'INTERNAL_DOC';
}

export function validateEntry(
  entry: RevenueEntry,
  allEntries: readonly RevenueEntry[] = [],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (entry.status === 'CANCELLED') {
    return issues;
  }

  if (!Number.isSafeInteger(entry.lp) || entry.lp <= 0 || entry.lp > MAX_NATURAL_JPK) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'lp',
      message: `Wpis „${entry.documentNumber || 'bez numeru'}” ma nieprawidłową liczbę porządkową (K_1 musi być liczbą całkowitą z zakresu 1–${MAX_NATURAL_JPK}).`,
    });
  }

  if (!isValidDateString(entry.entryDate)) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'entryDate',
      message: `Wpis „${entry.documentNumber}”: nieprawidłowa data wpisu (K_2). Wymagany format RRRR-MM-DD.`,
    });
  }

  if (!isValidDateString(entry.revenueDate)) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'revenueDate',
      message: `Wpis „${entry.documentNumber}”: nieprawidłowa data uzyskania przychodu (K_3). Wymagany format RRRR-MM-DD.`,
    });
  }

  const docNo = normalizeXmlToken(entry.documentNumber);
  if (!docNo || docNo.length > 256) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'documentNumber',
      message: 'Numer dowodu (K_4) musi mieć od 1 do 256 znaków.',
    });
  }

  // Wykrywanie duplikatów numeru dowodu wśród aktywnych wpisów
  if (docNo && allEntries.length > 0) {
    const duplicate = allEntries.find(
      (other) =>
        other.id !== entry.id &&
        other.status === 'ACTIVE' &&
        normalizeXmlToken(other.documentNumber).toLowerCase() === docNo.toLowerCase(),
    );
    if (duplicate) {
      issues.push({
        severity: 'warning',
        entryId: entry.id,
        field: 'documentNumber',
        message: `Wykryto duplikat numeru dowodu „${docNo}” (Lp. ${duplicate.lp}). Sprawdź, czy faktura nie została ujęta dwa razy.`,
      });
    }
  }

  const ksef = entry.ksefNumber?.trim() ?? '';
  const country = entry.contractorCountryCode?.trim().toUpperCase() ?? '';
  const taxId = entry.contractorTaxId?.trim() ?? '';

  if (mustOmitContractorAndKsef(entry.documentType)) {
    if (ksef || country || taxId) {
      issues.push({
        severity: 'error',
        entryId: entry.id,
        field: 'contractorTaxId',
        message: `Dla raportów z kasy fiskalnej i dowodów wewnętrznych (${docNo}) pola K_5 (KSeF), K_6 (kraj) i K_7 (NIP) muszą pozostać puste.`,
      });
    }
  } else {
    if (entry.documentType === 'INVOICE_KSEF' && !ksef) {
      issues.push({
        severity: 'warning',
        entryId: entry.id,
        field: 'ksefNumber',
        message: `Faktura KSeF „${docNo}” nie ma wpisanego numeru KSeF (pole K_5). Uzupełnij go przed wysyłką JPK_EWP.`,
      });
    }

    if (ksef && !isValidKsefNumber(ksef)) {
      issues.push({
        severity: 'error',
        entryId: entry.id,
        field: 'ksefNumber',
        message: `Nieprawidłowy format numeru KSeF (K_5) w dokumencie „${docNo}”. Sprawdź zgodność ze wzorem MF.`,
      });
    }

    if (taxId) {
      if (looksLikePesel(taxId)) {
        issues.push({
          severity: 'error',
          entryId: entry.id,
          field: 'contractorTaxId',
          message: `W polu NIP kontrahenta (K_7) w dokumencie „${docNo}” wpisano 11 cyfr — to wygląda na PESEL. W JPK_EWP podajemy tylko NIP firmy (dla konsumenta zostaw pole puste).`,
        });
      } else {
        const normalized = normalizeTaxId(taxId);
        if (normalized.length > 50) {
          issues.push({
            severity: 'error',
            entryId: entry.id,
            field: 'contractorTaxId',
            message: `NIP kontrahenta (K_7) w dokumencie „${docNo}” przekracza limit 50 znaków.`,
          });
        } else if ((!country || country === 'PL') && !isValidPolishNip(normalized)) {
          issues.push({
            severity: 'warning',
            entryId: entry.id,
            field: 'contractorTaxId',
            message: `Polski NIP kontrahenta „${taxId}” w dokumencie „${docNo}” nie przechodzi sprawdzania sumy kontrolnej.`,
          });
        }
      }
    }

    if (country && !VALID_COUNTRY_CODES.has(country)) {
      issues.push({
        severity: 'error',
        entryId: entry.id,
        field: 'contractorCountryCode',
        message: `Nieznany kod kraju „${country}” (K_6) w dokumencie „${docNo}”. Wybierz dwuliterowy kod ze słownika MF.`,
      });
    }
  }

  if (entry.notes && normalizeXmlToken(entry.notes).length > 256) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'notes',
      message: `Pole Uwagi (K_10) w dokumencie „${docNo}” przekracza limit 256 znaków.`,
    });
  }

  if (entry.lines.length === 0) {
    issues.push({
      severity: 'error',
      entryId: entry.id,
      field: 'lines',
      message: `Dokument „${docNo}” nie ma żadnej pozycji kwotowej.`,
    });
  } else {
    let nonZeroCount = 0;
    for (const line of entry.lines) {
      if (!(line.rate in RYCZALT_RATE_MAP)) {
        issues.push({
          severity: 'error',
          entryId: entry.id,
          field: 'lines',
          message: `Nieprawidłowa stawka ryczałtu „${String(line.rate)}” w dokumencie „${docNo}”.`,
        });
      }
      if (!Number.isSafeInteger(line.amountGrosze)) {
        issues.push({
          severity: 'error',
          entryId: entry.id,
          field: 'lines',
          message: `Kwota pozycji w dokumencie „${docNo}” musi być liczbą całkowitą w groszach.`,
        });
      } else if (line.amountGrosze !== 0) {
        nonZeroCount += 1;
      }
    }
    if (nonZeroCount === 0) {
      issues.push({
        severity: 'warning',
        entryId: entry.id,
        field: 'lines',
        message: `Dokument „${docNo}” ma wyłącznie kwotę 0,00 zł — zostanie pominięty przy eksporcie XML JPK_EWP(4).`,
      });
    }
  }

  return issues;
}

export function validateSettingsForJpk(settings: AppSettings): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!isValidPolishNip(settings.nip)) {
    issues.push({
      severity: 'error',
      field: 'nip',
      message: 'NIP podatnika w Ustawieniach musi być poprawnym 10-cyfrowym numerem NIP (bez kresek).',
    });
  }

  if (!isValidTaxOfficeCode(settings.taxOfficeCode)) {
    issues.push({
      severity: 'error',
      field: 'taxOfficeCode',
      message: 'Wybierz poprawny 4-cyfrowy kod urzędu skarbowego właściwego dla PIT.',
    });
  }

  if (settings.entityType === 'OSOBA_FIZYCZNA') {
    const first = normalizeXmlToken(settings.firstName);
    const last = normalizeXmlToken(settings.lastName);
    if (!first || first.length > 30) {
      issues.push({
        severity: 'error',
        field: 'firstName',
        message: 'Pierwsze imię podatnika jest wymagane (1–30 znaków).',
      });
    }
    if (!last || last.length > 81) {
      issues.push({
        severity: 'error',
        field: 'lastName',
        message: 'Nazwisko podatnika jest wymagane (1–81 znaków).',
      });
    }
    if (!isValidDateString(settings.birthDate)) {
      issues.push({
        severity: 'error',
        field: 'birthDate',
        message: 'Data urodzenia podatnika jest wymagana (format RRRR-MM-DD).',
      });
    }
  } else {
    const full = normalizeXmlToken(settings.fullName);
    if (!full || full.length > 240) {
      issues.push({
        severity: 'error',
        field: 'fullName',
        message: 'Pełna nazwa podmiotu (spółki) jest wymagana (1–240 znaków).',
      });
    }
  }

  const email = normalizeXmlToken(settings.email);
  if (email && (email.length < 3 || email.length > 255 || !EMAIL_REGEX.test(email))) {
    issues.push({
      severity: 'error',
      field: 'email',
      message: 'Adres e-mail musi mieć od 3 do 255 znaków i zawierać znak „@”.',
    });
  }

  const phone = normalizeXmlToken(settings.phone);
  if (phone && phone.length > 16) {
    issues.push({
      severity: 'error',
      field: 'phone',
      message: 'Numer telefonu kontaktowego może mieć maksymalnie 16 znaków.',
    });
  }

  return issues;
}
