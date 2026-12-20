import { getNonWorkingDayReason } from './deadlines';
import { assertGrosze } from './money';
import { isValidDateString } from './validators';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseIsoDateLocal(isoDate: string): Date {
  const [yStr, mStr, dStr] = isoDate.split('-');
  return new Date(Number(yStr), Number(mStr) - 1, Number(dStr));
}

function formatIsoDateLocal(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function addDaysLocal(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Zwraca ostatni polski dzień roboczy poprzedzający podaną datę przychodu (K_3).
 * Uwzględnia soboty, niedziele oraz wszystkie polskie święta ustawowo wolne od pracy
 * (w tym Wielkanoc, Boże Ciało i Wigilię 24.12).
 */
export function getPreviousPolishBusinessDay(isoDate: string): string {
  if (!isValidDateString(isoDate)) {
    throw new Error(`Nieprawidłowa data ISO do wyznaczenia kursu NBP: „${isoDate}”.`);
  }

  let current = addDaysLocal(parseIsoDateLocal(isoDate), -1);
  for (let guard = 0; guard < 14; guard++) {
    if (getNonWorkingDayReason(current) === null) {
      return formatIsoDateLocal(current);
    }
    current = addDaysLocal(current, -1);
  }
  return formatIsoDateLocal(current);
}

export interface ParsedNbpRate {
  scaled: bigint;
  scale: bigint;
  decimals: number;
  normalizedNumber: number;
  normalizedText: string;
}

/**
 * Parsuje kurs NBP (np. "4,2855" lub 4.2855) do postaci ułamka całkowitego BigInt
 * (do 6 miejsc po przecinku), eliminując błędy zmiennoprzecinkowe przy przeliczaniu walut.
 */
export function parseNbpRateScaled(input: string | number): ParsedNbpRate | null {
  const raw = typeof input === 'number' ? String(input) : input;
  const cleaned = raw.trim().replace(/[\s\u00A0]/g, '').replace(',', '.');
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(cleaned);
  if (!match) return null;

  const wholeStr = match[1] ?? '0';
  const fracStr = match[2] ?? '';
  const decimals = fracStr.length;
  const scale = 10n ** BigInt(decimals);
  const scaled = BigInt(wholeStr) * scale + (fracStr ? BigInt(fracStr) : 0n);

  if (scaled <= 0n) return null;

  const normalizedText = decimals > 0 ? `${wholeStr}.${fracStr}` : wholeStr;
  const normalizedNumber = Number(normalizedText);
  if (!Number.isFinite(normalizedNumber) || normalizedNumber <= 0) return null;

  return {
    scaled,
    scale,
    decimals,
    normalizedNumber,
    normalizedText,
  };
}

/**
 * Przelicza kwotę w walucie obcej (w centach / setnych jako integer) na PLN w groszach
 * wyłącznie w arytmetyce całkowitej BigInt z deterministycznym zaokrągleniem half-up.
 * Obsługuje również kwoty ujemne (korekty walutowe).
 */
export function convertForeignToPlnGrosze(
  foreignAmountCents: number,
  rateInput: string | number,
): number | null {
  assertGrosze(foreignAmountCents);
  const parsedRate = parseNbpRateScaled(rateInput);
  if (!parsedRate) return null;

  if (foreignAmountCents === 0) return 0;

  const isNegative = foreignAmountCents < 0;
  const absAmount = BigInt(Math.abs(foreignAmountCents));
  const numerator = absAmount * parsedRate.scaled;
  const halfScale = parsedRate.scale / 2n;
  const absResult = (numerator + halfScale) / parsedRate.scale;

  const signed = isNegative ? -absResult : absResult;
  if (
    signed > BigInt(Number.MAX_SAFE_INTEGER) ||
    signed < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return null;
  }

  const num = Number(signed);
  return num === 0 ? 0 : num;
}

export type NbpRateFetchResult =
  | {
      ok: true;
      code: string;
      rate: number;
      rateText: string;
      tableNumber: string;
      effectiveDate: string;
      targetBusinessDay: string;
    }
  | {
      ok: false;
      error: string;
      targetBusinessDay: string;
    };

interface NbpApiResponse {
  code?: string;
  rates?: Array<{
    no?: string;
    effectiveDate?: string;
    mid?: number;
  }>;
}

/**
 * Pobiera średni kurs waluty z Tabeli A NBP z ostatniego dnia roboczego
 * poprzedzającego datę uzyskania przychodu (K_3).
 *
 * W przypadku braku sieci lub braku opublikowanej tabeli (np. data przyszła),
 * zwraca przyjazny komunikat po polsku z możliwością ręcznego wpisania kursu.
 */
export async function fetchNbpMidRateBeforeDate(
  currencyCode: string,
  revenueDate: string,
  fetchImpl: typeof fetch = fetch,
): Promise<NbpRateFetchResult> {
  const code = currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) {
    return {
      ok: false,
      error: `Nieprawidłowy kod waluty „${currencyCode}”. Podaj 3-literowy kod ISO (np. EUR, USD).`,
      targetBusinessDay: '',
    };
  }

  if (!isValidDateString(revenueDate)) {
    return {
      ok: false,
      error: 'Najpierw podaj poprawną datę przychodu (K_3) w formacie RRRR-MM-DD.',
      targetBusinessDay: '',
    };
  }

  const targetBusinessDay = getPreviousPolishBusinessDay(revenueDate);
  const startDate = formatIsoDateLocal(
    addDaysLocal(parseIsoDateLocal(targetBusinessDay), -10),
  );
  const url = `https://api.nbp.pl/api/exchangerates/rates/a/${code}/${startDate}/${targetBusinessDay}/?format=json`;

  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      if (response.status === 404) {
        return {
          ok: false,
          error: `NBP nie opublikował jeszcze kursu ${code} przed dniem ${revenueDate} (szukano do ${targetBusinessDay}). Możesz wpisać kurs ręcznie.`,
          targetBusinessDay,
        };
      }
      return {
        ok: false,
        error: `Serwer NBP zwrócił błąd HTTP ${response.status}. Możesz wpisać kurs ręcznie (offline).`,
        targetBusinessDay,
      };
    }

    const data = (await response.json()) as NbpApiResponse;
    const validRates = (data.rates ?? [])
      .filter(
        (r): r is { no: string; effectiveDate: string; mid: number } =>
          typeof r.no === 'string' &&
          typeof r.effectiveDate === 'string' &&
          typeof r.mid === 'number' &&
          Number.isFinite(r.mid) &&
          r.mid > 0 &&
          r.effectiveDate < revenueDate,
      )
      .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

    const latest = validRates[validRates.length - 1];
    if (!latest) {
      return {
        ok: false,
        error: `Brak tabeli A NBP dla ${code} z datą wcześniejszą niż ${revenueDate}. Wpisz kurs ręcznie.`,
        targetBusinessDay,
      };
    }

    return {
      ok: true,
      code,
      rate: latest.mid,
      rateText: latest.mid.toFixed(4).replace('.', ','),
      tableNumber: latest.no,
      effectiveDate: latest.effectiveDate,
      targetBusinessDay,
    };
  } catch {
    return {
      ok: false,
      error:
        'Nie udało się połączyć z API NBP (brak internetu lub blokada sieci). Możesz wpisać średni kurs ręcznie.',
      targetBusinessDay,
    };
  }
}
