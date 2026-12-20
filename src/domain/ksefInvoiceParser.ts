import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parsePlnToGrosze, sumGrosze } from './money';
import { isValidDateString, KSEF_REGEX, normalizeTaxId, normalizeXmlToken } from './validators';

export interface ParsedKsefInvoice {
  documentNumber: string;
  revenueDate: string;
  issueDate?: string;
  documentType: 'INVOICE_KSEF' | 'CORRECTION';
  ksefNumber?: string;
  contractorCountryCode?: string;
  contractorTaxId?: string;
  contractorName?: string;
  currencyCode: string;
  netAmountGrosze: number;
  descriptionHint?: string;
  isAdvanceInvoice: boolean;
  warnings: string[];
}

export type KsefInvoiceParseResult =
  | { ok: true; data: ParsedKsefInvoice }
  | { ok: false; error: string };

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  isArray: (tagName) => tagName === 'FaWiersz',
});

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const cleaned = normalizeXmlToken(value);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function findKsefInText(text: string): string | undefined {
  const globalPattern = new RegExp(KSEF_REGEX.source.replace(/^\^|\$$/g, ''), 'i');
  const match = globalPattern.exec(text);
  return match?.[0] ? match[0].toUpperCase() : undefined;
}

const NET_SUMMARY_FIELDS = [
  'P_13_1',
  'P_13_2',
  'P_13_3',
  'P_13_4',
  'P_13_5',
  'P_13_6_1',
  'P_13_6_2',
  'P_13_6_3',
  'P_13_7',
  'P_13_8',
  'P_13_9',
  'P_13_10',
  'P_13_11',
] as const;

/**
 * Deterministyczny parser faktur ustrukturyzowanych XML z KSeF (schematy FA(2) oraz FA(3)).
 * Wszystkie kwoty netto są parsowane i sumowane wyłącznie jako liczby całkowite w groszach (zero floatów).
 */
