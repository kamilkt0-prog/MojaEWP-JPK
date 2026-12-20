import type {
  AppClockSettings,
  AppSettings,
  FixedAssetEntry,
  RevenueEntry,
  ZusDeductionSettings,
} from './types';

export const DEFAULT_ZUS_SETTINGS: ZusDeductionSettings = {
  enabled: false,
  socialMonthlyGrosze: 0,
  healthMonthlyGrosze: 0,
};

export const DEFAULT_CLOCK_SETTINGS: AppClockSettings = {
  mode: 'AUTO',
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
  clock: DEFAULT_CLOCK_SETTINGS,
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
    clock: {
      ...DEFAULT_CLOCK_SETTINGS,
      ...raw?.clock,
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

export const SAMPLE_FIXED_ASSETS: readonly FixedAssetEntry[] = [
  {
    id: 'st-demo-1',
    lp: 1,
    assetKind: 'ST',
    acquisitionDate: '2025-03-10',
    acceptanceDate: '2025-03-12',
    acceptanceDocumentNumber: 'OT/01/2025',
    acquisitionType: 'F',
    name: 'Samochód dostawczy Renault Master Furgon',
    kstSymbol: '742',
    depreciationRateBps: 2000, // 20,00%
    initialValueGrosze: 11_850_000, // 118 500,00 zł
    reclassification: '2',
    createdAt: '2025-03-12T08:00:00Z',
    updatedAt: '2025-03-12T08:00:00Z',
  },
  {
    id: 'st-demo-2',
    lp: 2,
    assetKind: 'ST',
    acquisitionDate: '2026-04-02',
    acceptanceDate: '2026-04-05',
    acceptanceDocumentNumber: 'OT/01/2026',
    acquisitionType: 'F',
    name: 'Zagęszczarka gruntu dwukierunkowa (ulepszona)',
    kstSymbol: '581',
    depreciationRateBps: 2000, // 20,00%
    initialValueGrosze: 1_840_000, // 18 400,00 zł
    updatedInitialValueGrosze: 2_120_000, // 21 200,00 zł po modernizacji
    reclassification: '2',
    createdAt: '2026-04-05T09:30:00Z',
    updatedAt: '2026-09-10T11:00:00Z',
  },
  {
    id: 'st-demo-3',
    lp: 3,
    assetKind: 'WNIP',
    acquisitionDate: '2026-06-18',
    acceptanceDate: '2026-06-20',
    acceptanceDocumentNumber: 'OT/02/2026',
    acquisitionType: 'F',
    name: 'Licencja bezterminowa oprogramowania CAD/BIM',
    depreciationRateBps: 5000, // 50,00%
    initialValueGrosze: 1_290_000, // 12 900,00 zł
    reclassification: '2',
    createdAt: '2026-06-20T12:00:00Z',
    updatedAt: '2026-06-20T12:00:00Z',
  },
  {
    id: 'st-demo-4',
    lp: 4,
    assetKind: 'ST',
    acquisitionDate: '2024-02-14',
    acceptanceDate: '2024-02-15',
    acceptanceDocumentNumber: 'OT/01/2024',
    acquisitionType: 'S',
    name: 'Młot wyburzeniowy hydrauliczny (sprzedany)',
    kstSymbol: '581',
    depreciationRateBps: 2000, // 20,00%
    initialValueGrosze: 650_000, // 6 500,00 zł
    disposal: {
      date: '2027-01-20',
      reason: 'S',
      documentNumber: 'FV/ZBYCIE/01/2027',
      ksefNumbers: ['5261040828-20270120-FEDCBA-654321-07'],
    },
    reclassification: '2',
    createdAt: '2024-02-15T08:00:00Z',
    updatedAt: '2027-01-20T14:00:00Z',
  },
];
