import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ETD_NAMESPACE,
  generateJpkEwpXml,
  JPK_TARGET_NAMESPACE,
  KUS_NAMESPACE,
} from '../jpkXmlGenerator';
import { DEFAULT_SETTINGS, SAMPLE_ENTRIES } from '../sampleData';
import type { AppSettings, JpkCelZlozenia, RevenueEntry } from '../types';
import { validateXmlAgainstJpkEwpXsd } from './xsdSchemaVerifier';

describe('Generator XML JPK_EWP(4) v1-0 — silnik obliczeniowy i pełna zgodność z XSD', () => {
  const fixedDate = new Date('2028-04-10T10:15:00Z');

  it('1. potwierdza zgodność stałych z oficjalnym XSD i waliduje dane przykładowe', () => {
    const xsdPath = resolve(process.cwd(), 'Struktura_Schemat_JPK_EWP(4)_v1-0.xsd');
    const xsdContent = readFileSync(xsdPath, 'utf-8');
    expect(xsdContent).toContain(`targetNamespace="${JPK_TARGET_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:etd="${ETD_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:kus="${KUS_NAMESPACE}"`);
    expect(xsdContent).toContain('fixed="JPK_EWP (4)"');
    expect(xsdContent).toContain('fixed="1-0"');
    expect(xsdContent).toContain('fixed="Podatnik"');

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
    expect(result.rowCount).toBe(7);
    expect(result.totalRevenueGrosze).toBe(4_169_108);
    expect(result.totalRevenueFormatted).toBe('41691.08');
  });

  it('2. liczy sumy kontrolne EWPCtrl w groszach bez błędów zaokrągleń (100 × 0,11 zł + groszowe końcówki)', () => {
    const entries: RevenueEntry[] = Array.from({ length: 100 }, (_, i) => ({
      id: `g-${i}`,
      lp: i + 1,
      entryDate: '2027-03-01',
      revenueDate: '2027-03-01',
      documentNumber: `FV/GR/${i + 1}/2027`,
      documentType: 'INVOICE_NON_KSEF',
      lines: [{ rate: '5.5', amountGrosze: 11 }], // 0,11 zł
      status: 'ACTIVE',
      createdAt: '2027-03-01T10:00:00Z',
      updatedAt: '2027-03-01T10:00:00Z',
    }));
    entries.push(
      {
        id: 'g-extra-1',
        lp: 101,
        entryDate: '2027-03-02',
        revenueDate: '2027-03-02',
        documentNumber: 'FV/GR/101/2027',
        documentType: 'INVOICE_NON_KSEF',
        lines: [{ rate: '8.5', amountGrosze: 12_345 }], // 123,45 zł
        status: 'ACTIVE',
        createdAt: '2027-03-02T10:00:00Z',
        updatedAt: '2027-03-02T10:00:00Z',
      },
      {
        id: 'g-extra-2',
        lp: 102,
        entryDate: '2027-03-03',
        revenueDate: '2027-03-03',
        documentNumber: 'FV/GR/102/2027',
        documentType: 'INVOICE_NON_KSEF',
        lines: [
          { rate: '3', amountGrosze: 7 }, // 0,07 zł
          { rate: '12', amountGrosze: 3 }, // 0,03 zł
        ],
        status: 'ACTIVE',
        createdAt: '2027-03-03T10:00:00Z',
        updatedAt: '2027-03-03T10:00:00Z',
      },
    );

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries,
      dateFrom: '2027-03-01',
      dateTo: '2027-03-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // 100 * 11 + 12345 + 7 + 3 = 1100 + 12355 = 13455 gr = 134.55 PLN
    expect(result.rowCount).toBe(103);
    expect(result.totalRevenueGrosze).toBe(13_455);
    expect(result.totalRevenueFormatted).toBe('134.55');
    expect(result.xml).toContain('<LiczbaWierszy>103</LiczbaWierszy>');
    expect(result.xml).toContain('<SumaPrzychodow>134.55</SumaPrzychodow>');

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
  });

  it('3. automatycznie rozwija fakturę dwustawkową i trójstawkową na osobne węzły EWPWiersz (wytyczne MF marzec 2026)', () => {
    const dualRate: RevenueEntry = {
      id: 'dual-1',
      lp: 1,
      entryDate: '2027-05-10',
      revenueDate: '2027-05-08',
      documentNumber: 'FV/2ST/2027',
      documentType: 'INVOICE_KSEF',
      ksefNumber: '5261040828-20270508-A1B2C3-D4E5F6-01',
      contractorCountryCode: 'PL',
      contractorTaxId: '7740001454',
      lines: [
        { rate: '5.5', amountGrosze: 840_050 },
        { rate: '8.5', amountGrosze: 215_025 },
      ],
      notes: 'Usługa budowlana + najem',
      status: 'ACTIVE',
      createdAt: '2027-05-10T10:00:00Z',
      updatedAt: '2027-05-10T10:00:00Z',
    };
    const tripleRate: RevenueEntry = {
      id: 'triple-1',
      lp: 2,
      entryDate: '2027-05-12',
      revenueDate: '2027-05-11',
      documentNumber: 'FV/3ST/2027',
      documentType: 'INVOICE_KSEF',
      ksefNumber: '5261040828-20270511-112233-445566-02',
      contractorCountryCode: 'PL',
      contractorTaxId: '7740001454',
      lines: [
        { rate: '17', amountGrosze: 100_000 },
        { rate: '12.5', amountGrosze: 200_000 },
        { rate: '3', amountGrosze: 300_000 },
      ],
      notes: 'Pozycje mieszane',
      status: 'ACTIVE',
      createdAt: '2027-05-12T10:00:00Z',
      updatedAt: '2027-05-12T10:00:00Z',
    };

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [dualRate, tripleRate],
      dateFrom: '2027-05-01',
      dateTo: '2027-05-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // 2 + 3 = 5 węzłów EWPWiersz
    expect(result.rowCount).toBe(5);
    expect(result.rows.filter((r) => r.k4 === 'FV/2ST/2027')).toHaveLength(2);
    expect(result.rows.filter((r) => r.k4 === 'FV/3ST/2027')).toHaveLength(3);
    // Sprawdzenie powielenia K_1–K_7 i K_10
    expect(result.xml.match(/<K_5>5261040828-20270508-A1B2C3-D4E5F6-01<\/K_5>/g)).toHaveLength(2);
    expect(result.xml.match(/<K_10>Usługa budowlana \+ najem<\/K_10>/g)).toHaveLength(2);
    expect(result.xml.match(/<K_10>Pozycje mieszane<\/K_10>/g)).toHaveLength(3);
    expect(result.totalRevenueFormatted).toBe('16550.75');

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
  });

  it('4. obsługuje fakturę korygującą na minus (ujemne K_8 zmniejsza SumaPrzychodow)', () => {
    const entries: RevenueEntry[] = [
      {
        id: 'sale-1',
        lp: 1,
        entryDate: '2027-04-02',
        revenueDate: '2027-04-01',
        documentNumber: 'FV/10/2027',
        documentType: 'INVOICE_KSEF',
        ksefNumber: '5261040828-20270401-AABBCC-DDEEFF-01',
        contractorCountryCode: 'PL',
        contractorTaxId: '7740001454',
        lines: [{ rate: '5.5', amountGrosze: 1_000_000 }], // 10 000,00 zł
        status: 'ACTIVE',
        createdAt: '2027-04-02T10:00:00Z',
        updatedAt: '2027-04-02T10:00:00Z',
      },
      {
        id: 'corr-1',
        lp: 2,
        entryDate: '2027-04-15',
        revenueDate: '2027-04-15',
        documentNumber: 'FK/01/2027',
        documentType: 'CORRECTION',
        ksefNumber: '5261040828-20270415-112233-AABBCC-02',
        contractorCountryCode: 'PL',
        contractorTaxId: '7740001454',
        lines: [{ rate: '5.5', amountGrosze: -45_000 }], // -450,00 zł
        notes: 'Rabat posprzedażowy do FV/10/2027',
        status: 'ACTIVE',
        createdAt: '2027-04-15T10:00:00Z',
        updatedAt: '2027-04-15T10:00:00Z',
      },
    ];

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries,
      dateFrom: '2027-04-01',
      dateTo: '2027-04-30',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.rowCount).toBe(2);
    expect(result.totalRevenueGrosze).toBe(955_000);
    expect(result.totalRevenueFormatted).toBe('9550.00');
    expect(result.xml).toContain('<K_8>-450.00</K_8>');
    expect(result.xml).toContain('<SumaPrzychodow>9550.00</SumaPrzychodow>');

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
  });

  it('5. pomija wpisy anulowane oraz linie zerowe (żadnych wierszy K_8 = 0.00)', () => {
    const entries: RevenueEntry[] = [
      {
        id: 'cancel-1',
        lp: 1,
        entryDate: '2027-02-01',
        revenueDate: '2027-02-01',
        documentNumber: 'FV/ANUL/2027',
        documentType: 'INVOICE_KSEF',
        lines: [{ rate: '5.5', amountGrosze: 500_000 }],
        status: 'CANCELLED',
        createdAt: '2027-02-01T10:00:00Z',
        updatedAt: '2027-02-01T11:00:00Z',
      },
      {
        id: 'zero-line',
        lp: 2,
        entryDate: '2027-02-02',
        revenueDate: '2027-02-02',
        documentNumber: 'FV/MIX-ZERO/2027',
        documentType: 'INVOICE_NON_KSEF',
        lines: [
          { rate: '5.5', amountGrosze: 0 },
          { rate: '3', amountGrosze: 10_000 },
        ],
        status: 'ACTIVE',
        createdAt: '2027-02-02T10:00:00Z',
        updatedAt: '2027-02-02T10:00:00Z',
      },
    ];

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries,
      dateFrom: '2027-02-01',
      dateTo: '2027-02-28',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.rowCount).toBe(1);
    expect(result.xml).not.toContain('FV/ANUL/2027');
    expect(result.xml).not.toContain('<K_8>0.00</K_8>');
    expect(result.xml).toContain('<K_8>100.00</K_8>');

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
  });

  it('6. raport z kasy i dowód wewnętrzny nie mają K_5–K_7, a próba ich wpisania blokuje eksport', () => {
    const cleanFiscal: RevenueEntry = {
      id: 'f-clean',
      lp: 1,
      entryDate: '2027-03-01',
      revenueDate: '2027-03-01',
      documentNumber: 'RO/03/2027',
      documentType: 'FISCAL_REPORT',
      lines: [{ rate: '5.5', amountGrosze: 25_000 }],
      status: 'ACTIVE',
      createdAt: '2027-03-01T10:00:00Z',
      updatedAt: '2027-03-01T10:00:00Z',
    };
    const cleanInternal: RevenueEntry = {
      id: 'dw-clean',
      lp: 2,
      entryDate: '2027-03-05',
      revenueDate: '2027-03-05',
      documentNumber: 'DW/01/2027',
      documentType: 'INTERNAL_DOC',
      lines: [{ rate: '3', amountGrosze: 45_000 }],
      status: 'ACTIVE',
      createdAt: '2027-03-05T10:00:00Z',
      updatedAt: '2027-03-05T10:00:00Z',
    };

    const okRes = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [cleanFiscal, cleanInternal],
      dateFrom: '2027-03-01',
      dateTo: '2027-03-31',
      celZlozenia: '0',
      generatedAt: fixedDate,
    });
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) return;
    expect(okRes.xml).not.toContain('<K_5>');
    expect(okRes.xml).not.toContain('<K_6>');
    expect(okRes.xml).not.toContain('<K_7>');
    expect(validateXmlAgainstJpkEwpXsd(okRes.xml).valid).toBe(true);

    // Próba wpisania NIP do raportu z kasy — twarda blokada
    const fiscalWithNip: RevenueEntry = {
      ...cleanFiscal,
      id: 'f-bad',
      contractorCountryCode: 'PL',
      contractorTaxId: '7740001454',
    };
    const blockedFiscal = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [fiscalWithNip],
      dateFrom: '2027-03-01',
      dateTo: '2027-03-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(blockedFiscal.ok).toBe(false);

    // Próba wpisania KSeF do dowodu wewnętrznego — twarda blokada
    const internalWithKsef: RevenueEntry = {
      ...cleanInternal,
      id: 'dw-bad',
      ksefNumber: '5261040828-20270305-A1B2C3-D4E5F6-01',
    };
    const blockedDw = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [internalWithKsef],
      dateFrom: '2027-03-01',
      dateTo: '2027-03-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(blockedDw.ok).toBe(false);
  });

  it('7. blokuje błędny NIP podatnika, PESEL w K_7, zły KSeF, nieznany kod kraju i błędny kod US', () => {
    const validEntry = SAMPLE_ENTRIES[0]!;

    // Zły NIP podatnika
    const badNip = generateJpkEwpXml({
      settings: { ...DEFAULT_SETTINGS, nip: '1234567890' },
      entries: [validEntry],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badNip.ok).toBe(false);

    // Zły kod urzędu skarbowego
    const badOffice = generateJpkEwpXml({
      settings: { ...DEFAULT_SETTINGS, taxOfficeCode: '9999' },
      entries: [validEntry],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badOffice.ok).toBe(false);

    // PESEL (11 cyfr) w K_7
    const peselEntry: RevenueEntry = {
      ...validEntry,
      contractorTaxId: '85051012345',
    };
    const badPesel = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [peselEntry],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badPesel.ok).toBe(false);

    // Zły numer KSeF
    const badKsef = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [{ ...validEntry, ksefNumber: 'ZLY-NUMER-KSEF' }],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badKsef.ok).toBe(false);

    // Nieznany kod kraju K_6
    const badCountry = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [{ ...validEntry, contractorCountryCode: 'ZZ' }],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badCountry.ok).toBe(false);
  });

  it('8. stosuje poprawne prefiksy dla OsobaFizyczna vs OsobaNiefizyczna oraz warunkowe Kasowy_PIT', () => {
    const entry = SAMPLE_ENTRIES[0]!;

    const fiz = generateJpkEwpXml({
      settings: { ...DEFAULT_SETTINGS, entityType: 'OSOBA_FIZYCZNA' },
      entries: [entry],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(fiz.ok).toBe(true);
    if (!fiz.ok) return;
    expect(fiz.xml).toContain('<etd:NIP>5261040828</etd:NIP>');
    expect(fiz.xml).toContain('<etd:ImiePierwsze>Jan</etd:ImiePierwsze>');
    expect(fiz.xml).toContain('<Email>biuro@moja-firma.pl</Email>');
    expect(fiz.xml).not.toContain('<etd:Email>');
    expect(fiz.xml).not.toContain('<Kasowy_PIT>');
    expect(validateXmlAgainstJpkEwpXsd(fiz.xml).errors).toEqual([]);

    const niefizSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      entityType: 'OSOBA_NIEFIZYCZNA',
      fullName: 'Kowalski & Nowak s.c.',
      modules: { ...DEFAULT_SETTINGS.modules, kasowyPit: true },
    };
    const niefiz = generateJpkEwpXml({
      settings: niefizSettings,
      entries: [entry],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '2',
      generatedAt: fixedDate,
    });
    expect(niefiz.ok).toBe(true);
    if (!niefiz.ok) return;
    expect(niefiz.xml).toContain('<NIP>5261040828</NIP>');
    expect(niefiz.xml).not.toContain('<etd:NIP>');
    expect(niefiz.xml).toContain('<PelnaNazwa>Kowalski &amp; Nowak s.c.</PelnaNazwa>');
    expect(niefiz.xml).toContain('<Kasowy_PIT>1</Kasowy_PIT>');
    expect(validateXmlAgainstJpkEwpXsd(niefiz.xml).errors).toEqual([]);
  });

  it('9. obsługuje cele złożenia 0/1/2, filtruje po dacie K_3 i odrzuca błędny cel lub zakres dat', () => {
    for (const cel of ['0', '1', '2'] as const) {
      const res = generateJpkEwpXml({
        settings: DEFAULT_SETTINGS,
        entries: SAMPLE_ENTRIES,
        dateFrom: '2027-01-01',
        dateTo: '2027-01-31',
        celZlozenia: cel,
        generatedAt: fixedDate,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.xml).toContain(`<CelZlozenia>${cel}</CelZlozenia>`);
      expect(res.rows.every((r) => r.k3 >= '2027-01-01' && r.k3 <= '2027-01-31')).toBe(true);
      expect(validateXmlAgainstJpkEwpXsd(res.xml).errors).toEqual([]);
    }

    const badCel = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '9' as unknown as JpkCelZlozenia,
      generatedAt: fixedDate,
    });
    expect(badCel.ok).toBe(false);

    const invertedRange = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      dateFrom: '2027-12-31',
      dateTo: '2027-01-01',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(invertedRange.ok).toBe(false);
  });

  it('10. escapuje znaki specjalne XML, normalizuje xsd:token (nowe linie/spacje) i zachowuje UTF-8', () => {
    const entry: RevenueEntry = {
      id: 'esc-1',
      lp: 1,
      entryDate: '2027-04-01',
      revenueDate: '2027-04-01',
      documentNumber: '  FV  "1/A"\n& <B>\t\'C\'  ',
      documentType: 'INVOICE_NON_KSEF',
      lines: [{ rate: '5.5', amountGrosze: 50_000 }],
      notes: '  Zażółć   gęślą\njaźń — ĄĆĘŁŃÓŚŹŻ  ',
      status: 'ACTIVE',
      createdAt: '2027-04-01T10:00:00Z',
      updatedAt: '2027-04-01T10:00:00Z',
    };

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [entry],
      dateFrom: '2027-04-01',
      dateTo: '2027-04-30',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.xml).toContain(
      '<K_4>FV &quot;1/A&quot; &amp; &lt;B&gt; &apos;C&apos;</K_4>',
    );
    expect(result.xml).toContain('<K_10>Zażółć gęślą jaźń — ĄĆĘŁŃÓŚŹŻ</K_10>');

    const xsdCheck = validateXmlAgainstJpkEwpXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
  });

  it('11. blokuje eksport pustej ewidencji oraz wyłącznie anulowanych/zerowych wpisów (LiczbaWierszy > 0)', () => {
    const empty = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors[0]?.message).toContain('LiczbaWierszy > 0');
    }

    const onlyCancelledAndZero: RevenueEntry[] = [
      {
        ...SAMPLE_ENTRIES[0]!,
        id: 'only-cancel',
        status: 'CANCELLED',
      },
      {
        ...SAMPLE_ENTRIES[0]!,
        id: 'only-zero',
        lp: 2,
        lines: [{ rate: '5.5', amountGrosze: 0 }],
      },
    ];
    const noRows = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: onlyCancelledAndZero,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(noRows.ok).toBe(false);
  });

  it('12. test negatywny weryfikatora XSD: wykrywa zamienione pola, złą stawkę i błędne EWPCtrl', () => {
    const base = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [SAMPLE_ENTRIES[0]!],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(base.ok).toBe(true);
    if (!base.ok) return;

    // Zamieniona kolejność K_8 i K_9
    const swapped = base.xml.replace(
      /(<K_8>[^<]+<\/K_8>\n\s*)(<K_9>[^<]+<\/K_9>)/,
      '$2\n    $1',
    );
    expect(validateXmlAgainstJpkEwpXsd(swapped).valid).toBe(false);

    // Niedozwolona stawka 9%
    const badRate = base.xml.replace(/<K_9>[^<]+<\/K_9>/, '<K_9>9</K_9>');
    expect(validateXmlAgainstJpkEwpXsd(badRate).valid).toBe(false);

    // LiczbaWierszy = 0
    const zeroCtrl = base.xml.replace(
      '<LiczbaWierszy>1</LiczbaWierszy>',
      '<LiczbaWierszy>0</LiczbaWierszy>',
    );
    expect(validateXmlAgainstJpkEwpXsd(zeroCtrl).valid).toBe(false);

    // Zła suma kontrolna SumaPrzychodow (różnica 1 grosza!)
    const badSum = base.xml.replace(
      `<SumaPrzychodow>${base.totalRevenueFormatted}</SumaPrzychodow>`,
      '<SumaPrzychodow>12500.01</SumaPrzychodow>',
    );
    expect(validateXmlAgainstJpkEwpXsd(badSum).valid).toBe(false);
  });
});