export function parseKsefInvoiceXml(
  xmlText: string,
  fileName?: string,
): KsefInvoiceParseResult {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Wybrany plik XML jest pusty.' };
  }

  const syntax = XMLValidator.validate(trimmed, { allowBooleanAttributes: false });
  if (syntax !== true) {
    return {
      ok: false,
      error: `Plik nie jest poprawnym dokumentem XML: ${syntax.err.msg}.`,
    };
  }

  let doc: Record<string, unknown>;
  try {
    const parsed = parser.parse(trimmed) as unknown;
    const obj = asRecord(parsed);
    if (!obj) {
      return { ok: false, error: 'Nie udało się odczytać struktury faktury XML.' };
    }
    doc = obj;
  } catch {
    return { ok: false, error: 'Błąd podczas przetwarzania pliku XML faktury.' };
  }

  const faktura = asRecord(doc['Faktura']);
  if (!faktura) {
    return {
      ok: false,
      error:
        'Ten plik XML nie wygląda na fakturę KSeF (brak głównego elementu <Faktura>).',
    };
  }

  const fa = asRecord(faktura['Fa']);
  if (!fa) {
    return {
      ok: false,
      error: 'Brak sekcji <Fa> w pliku faktury KSeF.',
    };
  }

  const documentNumber = asString(fa['P_2']);
  if (!documentNumber) {
    return {
      ok: false,
      error: 'Nie znaleziono numeru faktury (<P_2>) w pliku XML.',
    };
  }

  const warnings: string[] = [];

  const issueDateRaw = asString(fa['P_1']);
  const issueDate = issueDateRaw && isValidDateString(issueDateRaw) ? issueDateRaw : undefined;
  const p6Raw = asString(fa['P_6']);
  const okresFa = asRecord(fa['OkresFa']);
  const p6DoRaw = asString(okresFa?.['P_6_Do']);

  const revenueDate =
    (p6Raw && isValidDateString(p6Raw) ? p6Raw : undefined) ??
    (p6DoRaw && isValidDateString(p6DoRaw) ? p6DoRaw : undefined) ??
    issueDate;

  if (!revenueDate) {
    return {
      ok: false,
      error: 'Nie znaleziono poprawnej daty sprzedaży (<P_6>) ani daty wystawienia (<P_1>).',
    };
  }

  const rodzaj = (asString(fa['RodzajFaktury']) ?? 'VAT').toUpperCase();
  const isCorrection = rodzaj.startsWith('KOR');
  const isAdvanceInvoice = rodzaj === 'ZAL';
  if (isAdvanceInvoice) {
    warnings.push(
      'To jest faktura zaliczkowa (ZAL). Na ryczałcie zaliczka nie tworzy przychodu — przychód wykazujesz z faktury końcowej.',
    );
  }

  // Numer KSeF z treści XML (różne warianty narzędzi/UPO) albo z nazwy pliku
  const ksefFromXml =
    asString(faktura['NrKSeF']) ??
    asString(faktura['NumerKSeF']) ??
    asString(asRecord(faktura['Naglowek'])?.['NrKSeF']) ??
    asString(fa['NrKSeF']);
  const ksefCandidate =
    (ksefFromXml ? findKsefInText(ksefFromXml) : undefined) ??
    (fileName ? findKsefInText(fileName) : undefined);

  if (!ksefCandidate) {
    warnings.push(
      'Plik XML nie zawiera numeru KSeF (ani w treści, ani w nazwie pliku). Uzupełnij pole K_5 ręcznie przed eksportem JPK_EWP.',
    );
  }

  // Nabywca (Podmiot2)
  const podmiot2 = asRecord(faktura['Podmiot2']);
  const daneId = asRecord(podmiot2?.['DaneIdentyfikacyjne']);
  const adres2 = asRecord(podmiot2?.['Adres']);

  const rawNip = asString(daneId?.['NIP']);
  const rawVatUe = asString(daneId?.['NrVatUE']);
  const kodUe = asString(daneId?.['KodUE'])?.toUpperCase();
  const kodKraju = asString(adres2?.['KodKraju'])?.toUpperCase();

  let contractorTaxId: string | undefined;
  let contractorCountryCode: string | undefined;

  if (rawNip) {
    contractorTaxId = normalizeTaxId(rawNip);
    contractorCountryCode = kodKraju || 'PL';
  } else if (rawVatUe) {
    contractorTaxId = normalizeTaxId(rawVatUe);
    contractorCountryCode = kodUe || kodKraju;
  } else if (kodKraju) {
    contractorCountryCode = kodKraju;
  }

  const nazwa = asString(daneId?.['Nazwa']);
  const imie = asString(daneId?.['ImiePierwsze']);
  const nazwisko = asString(daneId?.['Nazwisko']);
  const contractorName = nazwa ?? ([imie, nazwisko].filter(Boolean).join(' ') || undefined);

  const currencyCode = (asString(fa['KodWaluty']) ?? 'PLN').toUpperCase();
  if (currencyCode !== 'PLN') {
    warnings.push(
      `Faktura jest w walucie obcej (${currencyCode}). Kliknij „Pobierz kurs NBP”, aby przeliczyć kwotę na PLN według kursu z dnia roboczego przed datą przychodu.`,
    );
  }

  // Sumowanie kwot netto wyłącznie w groszach (zero floatów!)
  const netPartsGrosze: number[] = [];
  for (const field of NET_SUMMARY_FIELDS) {
    const valStr = asString(fa[field]);
    if (!valStr) continue;
    const g = parsePlnToGrosze(valStr);
    if (g !== null) {
      netPartsGrosze.push(g);
    }
  }

  const faRowsRaw = fa['FaWiersz'];
  const faRows = Array.isArray(faRowsRaw) ? faRowsRaw : [];
  let descriptionHint: string | undefined;
  for (const rowUnknown of faRows) {
    const row = asRecord(rowUnknown);
    if (!descriptionHint) {
      const p7 = asString(row?.['P_7']);
      if (p7) {
        descriptionHint = p7.length > 120 ? `${p7.slice(0, 117)}…` : p7;
      }
    }
  }

  let netAmountGrosze: number;
  if (netPartsGrosze.length > 0) {
    netAmountGrosze = sumGrosze(netPartsGrosze);
  } else {
    const lineTotals: number[] = [];
    for (const rowUnknown of faRows) {
      const row = asRecord(rowUnknown);
      const p11 = asString(row?.['P_11']);
      if (!p11) continue;
      const g = parsePlnToGrosze(p11);
      if (g !== null) lineTotals.push(g);
    }

    if (lineTotals.length > 0) {
      netAmountGrosze = sumGrosze(lineTotals);
    } else {
      const p15Str = asString(fa['P_15']);
      const p15Grosze = p15Str ? parsePlnToGrosze(p15Str) : null;
      if (p15Grosze === null) {
        return {
          ok: false,
          error: 'Nie udało się odczytać kwoty faktury (brak pól P_13_*, P_11 oraz P_15).',
        };
      }
      netAmountGrosze = p15Grosze;
      warnings.push(
        'W pliku brak pól sumy netto (P_13_*) — wczytano kwotę należności ogółem (P_15). Sprawdź, czy dla VAT-owca nie należy wpisać kwoty netto.',
      );
    }
  }

  return {
    ok: true,
    data: {
      documentNumber,
      revenueDate,
      issueDate,
      documentType: isCorrection ? 'CORRECTION' : 'INVOICE_KSEF',
      ksefNumber: ksefCandidate,
      contractorCountryCode,
      contractorTaxId,
      contractorName,
      currencyCode,
      netAmountGrosze,
      descriptionHint,
      isAdvanceInvoice,
      warnings,
    },
  };
}
