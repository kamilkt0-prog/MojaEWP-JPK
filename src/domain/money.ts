import {
  getRyczaltSettlementPeriod,
  type RyczaltSettlementPeriod,
} from './deadlines';
import { RYCZALT_RATE_MAP, RYCZALT_RATES } from './dictionaries';
import type {
  RevenueEntry,
  RyczaltRate,
  SettlementFrequency,
  ZusDeductionSettings,
} from './types';

export {
  adjustDeadlineArt12,
  getNext20thDeadlineInfo,
  getRyczaltSettlementPeriod,
} from './deadlines';
export type { RyczaltSettlementPeriod } from './deadlines';

/** Progi rocznego przychodu dla składki zdrowotnej na ryczałcie (w groszach). */
export const HEALTH_THRESHOLD_1_GROSZE = 6_000_000; // 60 000,00 zł
export const HEALTH_THRESHOLD_2_GROSZE = 30_000_000; // 300 000,00 zł

const MAX_TKWOTOWY_DIGITS = 18;

/**
 * Sprawdza, czy wartość jest bezpieczną liczbą całkowitą w groszach.
 * Blokuje próby przekazania liczb zmiennoprzecinkowych (float).
 */
export function assertGrosze(value: number): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(
      `Kwota w groszach musi być bezpieczną liczbą całkowitą (otrzymano: ${String(value)}).`,
    );
  }
  return value;
}

/**
 * Sumuje listę kwot w groszach wyłącznie w arytmetyce całkowitej.
 */
export function sumGrosze(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    total += assertGrosze(val);
    assertGrosze(total);
  }
  return total;
}

/**
 * Zwraca łączną kwotę linii dokumentu w groszach.
 */
export function getEntryTotalGrosze(entry: RevenueEntry): number {
  return sumGrosze(entry.lines.map((line) => line.amountGrosze));
}

/**
 * Parsuje tekstową kwotę w PLN na liczbę całkowitą w groszach
 * BEZ użycia parseFloat (zero błędów zmiennoprzecinkowych).
 *
 * Akceptuje m.in.: "1234,56", "1 234.56", "-450,00", "500", "0,5".
 * Odrzuca więcej niż 2 miejsca po przecinku oraz nieprawidłowe znaki.
 */
export function parsePlnToGrosze(input: string): number | null {
  const cleaned = input.trim().replace(/[\s\u00A0]/g, '').replace(/zł$/i, '');
  if (!cleaned) return null;

  const normalized = cleaned.replace(',', '.');
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;

  const isNegative = Boolean(match[1]);
  const wholePartStr = match[2] ?? '0';
  const fracPartRaw = match[3] ?? '';
  const fracPartStr = fracPartRaw.padEnd(2, '0');

  // Obliczamy za pomocą BigInt dla bezpieczeństwa przy długich ciągach cyfr
  const totalBig = BigInt(wholePartStr) * 100n + BigInt(fracPartStr);
  const signedBig = isNegative ? -totalBig : totalBig;

  if (
    signedBig > BigInt(Number.MAX_SAFE_INTEGER) ||
    signedBig < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return null;
  }

  const result = Number(signedBig);
  return result === 0 ? 0 : result;
}

/**
 * Formatuje kwotę w groszach do formatu tns:TKwotowy z XSD JPK_EWP(4):
 * ciąg cyfr, kropka jako separator, dokładnie 2 miejsca po przecinku,
 * brak separatorów tysięcy, max 18 cyfr łącznie (bez znaku minus).
 */
export function formatGroszeXml(grosze: number): string {
  assertGrosze(grosze);
  const isNegative = grosze < 0;
  const abs = Math.abs(grosze);
  const zloty = Math.floor(abs / 100);
  const gr = abs % 100;
  const formattedDigits = `${zloty}${String(gr).padStart(2, '0')}`;

  if (formattedDigits.length > MAX_TKWOTOWY_DIGITS) {
    throw new Error(
      `Kwota przekracza limit 18 cyfr dla typu TKwotowy w JPK_EWP(4): ${grosze} gr.`,
    );
  }

  const sign = isNegative && abs > 0 ? '-' : '';
  return `${sign}${zloty}.${String(gr).padStart(2, '0')}`;
}

