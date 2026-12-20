import { describe, expect, it } from 'vitest';
import type { RevenueEntry } from '../types';
import {
  isValidKsefNumber,
  isValidPolishNip,
  looksLikePesel,
  validateEntry,
} from '../validators';

function makeEntry(overrides: Partial<RevenueEntry> = {}): RevenueEntry {
  return {
    id: 'test-1',
    lp: 1,
    entryDate: '2027-01-10',
    revenueDate: '2027-01-08',
    documentNumber: 'FV/01/2027',
    documentType: 'INVOICE_KSEF',
    ksefNumber: '5261040828-20270108-A1B2C3-D4E5F6-01',
    contractorCountryCode: 'PL',
    contractorTaxId: '7740001454',
    lines: [{ rate: '5.5', amountGrosze: 100_000 }],
    status: 'ACTIVE',
    createdAt: '2027-01-10T10:00:00Z',
    updatedAt: '2027-01-10T10:00:00Z',
    ...overrides,
  };
}

describe('Walidatory i strażniki podatkowe', () => {
  it('poprawnie weryfikuje polski NIP z sumą kontrolną', () => {
    expect(isValidPolishNip('5261040828')).toBe(true);
    expect(isValidPolishNip('526-104-08-28')).toBe(true);
    expect(isValidPolishNip('7740001454')).toBe(true);
    expect(isValidPolishNip('1234567890')).toBe(false);
    expect(isValidPolishNip('0000000000')).toBe(false);
    expect(isValidPolishNip('12345678901')).toBe(false);
  });

  it('wykrywa i blokuje wpisanie 11-cyfrowego PESEL-u w pole K_7', () => {
    expect(looksLikePesel('85051012345')).toBe(true);
    expect(looksLikePesel('5261040828')).toBe(false);

    const entry = makeEntry({ contractorTaxId: '85051012345' });
    const issues = validateEntry(entry);
    expect(issues.some((i) => i.severity === 'error' && /PESEL/.test(i.message))).toBe(
      true,
    );
  });

  it('waliduje numer KSeF zgodnie ze wzorcem TNumerKSeF z XSD', () => {
    expect(isValidKsefNumber('5261040828-20270108-A1B2C3-D4E5F6-01')).toBe(true);
    expect(isValidKsefNumber('5261040828-20270108-A1B2C3D4E5F6-01')).toBe(true);
    expect(isValidKsefNumber('M123456789-20270108-A1B2C3-D4E5F6-AA')).toBe(true);
    expect(isValidKsefNumber('niepoprawny-ksef')).toBe(false);
  });

  it('blokuje pola K_5, K_6 i K_7 dla raportów z kasy fiskalnej i dowodów wewnętrznych', () => {
    const fiscalWithNip = makeEntry({
      documentType: 'FISCAL_REPORT',
      ksefNumber: undefined,
      contractorCountryCode: 'PL',
      contractorTaxId: '7740001454',
    });
    expect(validateEntry(fiscalWithNip).some((i) => i.severity === 'error')).toBe(true);

    const internalWithKsef = makeEntry({
      documentType: 'INTERNAL_DOC',
      ksefNumber: '5261040828-20270108-A1B2C3-D4E5F6-01',
      contractorCountryCode: undefined,
      contractorTaxId: undefined,
    });
    expect(validateEntry(internalWithKsef).some((i) => i.severity === 'error')).toBe(true);

    const cleanInternal = makeEntry({
      documentType: 'INTERNAL_DOC',
      ksefNumber: undefined,
      contractorCountryCode: undefined,
      contractorTaxId: undefined,
    });
    expect(validateEntry(cleanInternal)).toHaveLength(0);
  });

  it('wykrywa duplikat numeru dowodu wśród aktywnych wpisów', () => {
    const e1 = makeEntry({ id: 'a', lp: 1, documentNumber: 'FV/01/2027' });
    const e2 = makeEntry({ id: 'b', lp: 2, documentNumber: 'FV/01/2027' });
    const issues = validateEntry(e2, [e1, e2]);
    expect(issues.some((i) => i.severity === 'warning' && /duplikat/i.test(i.message))).toBe(
      true,
    );
  });

  it('ostrzega przed brakiem numeru KSeF dla faktury KSeF', () => {
    const entry = makeEntry({ ksefNumber: undefined });
    const issues = validateEntry(entry);
    expect(issues.some((i) => i.severity === 'warning' && /KSeF/i.test(i.message))).toBe(
      true,
    );
  });
});
