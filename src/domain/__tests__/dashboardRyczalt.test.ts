import { describe, expect, it } from 'vitest';
import {
  calculateDashboardAnnualRevenueSummary,
  calculateDashboardRyczaltSummary,
  calculateEstimatedRyczalt,
  filterActiveEntriesForPeriod,
} from '../money';
import { SAMPLE_ENTRIES } from '../sampleData';
import type { RevenueEntry } from '../types';

function makeEntry(overrides: Partial<RevenueEntry> & Pick<RevenueEntry, 'id' | 'revenueDate' | 'lines'>): RevenueEntry {
  return {
    lp: 1,
    entryDate: overrides.revenueDate,
    documentNumber: `FV/${overrides.id}/2027`,
    documentType: 'INVOICE_NON_KSEF',
    status: 'ACTIVE',
    createdAt: `${overrides.revenueDate}T10:00:00Z`,
    updatedAt: `${overrides.revenueDate}T10:00:00Z`,
    ...overrides,
  };
}

describe('Kafelek „Szacowany ryczałt” — izolacja miesiąca, anulowania i zaokrąglenia', () => {
  it('dla danych przykładowych na 15.02.2027 liczy dokładnie 6 aktywnych wpisów ze stycznia 2027', () => {
    const summary = calculateDashboardRyczaltSummary(
      SAMPLE_ENTRIES,
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );

    expect(summary.period.label).toBe('Styczeń 2027');
    expect(summary.period.dateFrom).toBe('2027-01-01');
    expect(summary.period.dateTo).toBe('2027-01-31');
    expect(summary.period.paymentDeadlineDate).toBe('2027-02-22'); // 20.02 to sobota -> art. 12 § 5 OP
    expect(summary.hasPeriodData).toBe(true);
    expect(summary.periodActiveEntries).toHaveLength(6);
    expect(summary.periodRevenueGrosze).toBe(4_169_108); // 41 691,08 zł (bez anulowanej FV/05/2027)
    expect(summary.estimate.taxBeforeZusRawGrosze).toBe(223_926); // 2 239,26 zł
    expect(summary.estimate.taxBeforeZusRoundedGrosze).toBe(223_900); // 2 239,00 zł
  });

  it('ignoruje aktywne faktury z lutego 2027 oraz grudnia 2026 przy wyliczaniu stycznia 2027', () => {
    const febEntry = makeEntry({
      id: 'feb-1',
      lp: 8,
      entryDate: '2027-02-10',
      revenueDate: '2027-02-10',
      lines: [{ rate: '5.5', amountGrosze: 1_000_000 }], // 10 000,00 zł za luty
    });
    const decEntry = makeEntry({
      id: 'dec-1',
      lp: 0,
      entryDate: '2026-12-20',
      revenueDate: '2026-12-20',
      lines: [{ rate: '15', amountGrosze: 500_000 }], // 5 000,00 zł za grudzień 2026
    });

    const base = calculateDashboardRyczaltSummary(
      SAMPLE_ENTRIES,
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );
    const withOtherMonths = calculateDashboardRyczaltSummary(
      [decEntry, ...SAMPLE_ENTRIES, febEntry],
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );

    expect(withOtherMonths.periodActiveEntries).toHaveLength(6);
    expect(withOtherMonths.periodRevenueGrosze).toBe(base.periodRevenueGrosze);
    expect(withOtherMonths.estimate.taxBeforeZusRawGrosze).toBe(base.estimate.taxBeforeZusRawGrosze);
    expect(withOtherMonths.estimate.taxBeforeZusRoundedGrosze).toBe(base.estimate.taxBeforeZusRoundedGrosze);
  });

  it('filtruje wyłącznie po dacie uzyskania przychodu (K_3), a nie dacie wpisu (K_2)', () => {
    const bookedInFebRevenueInJan = makeEntry({
      id: 'jan-rev-feb-book',
      entryDate: '2027-02-05',
      revenueDate: '2027-01-31',
      lines: [{ rate: '5.5', amountGrosze: 100_000 }],
    });
    const bookedInJanRevenueInFeb = makeEntry({
      id: 'feb-rev-jan-book',
      entryDate: '2027-01-31',
      revenueDate: '2027-02-01',
      lines: [{ rate: '5.5', amountGrosze: 900_000 }],
    });

    const summary = calculateDashboardRyczaltSummary(
      [bookedInFebRevenueInJan, bookedInJanRevenueInFeb],
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );

    expect(summary.periodActiveEntries.map((e) => e.id)).toEqual(['jan-rev-feb-book']);
    expect(summary.periodRevenueGrosze).toBe(100_000);
    expect(summary.estimate.taxBeforeZusRoundedGrosze).toBe(5_500);
  });

  it('odrzuca błędne lub niekompletne daty oraz obsługuje spacje wokół daty K_3', () => {
    const withWhitespace = makeEntry({
      id: 'ws-1',
      revenueDate: ' 2027-01-15 ',
      lines: [{ rate: '5.5', amountGrosze: 10_000 }],
    });
    const invalidDate = makeEntry({
      id: 'bad-1',
      revenueDate: '2027-01',
      lines: [{ rate: '5.5', amountGrosze: 50_000 }],
    });

    const filtered = filterActiveEntriesForPeriod(
      [withWhitespace, invalidDate],
      '2027-01-01',
      '2027-01-31',
    );
    expect(filtered.map((e) => e.id)).toEqual(['ws-1']);
  });

  it('po anulowaniu wpisu ze stycznia przelicza ryczałt natychmiast, a po przywróceniu wraca do poprzedniej kwoty', () => {
    const withCancelledFv1 = SAMPLE_ENTRIES.map((e) =>
      e.id === 'demo-1' ? { ...e, status: 'CANCELLED' as const } : e,
    );

    const afterCancel = calculateDashboardRyczaltSummary(
      withCancelledFv1,
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );
    expect(afterCancel.hasPeriodData).toBe(true);
    expect(afterCancel.periodActiveEntries).toHaveLength(5);
    expect(afterCancel.periodRevenueGrosze).toBe(2_919_108); // 29 191,08 zł
    expect(afterCancel.estimate.taxBeforeZusRawGrosze).toBe(155_176); // 1 551,76 zł
    expect(afterCancel.estimate.taxBeforeZusRoundedGrosze).toBe(155_200); // 1 552,00 zł

    // Przywrócenie wpisu przywraca dokładną kwotę wyjściową
    const restored = withCancelledFv1.map((e) =>
      e.id === 'demo-1' ? { ...e, status: 'ACTIVE' as const } : e,
    );
    const afterRestore = calculateDashboardRyczaltSummary(
      restored,
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );
    expect(afterRestore.periodActiveEntries).toHaveLength(6);
    expect(afterRestore.periodRevenueGrosze).toBe(4_169_108);
    expect(afterRestore.estimate.taxBeforeZusRoundedGrosze).toBe(223_900);
  });

  it('gdy wszystkie wpisy ze stycznia są anulowane (nawet przy aktywnym lutym), zwraca brak danych', () => {
    const allJanCancelled = SAMPLE_ENTRIES.map((e) => ({
      ...e,
      status: 'CANCELLED' as const,
    }));
    const activeFeb = makeEntry({
      id: 'feb-only',
      revenueDate: '2027-02-05',
      lines: [{ rate: '5.5', amountGrosze: 500_000 }],
    });

    const summary = calculateDashboardRyczaltSummary(
      [...allJanCancelled, activeFeb],
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
    );

    expect(summary.period.label).toBe('Styczeń 2027');
    expect(summary.hasPeriodData).toBe(false);
    expect(summary.periodActiveEntries).toHaveLength(0);
    expect(summary.periodRevenueGrosze).toBe(0);
    expect(summary.estimate.taxBeforeZusRoundedGrosze).toBe(0);
  });

  it('regresja: liczy podatek od łącznej sumy przychodów w stawce, a nie od każdej linii osobno', () => {
    const hundredSmallInvoices: RevenueEntry[] = Array.from({ length: 100 }, (_, i) =>
      makeEntry({
        id: `small-${i}`,
        lp: i + 1,
        revenueDate: '2027-01-10',
        lines: [{ rate: '5.5', amountGrosze: 100 }], // 1,00 zł
      }),
    );
    const extraInvoice = makeEntry({
      id: 'extra-90',
      lp: 101,
      revenueDate: '2027-01-11',
      lines: [{ rate: '5.5', amountGrosze: 9_000 }], // 90,00 zł
    });

    // Łącznie 190,00 zł * 5,5% = 10,45 zł (1 045 gr) -> zaokrąglone do 10,00 zł
    // Poprzedni błąd (liczenie per linia): 100 * 6 gr + 495 gr = 1 095 gr -> błędne 11,00 zł!
    const res = calculateEstimatedRyczalt([...hundredSmallInvoices, extraInvoice]);
    expect(res.taxBeforeZusRawGrosze).toBe(1_045);
    expect(res.taxBeforeZusRoundedGrosze).toBe(1_000);
  });

  it('regresja: zachowuje spójność między podatkiem przed ZUS i po odliczeniu 1 zł ZUS dla małych kwot', () => {
    const entries: RevenueEntry[] = Array.from({ length: 100 }, (_, i) =>
      makeEntry({
        id: `tiny-${i}`,
        lp: i + 1,
        revenueDate: '2027-01-12',
        lines: [{ rate: '5.5', amountGrosze: 98 }], // 0,98 zł
      }),
    );

    // Łącznie 98,00 zł * 5,5% = 5,39 zł (539 gr) przed ZUS;
    // Po odliczeniu 1,00 zł ZUS: 97,00 zł * 5,5% = 5,335 zł -> 5,34 zł (534 gr).
    const withZus = calculateEstimatedRyczalt(entries, {
      enabled: true,
      socialMonthlyGrosze: 100, // 1,00 zł
      healthMonthlyGrosze: 0,
    });
    expect(withZus.taxBeforeZusRawGrosze).toBe(539);
    expect(withZus.taxBeforeZusRoundedGrosze).toBe(500);
    expect(withZus.taxAfterZusRoundedGrosze).toBe(500);
    expect(withZus.appliedDeductionGrosze).toBe(100);
  });

  it('obsługuje korektę ujemną i fakturę wielostawkową z odliczeniem ZUS (miesięcznym vs kwartalnym)', () => {
    const zus = {
      enabled: true,
      socialMonthlyGrosze: 100_000, // 1 000 zł
      healthMonthlyGrosze: 40_000, // 400 zł -> 200 zł (50%) -> razem 1 200 zł / mc
    };

    const monthly = calculateDashboardRyczaltSummary(
      SAMPLE_ENTRIES,
      new Date(2027, 1, 15, 12, 0),
      'MONTHLY',
      zus,
    );
    expect(monthly.estimate.activeMonthsCount).toBe(1);
    expect(monthly.estimate.appliedDeductionGrosze).toBe(120_000);
    expect(monthly.estimate.zusApplied).toBe(true);
    expect(monthly.estimate.taxAfterZusRoundedGrosze).toBeLessThan(
      monthly.estimate.taxBeforeZusRoundedGrosze,
    );

    const quarterly = calculateDashboardRyczaltSummary(
      SAMPLE_ENTRIES,
      new Date(2027, 2, 15, 12, 0), // 15.03.2027 -> I kwartał 2027 (do 20.04.2027)
      'QUARTERLY',
      zus,
    );
    expect(quarterly.period.label).toBe('I kwartał 2027');
    expect(quarterly.estimate.activeMonthsCount).toBe(3);
    expect(quarterly.estimate.appliedDeductionGrosze).toBe(360_000); // 3 * 1 200 zł
    expect(quarterly.estimate.taxAfterZusRoundedGrosze).toBeLessThan(
      monthly.estimate.taxAfterZusRoundedGrosze,
    );
  });

  it('obsługuje wyjątek grudnia (15.01) oraz zmianę okresu po przesuniętym terminie (22.02 -> 23.02)', () => {
    const dec2026 = makeEntry({
      id: 'dec-2026',
      revenueDate: '2026-12-28',
      lines: [{ rate: '5.5', amountGrosze: 200_000 }],
    });
    const feb2027 = makeEntry({
      id: 'feb-2027',
      revenueDate: '2027-02-05',
      lines: [{ rate: '5.5', amountGrosze: 300_000 }],
    });
    const all = [dec2026, ...SAMPLE_ENTRIES, feb2027];

    // 15.01.2027 -> wyłącznie Grudzień 2026
    const onJan15 = calculateDashboardRyczaltSummary(all, new Date(2027, 0, 15), 'MONTHLY');
    expect(onJan15.period.label).toBe('Grudzień 2026');
    expect(onJan15.periodRevenueGrosze).toBe(200_000);
    expect(onJan15.estimate.taxBeforeZusRoundedGrosze).toBe(11_000);

    // 15.01.2027 bez wpisów grudniowych -> Brak danych (ignoruje styczeń 2027)
    const onJan15Empty = calculateDashboardRyczaltSummary(
      SAMPLE_ENTRIES,
      new Date(2027, 0, 15),
      'MONTHLY',
    );
    expect(onJan15Empty.period.label).toBe('Grudzień 2026');
    expect(onJan15Empty.hasPeriodData).toBe(false);

    // 21.01.2027 -> przełączenie na Styczeń 2027
    const onJan21 = calculateDashboardRyczaltSummary(all, new Date(2027, 0, 21), 'MONTHLY');
    expect(onJan21.period.label).toBe('Styczeń 2027');
    expect(onJan21.periodRevenueGrosze).toBe(4_169_108);

    // 22.02.2027 (poniedziałek — przesunięty termin z soboty 20.02) -> nadal Styczeń 2027
    const onFeb22 = calculateDashboardRyczaltSummary(all, new Date(2027, 1, 22), 'MONTHLY');
    expect(onFeb22.period.label).toBe('Styczeń 2027');
    expect(onFeb22.periodRevenueGrosze).toBe(4_169_108);

    // 23.02.2027 -> przełączenie na Luty 2027
    const onFeb23 = calculateDashboardRyczaltSummary(all, new Date(2027, 1, 23), 'MONTHLY');
    expect(onFeb23.period.label).toBe('Luty 2027');
    expect(onFeb23.periodRevenueGrosze).toBe(300_000);
    expect(onFeb23.estimate.taxBeforeZusRoundedGrosze).toBe(16_500);
  });
});