/**
 * Formatuje kwotę w groszach po polsku (np. "1 234,56 zł").
 * Nie używa dzielenia zmiennoprzecinkowego do budowania cyfr.
 */
export function formatGroszePln(grosze: number, withCurrency = true): string {
  assertGrosze(grosze);
  const isNegative = grosze < 0;
  const abs = Math.abs(grosze);
  const zlotyStr = String(Math.floor(abs / 100));
  const grStr = String(abs % 100).padStart(2, '0');

  // Separatory tysięcy jako twarda spacja (\u00A0)
  const grouped = zlotyStr.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  const sign = isNegative && abs > 0 ? '-' : '';
  const suffix = withCurrency ? '\u00A0zł' : '';
  return `${sign}${grouped},${grStr}${suffix}`;
}

/**
 * Sprawdza, czy stawka amortyzacyjna (F_9) jest bezpieczną liczbą całkowitą
 * w setnych procenta (punkty bazowe 0–10000, np. 2000 = 20.00%, 3333 = 33.33%).
 */
export function assertBasisPoints(bps: number): number {
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10_000) {
    throw new Error(
      `Stawka amortyzacyjna w setnych procenta musi być liczbą całkowitą z zakresu 0–10000 (otrzymano: ${String(bps)}).`,
    );
  }
  return bps;
}

/**
 * Parsuje stawkę procentową (np. "20", "33,33", "0.5", "100%") na liczbę całkowitą
 * w setnych procenta (0–10000) BEZ użycia parseFloat.
 */
export function parsePercentToBps(input: string): number | null {
  const cleaned = input.trim().replace(/[\s\u00A0]/g, '').replace(/%$/, '');
  if (!cleaned) return null;

  const normalized = cleaned.replace(',', '.');
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;

  const whole = Number(match[1] ?? '0');
  const fracRaw = match[2] ?? '';
  const frac = Number(fracRaw.padEnd(2, '0'));
  const bps = whole * 100 + frac;

  if (bps < 0 || bps > 10_000) return null;
  return bps;
}

/**
 * Formatuje stawkę amortyzacyjną do formatu etd:TProcentowy ("0.00"–"100.00").
 */
