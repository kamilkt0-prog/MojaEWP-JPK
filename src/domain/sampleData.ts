import type { AppSettings, RevenueEntry, ZusDeductionSettings } from './types';

export const DEFAULT_ZUS_SETTINGS: ZusDeductionSettings = {
  enabled: false,
  socialMonthlyGrosze: 0,
  healthMonthlyGrosze: 0,
};

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  entityType: 'OSOBA_FIZYCZNA',
  nip: '5261040828', // Przykładowy NIP testowy z poprawną sumą kontrolną
  firstName: 'Jan',
  lastName: 'Kowalski',
  birthDate: '1985-05-10',
  fullName: 'Przykładowa Spółka Cywilna',
  email: 'biuro@moja-firma.pl',
  phone: '600123456',
  taxOfficeCode: '1435', // Pierwszy US Warszawa-Śródmieście
  settlementFrequency: 'MONTHLY',
  favoriteRates: ['5.5'],
  modules: {
    fiscalCashRegister: false,
    foreignCurrencies: false,
    kasowyPit: false,
  },
  zus: DEFAULT_ZUS_SETTINGS,
  onboardingCompleted: true,
  taxYear: 2027,
  isDemoData: true,
};

/**
 * Bezpiecznie uzupełnia brakujące pola w ustawieniach odczytanych z wcześniejszej
 * wersji lokalnej bazy IndexedDB (np. brakujące pole `zus`).
 */
export function normalizeSettings(raw?: Partial<AppSettings>): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    modules: {
      ...DEFAULT_SETTINGS.modules,
      ...raw?.modules,
    },
    zus: {
      ...DEFAULT_ZUS_SETTINGS,
      ...raw?.zus,
    },
  };
}

export const SAMPLE_ENTRIES: readonly RevenueEntry[] = [
  {
    id: 'demo-1',
    lp: 1,
    entryDate: '2027-01-08',
    revenueDate: '2027-01-05',
    documentNumber: 'FV/01/2027',
    documentType: 'INVOICE_KSEF',
    ksefNumber: '5261040828-20270105-A1B2C3-D4E5F6-01',
    contractorCountryCode: 'PL',
    contractorTaxId: '7740001454',
    contractorName: 'Bud-Instal Sp. z o.o.',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 1_250_000, // 12 500,00 zł
        description: 'Roboty budowlane i montażowe — etap I',
      },
    ],
    notes: 'Realizacja zlecenia nr 12/2027',
    status: 'ACTIVE',
    createdAt: '2027-01-08T09:15:00Z',
    updatedAt: '2027-01-08T09:15:00Z',
  },
  {
    id: 'demo-2',
    lp: 2,
    entryDate: '2027-01-12',
    revenueDate: '2027-01-12',
    documentNumber: 'FV/02/2027',
    documentType: 'INVOICE_KSEF',
    ksefNumber: '5261040828-20270112-112233-445566-02',
    contractorCountryCode: 'PL',
    contractorTaxId: '5250007738',
    contractorName: 'Renowa Dom s.c.',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 840_050, // 8 400,50 zł
        description: 'Usługa wykończeniowa (stawka 5,5%)',
      },
      {
        rate: '3',
        amountGrosze: 215_025, // 2 150,25 zł
        description: 'Sprzedaż materiałów handlowych (stawka 3%)',
      },
    ],
    notes: 'Faktura wielostawkowa (rozwijana na 2 wiersze w XML)',
    status: 'ACTIVE',
    createdAt: '2027-01-12T14:20:00Z',
    updatedAt: '2027-01-12T14:20:00Z',
  },
  {
    id: 'demo-3',
    lp: 3,
    entryDate: '2027-01-16',
    revenueDate: '2027-01-15',
    documentNumber: 'FV/03/2027/DE',
    documentType: 'INVOICE_NON_KSEF',
    contractorCountryCode: 'DE',
    contractorTaxId: 'DE123456789',
    contractorName: 'AlpenBau GmbH',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 1_500_000, // 15 000,00 zł
        description: 'Prace wykończeniowe — kontrakt zagraniczny',
      },
    ],
    status: 'ACTIVE',
    createdAt: '2027-01-16T10:05:00Z',
    updatedAt: '2027-01-16T10:05:00Z',
  },
  {
    id: 'demo-4',
    lp: 4,
    entryDate: '2027-01-18',
    revenueDate: '2027-01-18',
    documentNumber: 'FV/04/2027',
    documentType: 'INVOICE_NON_KSEF',
    contractorName: 'Anna Nowak (osoba prywatna)',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 320_000, // 3 200,00 zł
        description: 'Remont łazienki — bez NIP',
      },
    ],
    status: 'ACTIVE',
    createdAt: '2027-01-18T11:40:00Z',
    updatedAt: '2027-01-18T11:40:00Z',
  },
  {
    id: 'demo-5',
    lp: 5,
    entryDate: '2027-01-22',
    revenueDate: '2027-01-21',
    documentNumber: 'FK/01/2027',
    documentType: 'CORRECTION',
    ksefNumber: '5261040828-20270121-ABCDEF-123456-03',
    contractorCountryCode: 'PL',
    contractorTaxId: '7740001454',
    contractorName: 'Bud-Instal Sp. z o.o.',
    lines: [
      {
        rate: '5.5',
        amountGrosze: -45_000, // -450,00 zł
        description: 'Rabat jakościowy do FV/01/2027',
      },
    ],
    notes: 'Korekta zmniejszająca do FV/01/2027',
    status: 'ACTIVE',
    createdAt: '2027-01-22T08:30:00Z',
    updatedAt: '2027-01-22T08:30:00Z',
  },
  {
    id: 'demo-6',
    lp: 6,
    entryDate: '2027-01-27',
    revenueDate: '2027-01-27',
    documentNumber: 'DW/01/2027',
    documentType: 'INTERNAL_DOC',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 89_033, // 890,33 zł
        description: 'Drobna usługa bez faktury',
      },
    ],
    notes: 'Dowód wewnętrzny (K_5, K_6, K_7 puste)',
    status: 'ACTIVE',
    createdAt: '2027-01-27T16:10:00Z',
    updatedAt: '2027-01-27T16:10:00Z',
  },
  {
    id: 'demo-7',
    lp: 7,
    entryDate: '2027-01-29',
    revenueDate: '2027-01-29',
    documentNumber: 'FV/05/2027',
    documentType: 'INVOICE_NON_KSEF',
    contractorName: 'Klient anulowany (test)',
    lines: [
      {
        rate: '5.5',
        amountGrosze: 100_000, // 1 000,00 zł — NIE wchodzi do sum ani XML
        description: 'Faktura anulowana przed wydaniem',
      },
    ],
    notes: 'Anulowano — nie jest ujmowane w JPK_EWP(4)',
    status: 'CANCELLED',
    createdAt: '2027-01-29T09:00:00Z',
    updatedAt: '2027-01-29T10:00:00Z',
  },
];
