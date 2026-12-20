import { describe, expect, it, vi } from 'vitest';
import {
  convertForeignToPlnGrosze,
  fetchNbpMidRateBeforeDate,
  getPreviousPolishBusinessDay,
  parseNbpRateScaled,
} from '../nbp';

describe('Moduł kursów NBP i deterministycznego przeliczania walut (BigInt)', () => {
  it('cofa datę kursu przez weekend (poniedziałek → piątek)', () => {
    // 2027-01-18 to poniedziałek -> ostatni dzień roboczy to piątek 2027-01-15
    expect(getPreviousPolishBusinessDay('2027-01-18')).toBe('2027-01-15');
    // 2027-01-17 (niedziela) -> piątek 2027-01-15
    expect(getPreviousPolishBusinessDay('2027-01-17')).toBe('2027-01-15');
    // 2027-01-16 (sobota) -> piątek 2027-01-15
    expect(getPreviousPolishBusinessDay('2027-01-16')).toBe('2027-01-15');
  });

  it('cofa datę kursu przez święta (Wielkanoc oraz Wigilia i Boże Narodzenie)', () => {
    // W 2027 r. Wielkanoc przypada 28.03, Poniedziałek Wielkanocny 29.03
    // Wtorek 2027-03-30 -> ostatni dzień roboczy to piątek 2027-03-26
    expect(getPreviousPolishBusinessDay('2027-03-30')).toBe('2027-03-26');

    // W 2027 r. 24.12 (pt, Wigilia wolna), 25.12 (sb), 26.12 (nd)
    // Poniedziałek 2027-12-27 -> czwartek 2027-12-23
    expect(getPreviousPolishBusinessDay('2027-12-27')).toBe('2027-12-23');
  });

  it('parsuje kurs NBP i przelicza kwoty na PLN wyłącznie w BigInt (half-up, bez floatów)', () => {
    const parsed = parseNbpRateScaled('4,2855');
    expect(parsed).not.toBeNull();
    expect(parsed?.normalizedText).toBe('4.2855');

    // 1 000,00 EUR * 4,2855 = 4 285,50 PLN (428550 gr)
    expect(convertForeignToPlnGrosze(100_000, '4,2855')).toBe(428_550);

    // Zaokrąglenie half-up: 100,00 EUR * 4,28555 = 428,555 PLN -> 428,56 PLN (42856 gr)
    expect(convertForeignToPlnGrosze(10_000, '4,28555')).toBe(42_856);

    // Korekta ujemna: -250,00 EUR * 4,2000 = -1 050,00 PLN (-105000 gr)
    expect(convertForeignToPlnGrosze(-25_000, '4,2000')).toBe(-105_000);

    // Nieprawidłowy kurs
    expect(convertForeignToPlnGrosze(10_000, '0')).toBeNull();
    expect(convertForeignToPlnGrosze(10_000, 'abc')).toBeNull();
  });

  it('pobiera średni kurs z API NBP i wybiera ostatnią tabelę opublikowaną przed K_3', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        table: 'A',
        code: 'EUR',
        rates: [
          { no: '010/A/NBP/2027', effectiveDate: '2027-01-14', mid: 4.251 },
          { no: '011/A/NBP/2027', effectiveDate: '2027-01-15', mid: 4.2855 },
          // Ewentualny wpis z datą równą K_3 nie może zostać wybrany!
          { no: '012/A/NBP/2027', effectiveDate: '2027-01-18', mid: 4.3999 },
        ],
      }),
    } as Response);

    const res = await fetchNbpMidRateBeforeDate('EUR', '2027-01-18', mockFetch);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.code).toBe('EUR');
    expect(res.rate).toBe(4.2855);
    expect(res.rateText).toBe('4,2855');
    expect(res.tableNumber).toBe('011/A/NBP/2027');
    expect(res.effectiveDate).toBe('2027-01-15');
    expect(res.targetBusinessDay).toBe('2027-01-15');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/rates/a/EUR/2027-01-05/2027-01-15/?format=json'),
      expect.any(Object),
    );
  });

  it('zwraca czytelny błąd po polsku przy HTTP 404 (np. data przyszła)', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    } as Response);

    const res = await fetchNbpMidRateBeforeDate('USD', '2027-12-20', mockFetch);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain('NBP nie opublikował jeszcze kursu USD');
  });

  it('zwraca czytelny błąd po polsku przy braku sieci (tryb offline)', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('NetworkError'));

    const res = await fetchNbpMidRateBeforeDate('GBP', '2027-01-18', mockFetch);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain('Nie udało się połączyć z API NBP');
  });
});
