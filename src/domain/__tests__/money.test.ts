import { describe, expect, it } from 'vitest';
import {
  assertGrosze,
  calculateEstimatedRyczalt,
  calculateHealthDeduction50Grosze,
  calculateHealthThresholdProgress,
  calculateRyczaltTaxGrosze,
  formatBpsPl,
  formatBpsXml,
  formatGroszePln,
  formatGroszeXml,
  HEALTH_THRESHOLD_1_GROSZE,
  HEALTH_THRESHOLD_2_GROSZE,
  parsePercentToBps,
  parsePlnToGrosze,
  roundTaxToFullZloty,
  sumGrosze,
} from '../money';
import type { RevenueEntry } from '../types';

describe('Arytmetyka finansowa w groszach (zero błędów zaokrągleń)', () => {
  it('sumuje kwoty z groszami bez klasycznego błędu float (0.1 + 0.2)', () => {
    expect(sumGrosze([10, 20])).toBe(30);
    // 1000 razy po 0,11 zł = dokładnie 110,00 zł (11000 groszy)
    const entries = Array.from({ length: 1000 }, () => 11);
    expect(sumGrosze(entries)).toBe(11_000);
    expect(formatGroszeXml(sumGrosze(entries))).toBe('110.00');
  });

  it('odrzuca liczby zmiennoprzecinkowe przekazane jako grosze', () => {
    expect(() => assertGrosze(12.5)).toThrow();
    expect(() => sumGrosze([100, 0.1])).toThrow();
  });

  it('poprawnie parsuje polskie formaty kwot bez użycia parseFloat', () => {
    expect(parsePlnToGrosze('1234,56')).toBe(123_456);
    expect(parsePlnToGrosze('1 234,56 zł')).toBe(123_456);
    expect(parsePlnToGrosze('1\u00A0234.56')).toBe(123_456);
    expect(parsePlnToGrosze('-450,00')).toBe(-45_000);
    expect(parsePlnToGrosze('0,5')).toBe(50);
    expect(parsePlnToGrosze('0,05')).toBe(5);
    expect(parsePlnToGrosze('500')).toBe(50_000);
    expect(parsePlnToGrosze('-0,00')).toBe(0);
    expect(parsePlnToGrosze('12,345')).toBeNull();
    expect(parsePlnToGrosze('abc')).toBeNull();
    expect(parsePlnToGrosze('')).toBeNull();
  });

  it('formatuje kwoty do formatu tns:TKwotowy z kropką i 2 miejscami', () => {
    expect(formatGroszeXml(0)).toBe('0.00');
    expect(formatGroszeXml(5)).toBe('0.05');
    expect(formatGroszeXml(112_345)).toBe('1123.45');
    expect(formatGroszeXml(-45_000)).toBe('-450.00');
  });

  it('formatuje kwoty po polsku z twardą spacją i przecinkiem', () => {
    expect(formatGroszePln(1_250_000)).toBe('12\u00A0500,00\u00A0zł');
    expect(formatGroszePln(-45_000)).toBe('-450,00\u00A0zł');
    expect(formatGroszePln(89_033, false)).toBe('890,33');
  });

  it('wylicza ryczałt dokładnie dla wszystkich stawek (w tym 5,5% i 12,5%)', () => {
    expect(calculateRyczaltTaxGrosze(100_000, '5.5')).toBe(5_500);
    expect(calculateRyczaltTaxGrosze(100_000, '12.5')).toBe(12_500);
    expect(calculateRyczaltTaxGrosze(100_000, '8.5')).toBe(8_500);
    expect(calculateRyczaltTaxGrosze(100_000, '3')).toBe(3_000);
    expect(calculateRyczaltTaxGrosze(-45_000, '5.5')).toBe(-2_475);
    expect(calculateRyczaltTaxGrosze(100, '5.5')).toBe(6); // 5.5 -> 6 half-up
  });

  it('zaokrągla podatek do pełnych złotych wg Ordynacji podatkowej', () => {
    expect(roundTaxToFullZloty(12_349)).toBe(12_300);
    expect(roundTaxToFullZloty(12_350)).toBe(12_400);
    expect(roundTaxToFullZloty(-100)).toBe(0);
  });

  it('oblicza progi składki zdrowotnej 60 000 zł i 300 000 zł', () => {
    const t1 = calculateHealthThresholdProgress(3_000_000); // 30 000 zł
    expect(t1.tier).toBe(1);
    expect(t1.progressTo60kPercent).toBe(50);
    expect(t1.remainingToNextGrosze).toBe(3_000_000);

    const t2 = calculateHealthThresholdProgress(HEALTH_THRESHOLD_1_GROSZE + 6_000_000);
    expect(t2.tier).toBe(2);
    expect(t2.progressTo60kPercent).toBe(100);
    expect(t2.remainingToNextGrosze).toBe(HEALTH_THRESHOLD_2_GROSZE - 12_000_000);

    const t3 = calculateHealthThresholdProgress(HEALTH_THRESHOLD_2_GROSZE + 100);
    expect(t3.tier).toBe(3);
    expect(t3.nextThresholdGrosze).toBeNull();
    expect(t3.remainingToNextGrosze).toBe(0);
  });

  it('wylicza ustawowe 50% odliczenia składki zdrowotnej (w dół do grosza)', () => {
    expect(calculateHealthDeduction50Grosze(49_835)).toBe(24_917);
    expect(calculateHealthDeduction50Grosze(40_000)).toBe(20_000);
    expect(calculateHealthDeduction50Grosze(0)).toBe(0);
    expect(calculateHealthDeduction50Grosze(-500)).toBe(0);
  });

  it('szacuje ryczałt z odliczeniem ZUS dla jednej stawki (5,5%)', () => {
    const entry: RevenueEntry = {
      id: 'e1',
      lp: 1,
      entryDate: '2027-01-10',
      revenueDate: '2027-01-10',
      documentNumber: 'FV/1/2027',
      documentType: 'INVOICE_KSEF',
      lines: [{ rate: '5.5', amountGrosze: 2_000_000 }], // 20 000,00 zł
      status: 'ACTIVE',
      createdAt: '2027-01-10T10:00:00Z',
      updatedAt: '2027-01-10T10:00:00Z',
    };

    const disabled = calculateEstimatedRyczalt([entry], {
      enabled: false,
      socialMonthlyGrosze: 160_000,
      healthMonthlyGrosze: 40_000,
    });
    expect(disabled.zusApplied).toBe(false);
    expect(disabled.taxAfterZusRoundedGrosze).toBe(110_000); // 1 100 zł

    const enabled = calculateEstimatedRyczalt([entry], {
      enabled: true,
      socialMonthlyGrosze: 160_000, // 1 600,00 zł (100%)
      healthMonthlyGrosze: 40_000,  // 400,00 zł -> 200,00 zł (50%)
    });
    expect(enabled.zusApplied).toBe(true);
    expect(enabled.activeMonthsCount).toBe(1);
    expect(enabled.monthlyDeductionGrosze).toBe(180_000); // 1 800,00 zł
    expect(enabled.appliedDeductionGrosze).toBe(180_000);
    // (20 000 - 1 800) * 5,5% = 18 200 * 5,5% = 1 001,00 zł
    expect(enabled.taxAfterZusRoundedGrosze).toBe(100_100);
    expect(enabled.taxSavingsGrosze).toBe(9_900);
  });

  it('proporcjonalnie rozdziela odliczenie ZUS między stawki (art. 11 ust. 3) i zeruje podatek gdy ZUS > przychód', () => {
    const multi: RevenueEntry = {
      id: 'm1',
      lp: 1,
      entryDate: '2027-01-10',
      revenueDate: '2027-01-10',
      documentNumber: 'FV/M/2027',
      documentType: 'INVOICE_KSEF',
      lines: [
        { rate: '5.5', amountGrosze: 750_000 }, // 75% przychodu
        { rate: '3', amountGrosze: 250_000 },   // 25% przychodu
      ],
      status: 'ACTIVE',
      createdAt: '2027-01-10T10:00:00Z',
      updatedAt: '2027-01-10T10:00:00Z',
    };

    const res = calculateEstimatedRyczalt([multi], {
      enabled: true,
      socialMonthlyGrosze: 200_000, // 2 000 zł -> 1 500 zł z 5,5% + 500 zł z 3%
      healthMonthlyGrosze: 0,
    });
    // Podstawa 5,5%: 7500 - 1500 = 6000 -> 330 zł
    // Podstawa 3%:   2500 - 500  = 2000 -> 60 zł
    // Łącznie: 390 zł
    expect(res.taxAfterZusRoundedGrosze).toBe(39_000);

    const capped = calculateEstimatedRyczalt([multi], {
      enabled: true,
      socialMonthlyGrosze: 5_000_000, // 50 000 zł > 10 000 zł przychodu
      healthMonthlyGrosze: 0,
    });
    expect(capped.appliedDeductionGrosze).toBe(1_000_000);
    expect(capped.taxAfterZusRoundedGrosze).toBe(0);
  });

  it('parsuje i formatuje stawki amortyzacyjne F_9 w setnych procenta (zero float)', () => {
    expect(parsePercentToBps('20')).toBe(2000);
    expect(parsePercentToBps('33,33')).toBe(3333);
    expect(parsePercentToBps('0.5')).toBe(50);
    expect(parsePercentToBps('100%')).toBe(10_000);
    expect(parsePercentToBps('0')).toBe(0);
    expect(parsePercentToBps('100,01')).toBeNull();
    expect(parsePercentToBps('-5')).toBeNull();
    expect(parsePercentToBps('20,123')).toBeNull();

    expect(formatBpsXml(2000)).toBe('20.00');
    expect(formatBpsXml(3333)).toBe('33.33');
    expect(formatBpsXml(50)).toBe('0.50');
    expect(formatBpsPl(3333)).toBe('33,33%');
  });
});
