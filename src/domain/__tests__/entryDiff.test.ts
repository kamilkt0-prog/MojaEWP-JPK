import { describe, expect, it } from 'vitest';
import { describeRevenueEntryChanges } from '../entryDiff';
import type { RevenueEntry } from '../types';

function makeEntry(overrides: Partial<RevenueEntry> = {}): RevenueEntry {
  return {
    id: 'e-1',
    lp: 1,
    entryDate: '2027-01-10',
    revenueDate: '2027-01-08',
    documentNumber: 'FV/01/2027',
    documentType: 'INVOICE_KSEF',
    ksefNumber: '5261040828-20270108-A1B2C3-D4E5F6-01',
    contractorCountryCode: 'PL',
    contractorTaxId: '7740001454',
    contractorName: 'Bud-Instal Sp. z o.o.',
    lines: [{ rate: '5.5', amountGrosze: 100_000 }],
    notes: 'Usługa budowlana',
    status: 'ACTIVE',
    createdAt: '2027-01-10T10:00:00.000Z',
    updatedAt: '2027-01-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('Porównywarka zmian wpisu (describeRevenueEntryChanges)', () => {
  it('zwraca pustą listę, gdy nie zmieniono żadnych wartości', () => {
    const base = makeEntry();
    const copy = makeEntry();
    expect(describeRevenueEntryChanges(base, copy)).toEqual([]);
  });

  it('wykrywa zmianę kwoty, daty K_3, numeru dowodu K_4, KSeF K_5 i NIP K_7', () => {
    const before = makeEntry();
    const after = makeEntry({
      documentNumber: 'FV/01A/2027',
      revenueDate: '2027-01-09',
      ksefNumber: '5261040828-20270109-112233-445566-02',
      contractorTaxId: '5261040828',
      lines: [{ rate: '5.5', amountGrosze: 125_050 }],
    });

    const changes = describeRevenueEntryChanges(before, after);
    expect(changes.some((c) => c.includes('Nr dowodu (K_4)'))).toBe(true);
    expect(changes.some((c) => c.includes('Data przychodu (K_3)'))).toBe(true);
    expect(changes.some((c) => c.includes('Numer KSeF (K_5)'))).toBe(true);
    expect(changes.some((c) => c.includes('NIP kontrahenta (K_7)'))).toBe(true);
    expect(changes.some((c) => c.includes('Kwota łącznie'))).toBe(true);
  });

  it('wykrywa zmianę stawki i rozbicie na 2 stawki nawet przy tej samej sumie końcowej', () => {
    const before = makeEntry({ lines: [{ rate: '5.5', amountGrosze: 100_000 }] });
    const afterSameSum = makeEntry({
      lines: [
        { rate: '5.5', amountGrosze: 60_000 },
        { rate: '8.5', amountGrosze: 40_000 },
      ],
    });

    const changes = describeRevenueEntryChanges(before, afterSameSum);
    expect(changes.some((c) => c.includes('Kwota łącznie'))).toBe(false);
    expect(changes.some((c) => c.includes('Pozycje / stawki'))).toBe(true);
  });

  it('wykrywa zmianę Lp. (K_1) oraz statusu Aktywny ↔ Anulowany', () => {
    const before = makeEntry({ lp: 1, status: 'ACTIVE' });
    const after = makeEntry({ lp: 5, status: 'CANCELLED' });

    const changes = describeRevenueEntryChanges(before, after);
    expect(changes).toContain('Lp. (K_1): 1 → 5');
    expect(changes).toContain('Status: Aktywny → Anulowany');
  });
});