describe('Kafelek „Przychód <ROK>” — rok z ustawionego zegara aplikacji lub urządzenia', () => {
  it('wyświetla rok z daty bieżącej (np. 2026 vs 2027) i zlicza wyłącznie aktywne wpisy tego roku', () => {
    const dec2026 = makeEntry({
      id: 'y-2026',
      revenueDate: '2026-12-15',
      lines: [{ rate: '5.5', amountGrosze: 300_000 }], // 3 000,00 zł
    });
    const jan2027Cancelled = makeEntry({
      id: 'y-2027-c',
      revenueDate: '2027-01-20',
      status: 'CANCELLED',
      lines: [{ rate: '5.5', amountGrosze: 900_000 }],
    });
    const all = [dec2026, ...SAMPLE_ENTRIES, jan2027Cancelled];

    const summary2026 = calculateDashboardAnnualRevenueSummary(all, new Date(2026, 11, 20));
    expect(summary2026.year).toBe(2026);
    expect(summary2026.activeEntriesInYear).toHaveLength(1);
    expect(summary2026.annualRevenueGrosze).toBe(300_000);
    expect(summary2026.otherYearsActiveCount).toBe(6);

    const summary2027 = calculateDashboardAnnualRevenueSummary(all, new Date(2027, 1, 15));
    expect(summary2027.year).toBe(2027);
    expect(summary2027.activeEntriesInYear).toHaveLength(6);
    expect(summary2027.annualRevenueGrosze).toBe(4_169_108);
    expect(summary2027.otherYearsActiveCount).toBe(1);
  });

  it('dla pustej bazy (po wyczyszczeniu wszystkich wpisów) zwraca 0,00 zł i 0 wpisów', () => {
    const empty = calculateDashboardAnnualRevenueSummary([], new Date(2026, 11, 20));
    expect(empty.year).toBe(2026);
    expect(empty.activeEntriesInYear).toHaveLength(0);
    expect(empty.annualRevenueGrosze).toBe(0);
    expect(empty.otherYearsActiveCount).toBe(0);
  });
});
