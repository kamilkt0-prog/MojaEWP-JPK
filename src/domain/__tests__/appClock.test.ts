import { describe, expect, it } from 'vitest';
import {
  formatLocalDateIso,
  formatLocalDateTimeInput,
  formatLocalTimeHm,
  formatPolishDateTime,
  parseLocalDateTimeInput,
  resolveAppNow,
} from '../appClock';

describe('Zegar aplikacji (tryb automatyczny z urządzenia i ręczny)', () => {
  const deviceDate = new Date(2026, 11, 20, 19, 18, 0, 0);

  it('w trybie AUTO zwraca bieżący czas urządzenia', () => {
    const result = resolveAppNow({ mode: 'AUTO' }, deviceDate);
    expect(result.getTime()).toBe(deviceDate.getTime());
    expect(resolveAppNow(undefined, deviceDate).getTime()).toBe(deviceDate.getTime());
  });

  it('w trybie MANUAL zwraca ręcznie ustawioną datę i godzinę', () => {
    const result = resolveAppNow(
      { mode: 'MANUAL', manualDateTime: '2027-02-15T09:45' },
      deviceDate,
    );
    expect(formatLocalDateIso(result)).toBe('2027-02-15');
    expect(formatLocalTimeHm(result)).toBe('09:45');
    expect(formatPolishDateTime(result)).toBe('15.02.2027, 09:45');
    expect(formatLocalDateTimeInput(result)).toBe('2027-02-15T09:45');
  });

  it('wraca do czasu urządzenia, gdy tryb MANUAL ma pustą lub błędną datę', () => {
    expect(
      resolveAppNow({ mode: 'MANUAL', manualDateTime: '' }, deviceDate).getTime(),
    ).toBe(deviceDate.getTime());
    expect(
      resolveAppNow(
        { mode: 'MANUAL', manualDateTime: '2027-02-31T10:00' },
        deviceDate,
      ).getTime(),
    ).toBe(deviceDate.getTime());
  });

  it('waliduje poprawność kalendarzową i zakres godzin w parseLocalDateTimeInput', () => {
    expect(parseLocalDateTimeInput('2027-02-28T23:59')).not.toBeNull();
    expect(parseLocalDateTimeInput('2028-02-29T12:00')).not.toBeNull(); // rok przestępny
    expect(parseLocalDateTimeInput('2027-02-29T12:00')).toBeNull();
    expect(parseLocalDateTimeInput('2027-13-01T10:00')).toBeNull();
    expect(parseLocalDateTimeInput('2027-01-10T25:00')).toBeNull();
    expect(parseLocalDateTimeInput('niepoprawne')).toBeNull();
  });
});
