import { describe, expect, it } from 'vitest';
import {
  adjustDeadlineArt12,
  getEasterSunday,
  getNext20thDeadlineInfo,
  getPolishHolidayName,
  getRyczaltSettlementPeriod,
} from '../deadlines';

describe('Terminy podatkowe — art. 12 § 5 Ordynacji podatkowej', () => {
  it('poprawnie wyznacza datę Niedzieli Wielkanocnej i świąt ruchomych', () => {
    expect(getEasterSunday(2026)).toEqual({ month: 4, day: 5 });
    expect(getEasterSunday(2027)).toEqual({ month: 3, day: 28 });
    expect(getEasterSunday(2028)).toEqual({ month: 4, day: 16 });

    expect(getPolishHolidayName(2026, 4, 6)).toBe('Poniedziałek Wielkanocny');
    expect(getPolishHolidayName(2027, 5, 27)).toBe('Boże Ciało');
    expect(getPolishHolidayName(2026, 12, 24)).toBe('Wigilia Bożego Narodzenia');
    expect(getPolishHolidayName(2028, 5, 1)).toBe('Święto Pracy');
    expect(getPolishHolidayName(2027, 1, 20)).toBeNull();
  });

  it('przesuwa niedzielę 20.12.2026 na poniedziałek 21.12.2026', () => {
    const adjusted = adjustDeadlineArt12(new Date(2026, 11, 20));
    expect(adjusted.nominalDate).toBe('2026-12-20');
    expect(adjusted.adjustedDate).toBe('2026-12-21');
    expect(adjusted.wasShifted).toBe(true);
    expect(adjusted.shiftReasons).toEqual(['niedziela']);
    expect(adjusted.shiftSummary).toContain('art. 12 § 5 OP');
  });

  it('w poniedziałek 21.12.2026 nadal pokazuje bieżący przesunięty termin (nie przeskakuje do stycznia)', () => {
    const info = getNext20thDeadlineInfo(new Date(2026, 11, 21), 'MONTHLY');
    expect(info.deadlineDate).toBe('2026-12-21');
    expect(info.nominalDate).toBe('2026-12-20');
    expect(info.daysLeft).toBe(0);
    expect(info.label).toBe('Termin mija dzisiaj!');
    expect(info.wasShifted).toBe(true);
  });

  it('przesuwa sobotę 20.02.2027 na poniedziałek 22.02.2027', () => {
    const adjusted = adjustDeadlineArt12(new Date(2027, 1, 20));
    expect(adjusted.adjustedDate).toBe('2027-02-22');
    expect(adjusted.wasShifted).toBe(true);
    expect(adjusted.shiftReasons).toEqual(['sobota', 'niedziela']);
  });

  it('przesuwa 30.04.2028 (niedziela) + 01.05.2028 (Święto Pracy) na wtorek 02.05.2028', () => {
    const adjusted = adjustDeadlineArt12(new Date(2028, 3, 30));
    expect(adjusted.adjustedDate).toBe('2028-05-02');
    expect(adjusted.wasShifted).toBe(true);
    expect(adjusted.shiftReasons).toEqual(['niedziela', 'Święto Pracy']);
  });

  it('nie przesuwa zwykłego dnia roboczego (środa 20.01.2027)', () => {
    const info = getNext20thDeadlineInfo(new Date(2027, 0, 10), 'MONTHLY');
    expect(info.deadlineDate).toBe('2027-01-20');
    expect(info.wasShifted).toBe(false);
    expect(info.shiftSummary).toBeNull();
    expect(info.daysLeft).toBe(10);
  });

  it('dla ryczałtu kwartalnego zwraca także termin zapłaty kwartalnej po art. 12 § 5 OP', () => {
    const info = getNext20thDeadlineInfo(new Date(2027, 1, 10), 'QUARTERLY');
    // Najbliższy miesięczny termin ewidencji: 20.02.2027 (sobota) -> 22.02.2027
    expect(info.deadlineDate).toBe('2027-02-22');
    // Najbliższy kwartalny termin zapłaty: 20.04.2027 (wtorek)
    expect(info.quarterlyTaxDeadlineDate).toBe('2027-04-20');
  });

  it('wyznacza Listopad 2026 dla dat 20–21 grudnia 2026 (termin przesunięty z niedzieli na 21.12)', () => {
    const p20 = getRyczaltSettlementPeriod(new Date(2026, 11, 20), 'MONTHLY');
    expect(p20.label).toBe('Listopad 2026');
    expect(p20.dateFrom).toBe('2026-11-01');
    expect(p20.dateTo).toBe('2026-11-30');
    expect(p20.paymentDeadlineDate).toBe('2026-12-21');
    expect(p20.monthsCount).toBe(1);

    const p21 = getRyczaltSettlementPeriod(new Date(2026, 11, 21), 'MONTHLY');
    expect(p21.label).toBe('Listopad 2026');
    expect(p21.paymentDeadlineDate).toBe('2026-12-21');
  });

  it('obsługuje wyjątek grudnia (rozliczany do 20 stycznia następnego roku)', () => {
    const pDec22 = getRyczaltSettlementPeriod(new Date(2026, 11, 22), 'MONTHLY');
    expect(pDec22.label).toBe('Grudzień 2026');
    expect(pDec22.dateFrom).toBe('2026-12-01');
    expect(pDec22.dateTo).toBe('2026-12-31');
    expect(pDec22.paymentDeadlineDate).toBe('2027-01-20');

    const pJan15 = getRyczaltSettlementPeriod(new Date(2027, 0, 15), 'MONTHLY');
    expect(pJan15.label).toBe('Grudzień 2026');
    expect(pJan15.dateFrom).toBe('2026-12-01');
    expect(pJan15.dateTo).toBe('2026-12-31');
    expect(pJan15.paymentDeadlineDate).toBe('2027-01-20');
  });

  it('po 20 stycznia przechodzi na Styczeń 2027 z terminem 22.02.2027 (art. 12 § 5 OP)', () => {
    const p = getRyczaltSettlementPeriod(new Date(2027, 0, 21), 'MONTHLY');
    expect(p.label).toBe('Styczeń 2027');
    expect(p.dateFrom).toBe('2027-01-01');
    expect(p.dateTo).toBe('2027-01-31');
    expect(p.paymentDeadlineDate).toBe('2027-02-22');
  });

  it('poprawnie wyznacza kwartał rozliczeniowy dla ryczałtu kwartalnego', () => {
    const q4 = getRyczaltSettlementPeriod(new Date(2027, 0, 10), 'QUARTERLY');
    expect(q4.label).toBe('IV kwartał 2026');
    expect(q4.dateFrom).toBe('2026-10-01');
    expect(q4.dateTo).toBe('2026-12-31');
    expect(q4.monthsCount).toBe(3);
    expect(q4.paymentDeadlineDate).toBe('2027-01-20');

    const q1 = getRyczaltSettlementPeriod(new Date(2027, 1, 10), 'QUARTERLY');
    expect(q1.label).toBe('I kwartał 2027');
    expect(q1.dateFrom).toBe('2027-01-01');
    expect(q1.dateTo).toBe('2027-03-31');
    expect(q1.monthsCount).toBe(3);
    expect(q1.paymentDeadlineDate).toBe('2027-04-20');
  });
});
