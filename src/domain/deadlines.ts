import type { SettlementFrequency } from './types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatShortPl(date: Date): string {
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}`;
}

function addDaysLocal(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Deterministyczny algorytm gregoriański (Meeus/Jones/Butcher)
 * wyznaczający datę Niedzieli Wielkanocnej dla podanego roku.
 */
export function getEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = marzec, 4 = kwiecień
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/**
 * Zwraca nazwę dnia ustawowo wolnego od pracy w Polsce lub null dla zwykłego dnia.
 * Uwzględnia Wigilię Bożego Narodzenia (24.12) obowiązującą jako dzień wolny od 2025 r.
 */
export function getPolishHolidayName(
  year: number,
  month: number,
  day: number,
): string | null {
  const fixedHolidays: Record<string, string> = {
    '1-1': 'Nowy Rok',
    '1-6': 'Święto Trzech Króli',
    '5-1': 'Święto Pracy',
    '5-3': 'Święto Konstytucji 3 Maja',
    '8-15': 'Wniebowzięcie NMP',
    '11-1': 'Wszystkich Świętych',
    '11-11': 'Narodowe Święto Niepodległości',
    '12-24': 'Wigilia Bożego Narodzenia',
    '12-25': 'Boże Narodzenie (1. dzień)',
    '12-26': 'Boże Narodzenie (2. dzień)',
  };

  const fixed = fixedHolidays[`${month}-${day}`];
  if (fixed) return fixed;

  const easter = getEasterSunday(year);
  const easterDate = new Date(year, easter.month - 1, easter.day);
  const check = (offset: number): boolean => {
    const d = addDaysLocal(easterDate, offset);
    return d.getFullYear() === year && d.getMonth() + 1 === month && d.getDate() === day;
  };

  if (check(0)) return 'Wielkanoc';
  if (check(1)) return 'Poniedziałek Wielkanocny';
  if (check(49)) return 'Zielone Świątki';
  if (check(60)) return 'Boże Ciało';

  return null;
}

/**
 * Zwraca powód, dla którego dany dzień nie jest dniem roboczym wg art. 12 § 5 OP
 * (święto ustawowo wolne od pracy, sobota lub niedziela), albo null dla dnia roboczego.
 */
export function getNonWorkingDayReason(date: Date): string | null {
  const holiday = getPolishHolidayName(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
  if (holiday) return holiday;

  const dayOfWeek = date.getDay();
  if (dayOfWeek === 6) return 'sobota';
  if (dayOfWeek === 0) return 'niedziela';
  return null;
}

export interface AdjustedDeadline {
  nominalDate: string;
  nominalShort: string;
  adjustedDate: string;
  adjustedShort: string;
  adjustedDateObj: Date;
  wasShifted: boolean;
  shiftReasons: string[];
  shiftSummary: string | null;
}

/**
 * Stosuje art. 12 § 5 Ordynacji podatkowej:
 * „Jeżeli ostatni dzień terminu przypada na sobotę lub dzień ustawowo wolny od pracy,
 * za ostatni dzień terminu uważa się następny dzień po dniu lub dniach wolnych od pracy.”
 */
export function adjustDeadlineArt12(date: Date): AdjustedDeadline {
  const nominal = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  let current = new Date(nominal.getTime());
  const shiftReasons: string[] = [];

  for (let guard = 0; guard < 14; guard++) {
    const reason = getNonWorkingDayReason(current);
    if (!reason) break;
    shiftReasons.push(reason);
    current = addDaysLocal(current, 1);
  }

  const wasShifted = shiftReasons.length > 0;
  const nominalShort = formatShortPl(nominal);
  const adjustedShort = formatShortPl(current);
  const shiftSummary = wasShifted
    ? `Przesunięto z ${nominalShort} (${shiftReasons.join(', ')}) • art. 12 § 5 OP`
    : null;

  return {
    nominalDate: formatDateIso(nominal),
    nominalShort,
    adjustedDate: formatDateIso(current),
    adjustedShort,
    adjustedDateObj: current,
    wasShifted,
    shiftReasons,
    shiftSummary,
  };
}

export interface Next20thDeadlineInfo {
  deadlineDate: string;
  nominalDate: string;
  daysLeft: number;
  label: string;
  wasShifted: boolean;
  shiftReasons: string[];
  shiftSummary: string | null;
  quarterlyTaxDeadlineDate: string | null;
  quarterlyShiftSummary: string | null;
}

function formatDaysLeftLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'Termin mija dzisiaj!';
  if (daysLeft === 1) return 'Został 1 dzień';
  if (daysLeft < 5) return `Zostały ${daysLeft} dni`;
  return `Zostało ${daysLeft} dni`;
}

/**
 * Wyznacza najbliższy 20. dzień miesiąca z uwzględnieniem art. 12 § 5 Ordynacji podatkowej.
 * Jeśli nominalny 20. dzień bieżącego miesiąca wypadł w weekend/święto i przesunięty termin
 * jeszcze nie minął (np. poniedziałek 21.12 po niedzieli 20.12), zwraca bieżący przesunięty termin.
 *
 * Dla podatników rozliczających ryczałt kwartalnie dodatkowo zwraca najbliższy przesunięty
 * termin zapłaty podatku kwartalnego (20.01, 20.04, 20.07, 20.10).
 */
export function getNext20thDeadlineInfo(
  today: Date = new Date(),
  frequency: SettlementFrequency = 'MONTHLY',
): Next20thDeadlineInfo {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const currentMonthAdjusted = adjustDeadlineArt12(
    new Date(today.getFullYear(), today.getMonth(), 20),
  );

  let chosen = currentMonthAdjusted;
  if (currentMonthAdjusted.adjustedDateObj.getTime() < startOfToday.getTime()) {
    let nextYear = today.getFullYear();
    let nextMonth = today.getMonth() + 1;
    if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    chosen = adjustDeadlineArt12(new Date(nextYear, nextMonth, 20));
  }

  const diffMs = chosen.adjustedDateObj.getTime() - startOfToday.getTime();
  const daysLeft = Math.round(diffMs / 86_400_000);

  let quarterlyTaxDeadlineDate: string | null = null;
  let quarterlyShiftSummary: string | null = null;

  if (frequency === 'QUARTERLY') {
    const quarterMonths = [0, 3, 6, 9]; // styczeń, kwiecień, lipiec, październik
    const candidates: AdjustedDeadline[] = [];
    for (const yr of [today.getFullYear(), today.getFullYear() + 1]) {
      for (const m of quarterMonths) {
        candidates.push(adjustDeadlineArt12(new Date(yr, m, 20)));
      }
    }
    const nextQuarterly = candidates.find(
      (c) => c.adjustedDateObj.getTime() >= startOfToday.getTime(),
    );
    if (nextQuarterly) {
      quarterlyTaxDeadlineDate = nextQuarterly.adjustedDate;
      quarterlyShiftSummary = nextQuarterly.shiftSummary;
    }
  }

  return {
    deadlineDate: chosen.adjustedDate,
    nominalDate: chosen.nominalDate,
    daysLeft,
    label: formatDaysLeftLabel(daysLeft),
    wasShifted: chosen.wasShifted,
    shiftReasons: chosen.shiftReasons,
    shiftSummary: chosen.shiftSummary,
    quarterlyTaxDeadlineDate,
    quarterlyShiftSummary,
  };
}

export const POLISH_MONTH_NAMES = [
  'Styczeń',
  'Luty',
  'Marzec',
  'Kwiecień',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpień',
  'Wrzesień',
  'Październik',
  'Listopad',
  'Grudzień',
] as const;

export interface RyczaltSettlementPeriod {
  dateFrom: string;
  dateTo: string;
  label: string;
  monthsCount: number;
  paymentDeadlineDate: string;
  nominalDeadlineDate: string;
}

/**
 * Wyznacza okres rozliczeniowy dla kafelka „Szacowany ryczałt” przed najbliższym
 * terminem 20. dnia kolejnego miesiąca (z uwzględnieniem art. 12 § 5 OP).
 *
 * - Dla rozliczenia miesięcznego: miesiąc poprzedzający miesiąc terminu zapłaty
 *   (wyjątek grudnia: między 21 grudnia a 20 stycznia liczy grudzień roku poprzedniego).
 * - Dla rozliczenia kwartalnego: ostatni zakończony kwartał przed najbliższym terminem
 *   kwartalnym (20.01, 20.04, 20.07, 20.10).
 */
export function getRyczaltSettlementPeriod(
  today: Date = new Date(),
  frequency: SettlementFrequency = 'MONTHLY',
): RyczaltSettlementPeriod {
  if (frequency === 'QUARTERLY') {
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const quarterDefs = [
      { deadlineMonth: 0, qLabel: 'IV kwartał', prevYear: true, fromM: 10, toM: 12, toD: 31 },
      { deadlineMonth: 3, qLabel: 'I kwartał', prevYear: false, fromM: 1, toM: 3, toD: 31 },
      { deadlineMonth: 6, qLabel: 'II kwartał', prevYear: false, fromM: 4, toM: 6, toD: 30 },
      { deadlineMonth: 9, qLabel: 'III kwartał', prevYear: false, fromM: 7, toM: 9, toD: 30 },
    ] as const;

    for (const yr of [today.getFullYear(), today.getFullYear() + 1]) {
      for (const q of quarterDefs) {
        const adj = adjustDeadlineArt12(new Date(yr, q.deadlineMonth, 20));
        if (adj.adjustedDateObj.getTime() >= startOfToday.getTime()) {
          const periodYear = q.prevYear ? yr - 1 : yr;
          return {
            dateFrom: `${periodYear}-${pad2(q.fromM)}-01`,
            dateTo: `${periodYear}-${pad2(q.toM)}-${pad2(q.toD)}`,
            label: `${q.qLabel} ${periodYear}`,
            monthsCount: 3,
            paymentDeadlineDate: adj.adjustedDate,
            nominalDeadlineDate: adj.nominalDate,
          };
        }
      }
    }
  }

  const deadline = getNext20thDeadlineInfo(today, 'MONTHLY');
  const [yStr, mStr] = deadline.nominalDate.split('-');
  const deadlineYear = Number(yStr);
  const deadlineMonth = Number(mStr); // 1..12

  const periodYear = deadlineMonth === 1 ? deadlineYear - 1 : deadlineYear;
  const periodMonth = deadlineMonth === 1 ? 12 : deadlineMonth - 1;
  const lastDay = new Date(periodYear, periodMonth, 0).getDate();
  const monthName = POLISH_MONTH_NAMES[periodMonth - 1] ?? String(periodMonth);

  return {
    dateFrom: `${periodYear}-${pad2(periodMonth)}-01`,
    dateTo: `${periodYear}-${pad2(periodMonth)}-${pad2(lastDay)}`,
    label: `${monthName} ${periodYear}`,
    monthsCount: 1,
    paymentDeadlineDate: deadline.deadlineDate,
    nominalDeadlineDate: deadline.nominalDate,
  };
}