export function formatBpsXml(bps: number): string {
  assertBasisPoints(bps);
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Formatuje stawkę amortyzacyjną po polsku (np. "20,00%").
 */
export function formatBpsPl(bps: number, withPercent = true): string {
  assertBasisPoints(bps);
  const whole = Math.floor(bps / 100);
  const frac = bps % 100;
  return `${whole},${String(frac).padStart(2, '0')}${withPercent ? '%' : ''}`;
}

/**
 * Wylicza ryczałt w groszach wyłącznie w arytmetyce całkowitej (half-up).
 * Np. dla stawki 5,5% (55 promili): round(amountGrosze * 55 / 1000).
 */
export function calculateRyczaltTaxGrosze(
  amountGrosze: number,
  rate: RyczaltRate,
): number {
  assertGrosze(amountGrosze);
  const permille = BigInt(RYCZALT_RATE_MAP[rate].permille);
  const amount = BigInt(amountGrosze);
  const numerator = amount * permille;
  const denominator = 1000n;

  if (numerator === 0n) return 0;

  const isNegative = numerator < 0n;
  const absNum = isNegative ? -numerator : numerator;
  // Deterministyczne zaokrąglenie half-up: (|num| + 500) / 1000
  const absRounded = (absNum + 500n) / denominator;
  const result = Number(isNegative ? -absRounded : absRounded);
  return result === 0 ? 0 : result;
}

/**
 * Wylicza ustawowe odliczenie 50% zapłaconej składki zdrowotnej (art. 11 ust. 1a ustawy o ryczałcie).
 * Zaokrągla w dół do pełnego grosza, aby nie zawyżać odliczenia przy nieparzystym groszu.
 */
export function calculateHealthDeduction50Grosze(healthGrosze: number): number {
  assertGrosze(healthGrosze);
  if (healthGrosze <= 0) return 0;
  return Math.floor(healthGrosze / 2);
}

export interface EstimatedRyczaltResult {
  activeMonthsCount: number;
  zusApplied: boolean;
  monthlySocialGrosze: number;
  monthlyHealth50Grosze: number;
  monthlyDeductionGrosze: number;
  appliedDeductionGrosze: number;
  taxBeforeZusRawGrosze: number;
  taxBeforeZusRoundedGrosze: number;
  taxAfterZusRoundedGrosze: number;
  taxSavingsGrosze: number;
}

/**
 * Zwraca wyłącznie aktywne wpisy przychodu mieszczące się w podanym zakresie dat K_3.
 */
export function filterActiveEntriesForPeriod(
  entries: readonly RevenueEntry[],
  dateFrom: string,
  dateTo: string,
): RevenueEntry[] {
  return entries.filter((e) => {
    if (e.status !== 'ACTIVE') return false;
    const d = e.revenueDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    return d >= dateFrom && d <= dateTo;
  });
}

export interface DashboardAnnualRevenueSummary {
  year: number;
  activeEntriesInYear: RevenueEntry[];
  annualRevenueGrosze: number;
  otherYearsActiveCount: number;
}

/**
 * Wylicza roczny przychód dla kafelka „Przychód <ROK>” oraz progów składki zdrowotnej
 * na podstawie roku z aktualnie ustawionego zegara aplikacji (ręcznego lub z urządzenia).
 */
export function calculateDashboardAnnualRevenueSummary(
  entries: readonly RevenueEntry[],
  today: Date = new Date(),
): DashboardAnnualRevenueSummary {
  const year = today.getFullYear();
  const activeEntriesInYear = filterActiveEntriesForPeriod(
    entries,
    `${year}-01-01`,
    `${year}-12-31`,
  );
  const annualRevenueGrosze = sumGrosze(activeEntriesInYear.map(getEntryTotalGrosze));
  const totalActiveCount = entries.filter((e) => e.status === 'ACTIVE').length;
  const otherYearsActiveCount = Math.max(
    0,
    totalActiveCount - activeEntriesInYear.length,
  );

  return {
    year,
    activeEntriesInYear,
    annualRevenueGrosze,
    otherYearsActiveCount,
  };
}

export interface DashboardRyczaltSummary {
  period: RyczaltSettlementPeriod;
  periodActiveEntries: RevenueEntry[];
  hasPeriodData: boolean;
  periodRevenueGrosze: number;
  estimate: EstimatedRyczaltResult;
}

/**
 * Wylicza komplet danych dla kafelka „Szacowany ryczałt” na Pulpicie:
 * wyznacza okres rozliczeniowy (przed 20. dniem z uwzględnieniem art. 12 § 5 OP),
 * filtruje wyłącznie aktywne wpisy wg daty przychodu K_3 i oblicza ryczałt po stawkach.
 */
export function calculateDashboardRyczaltSummary(
  entries: readonly RevenueEntry[],
  today: Date = new Date(),
  frequency: SettlementFrequency = 'MONTHLY',
  zus?: ZusDeductionSettings,
): DashboardRyczaltSummary {
  const period = getRyczaltSettlementPeriod(today, frequency);
  const periodActiveEntries = filterActiveEntriesForPeriod(
    entries,
    period.dateFrom,
    period.dateTo,
  );
  const hasPeriodData = periodActiveEntries.length > 0;
  const periodRevenueGrosze = sumGrosze(periodActiveEntries.map(getEntryTotalGrosze));
  const estimate = calculateEstimatedRyczalt(
    periodActiveEntries,
    zus,
    period.monthsCount,
  );

  return {
    period,
    periodActiveEntries,
    hasPeriodData,
    periodRevenueGrosze,
    estimate,
  };
}

/**
 * Szacuje należny ryczałt w groszach (wyłącznie arytmetyka całkowita i BigInt).
 * Gdy skonfigurowano ZUS, odlicza 100% składek społecznych + 50% składki zdrowotnej
 * proporcjonalnie do przychodów w poszczególnych stawkach (art. 11 ust. 3 ustawy o ryczałcie).
 */
export function calculateEstimatedRyczalt(
  entries: readonly RevenueEntry[],
  zus?: ZusDeductionSettings,
  overrideMonthsCount?: number,
): EstimatedRyczaltResult {
  const activeEntries = entries.filter((e) => e.status === 'ACTIVE');

  // Unikalne miesiące (YYYY-MM) występujące w aktywnych wpisach
  const activeMonths = new Set<string>();
  const revenueByRate: Record<RyczaltRate, number> = {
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
    if (entry.revenueDate.length >= 7) {
      activeMonths.add(entry.revenueDate.slice(0, 7));
    }
    for (const line of entry.lines) {
      revenueByRate[line.rate] = assertGrosze(
        revenueByRate[line.rate] + assertGrosze(line.amountGrosze),
      );
    }
  }

  const activeMonthsCount =
    overrideMonthsCount !== undefined && overrideMonthsCount > 0 && activeEntries.length > 0
      ? overrideMonthsCount
      : activeMonths.size;

  // Podatek przed ZUS liczymy od łącznej sumy przychodów w danej stawce za okres
  // (zgodnie z art. 12 i art. 21 ust. 1 ustawy o ryczałcie), bez zaokrąglania każdej linii osobno.
  const taxBeforeZusRawGrosze = sumGrosze(
    RYCZALT_RATES.map((r) => {
      const rev = revenueByRate[r.value];
      return rev === 0 ? 0 : calculateRyczaltTaxGrosze(rev, r.value);
    }),
  );
  const taxBeforeZusRoundedGrosze = roundTaxToFullZloty(taxBeforeZusRawGrosze);

  const monthlySocialGrosze =
    zus && zus.socialMonthlyGrosze > 0 ? assertGrosze(zus.socialMonthlyGrosze) : 0;
  const monthlyHealth50Grosze =
    zus && zus.healthMonthlyGrosze > 0
      ? calculateHealthDeduction50Grosze(zus.healthMonthlyGrosze)
      : 0;
  const monthlyDeductionGrosze = sumGrosze([monthlySocialGrosze, monthlyHealth50Grosze]);

  const positiveRates = RYCZALT_RATES.map((r) => r.value).filter(
    (rate) => revenueByRate[rate] > 0,
  );
  const positiveRevenueTotal = sumGrosze(positiveRates.map((r) => revenueByRate[r]));

  if (
    !zus?.enabled ||
    monthlyDeductionGrosze === 0 ||
    activeMonthsCount === 0 ||
    positiveRevenueTotal <= 0
  ) {
    return {
      activeMonthsCount,
      zusApplied: false,
      monthlySocialGrosze,
      monthlyHealth50Grosze,
      monthlyDeductionGrosze,
      appliedDeductionGrosze: 0,
      taxBeforeZusRawGrosze,
      taxBeforeZusRoundedGrosze,
      taxAfterZusRoundedGrosze: taxBeforeZusRoundedGrosze,
      taxSavingsGrosze: 0,
    };
  }

  const totalAvailableDeduction = monthlyDeductionGrosze * activeMonthsCount;
  const appliedDeductionGrosze = Math.min(totalAvailableDeduction, positiveRevenueTotal);

  // Proporcjonalny podział odliczenia między stawki wg art. 11 ust. 3 (arytmetyka BigInt)
  const totalDedBig = BigInt(appliedDeductionGrosze);
  const totalRevBig = BigInt(positiveRevenueTotal);
  const deductionByRate = new Map<RyczaltRate, number>();
  let distributedSum = 0;

  let highestRate: RyczaltRate = positiveRates[0]!;
  for (const rate of positiveRates) {
    if (revenueByRate[rate] > revenueByRate[highestRate]) {
      highestRate = rate;
    }
    const share = Number((totalDedBig * BigInt(revenueByRate[rate])) / totalRevBig);
    deductionByRate.set(rate, share);
    distributedSum += share;
  }

  // Ewentualna reszta 1–kilku groszy z dzielenia całkowitego trafia do stawki o najwyższym przychodzie
  const remainder = appliedDeductionGrosze - distributedSum;
  if (remainder > 0) {
    const updated = Math.min(
      revenueByRate[highestRate],
      (deductionByRate.get(highestRate) ?? 0) + remainder,
    );
    deductionByRate.set(highestRate, updated);
  }

  const taxAfterRawGrosze = sumGrosze(
    RYCZALT_RATES.map((r) => {
      const rev = revenueByRate[r.value];
      if (rev === 0) return 0;
      const ded = deductionByRate.get(r.value) ?? 0;
      const baseAfter = rev > 0 ? Math.max(0, rev - ded) : rev;
      return calculateRyczaltTaxGrosze(baseAfter, r.value);
    }),
  );

  const taxAfterZusRoundedGrosze = roundTaxToFullZloty(taxAfterRawGrosze);
  const taxSavingsGrosze = Math.max(
    0,
    taxBeforeZusRoundedGrosze - taxAfterZusRoundedGrosze,
  );

  return {
    activeMonthsCount,
    zusApplied: true,
    monthlySocialGrosze,
    monthlyHealth50Grosze,
    monthlyDeductionGrosze,
    appliedDeductionGrosze,
    taxBeforeZusRawGrosze,
    taxBeforeZusRoundedGrosze,
    taxAfterZusRoundedGrosze,
    taxSavingsGrosze,
  };
}

/**
 * Zaokrągla wyliczony podatek do pełnych złotych wg art. 63 § 1 Ordynacji podatkowej
 * (końcówki < 50 gr pomija się, >= 50 gr podwyższa się do pełnych złotych).
 * Zwraca wynik w groszach (wielokrotność 100).
 */
export function roundTaxToFullZloty(taxGrosze: number): number {
  assertGrosze(taxGrosze);
  if (taxGrosze <= 0) return 0;
  const zloty = Math.floor(taxGrosze / 100);
  const remainder = taxGrosze % 100;
  return (remainder >= 50 ? zloty + 1 : zloty) * 100;
}

export interface HealthThresholdProgress {
  tier: 1 | 2 | 3;
  tierLabel: string;
  currentRevenueGrosze: number;
  nextThresholdGrosze: number | null;
  remainingToNextGrosze: number;
  /** Postęp w przedziale 0..100 do wizualizacji paska pierwszego/drugiego progu. */
  progressTo60kPercent: number;
  progressTo300kPercent: number;
  progressCurrentBarPercent: number;
}

/**
 * Wylicza pozycję rocznego przychodu względem progów składki zdrowotnej:
 * 60 000 zł (próg I -> II) oraz 300 000 zł (próg II -> III).
 */
export function calculateHealthThresholdProgress(
  annualRevenueGrosze: number,
): HealthThresholdProgress {
  assertGrosze(annualRevenueGrosze);
  const safeRevenue = Math.max(0, annualRevenueGrosze);

  const progressTo60kPercent = Math.min(
    100,
    Math.round((safeRevenue * 100) / HEALTH_THRESHOLD_1_GROSZE),
  );
  const progressTo300kPercent = Math.min(
    100,
    Math.round((safeRevenue * 100) / HEALTH_THRESHOLD_2_GROSZE),
  );

  if (safeRevenue <= HEALTH_THRESHOLD_1_GROSZE) {
    return {
      tier: 1,
      tierLabel: 'Próg I (do 60\u00A0000\u00A0zł)',
      currentRevenueGrosze: safeRevenue,
      nextThresholdGrosze: HEALTH_THRESHOLD_1_GROSZE,
      remainingToNextGrosze: HEALTH_THRESHOLD_1_GROSZE - safeRevenue,
      progressTo60kPercent,
      progressTo300kPercent,
      progressCurrentBarPercent: progressTo60kPercent,
    };
  }

  if (safeRevenue <= HEALTH_THRESHOLD_2_GROSZE) {
    const span = HEALTH_THRESHOLD_2_GROSZE - HEALTH_THRESHOLD_1_GROSZE;
    const within = safeRevenue - HEALTH_THRESHOLD_1_GROSZE;
    return {
      tier: 2,
      tierLabel: 'Próg II (60\u00A0001 – 300\u00A0000\u00A0zł)',
      currentRevenueGrosze: safeRevenue,
      nextThresholdGrosze: HEALTH_THRESHOLD_2_GROSZE,
      remainingToNextGrosze: HEALTH_THRESHOLD_2_GROSZE - safeRevenue,
      progressTo60kPercent: 100,
      progressTo300kPercent,
      progressCurrentBarPercent: Math.min(100, Math.round((within * 100) / span)),
    };
  }

  return {
    tier: 3,
    tierLabel: 'Próg III (powyżej 300\u00A0000\u00A0zł)',
    currentRevenueGrosze: safeRevenue,
    nextThresholdGrosze: null,
    remainingToNextGrosze: 0,
    progressTo60kPercent: 100,
    progressTo300kPercent: 100,
    progressCurrentBarPercent: 100,
  };
}
