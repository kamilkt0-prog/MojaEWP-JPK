import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateFixedAsset } from '../jpkStValidators';
import { generateJpkStXml, JPK_ST_TARGET_NAMESPACE } from '../jpkStXmlGenerator';
import { ETD_NAMESPACE, KUS_NAMESPACE } from '../jpkXmlGenerator';
import { DEFAULT_SETTINGS, SAMPLE_FIXED_ASSETS } from '../sampleData';
import type {
  AppSettings,
  AssetAcquisitionCode,
  AssetDisposalReasonCode,
  FixedAssetEntry,
  JpkCelZlozenia,
} from '../types';
import { KSEF_REGEX } from '../validators';
import { validateXmlAgainstJpkStXsd } from './xsdSchemaVerifier';

describe('Generator XML JPK_ST(1) v1-2 (węzeł EWP) — silnik obliczeniowy i pełna zgodność z XSD', () => {
  const fixedDate = new Date('2028-04-10T10:15:00Z');

  it('1. potwierdza zgodność stałych ze schematem JPK_ST(1)_v1-2.xsd i waliduje dane przykładowe', () => {
    const xsdPath = resolve(process.cwd(), 'Struktura_Schemat_JPK_ST(1)_v1-2.xsd');
    const xsdContent = readFileSync(xsdPath, 'utf-8');
    expect(xsdContent).toContain(`targetNamespace="${JPK_ST_TARGET_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:etd="${ETD_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:kus="${KUS_NAMESPACE}"`);
    expect(xsdContent).toContain('fixed="JPK_ST (1)"');
    expect(xsdContent).toContain('fixed="1-2"');
    expect(xsdContent).toContain('name="ZnacznikST"');
    expect(xsdContent).not.toContain('Kasowy_PIT');

    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const xsdCheck = validateXmlAgainstJpkStXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);
    expect(result.rowCount).toBe(4);
    expect(result.activeCount).toBe(3);
    expect(result.disposedCount).toBe(1);
  });

  it('2. emituje ZnacznikST=1 i nigdy nie emituje Kasowy_PIT, PKPIR ani EWPCtrl', () => {
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      modules: { ...DEFAULT_SETTINGS.modules, kasowyPit: true },
    };

    const result = generateJpkStXml({
      settings,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.xml).toContain('<ZnacznikST>1</ZnacznikST>');
    expect(result.xml).not.toContain('Kasowy_PIT');
    expect(result.xml).not.toContain('<PKPIR>');
    expect(result.xml).not.toContain('EWPCtrl');
    expect(result.xml).toContain(
      '<KodFormularza kodSystemowy="JPK_ST (1)" wersjaSchemy="1-2">JPK_ST</KodFormularza>',
    );
    expect(result.xml).toContain('<WariantFormularza>1</WariantFormularza>');
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('3. wymusza ścisłą rozłączność F_2 (ST) vs F_3 (WNiP) oraz kolejność F_1–F_16', () => {
    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const xsdCheck = validateXmlAgainstJpkStXsd(result.xml);
    expect(xsdCheck.errors).toEqual([]);
    expect(xsdCheck.valid).toBe(true);

    // WNiP (Lp. 3) ma F_3, a nie F_2
    const rows = result.xml.match(/<Wiersz>[\s\S]*?<\/Wiersz>/g) ?? [];
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain('<F_2>');
    expect(rows[0]).not.toContain('<F_3>');
    expect(rows[2]).toContain('<F_3>');
    expect(rows[2]).not.toContain('<F_2>');
  });

  it('4. arytmetyka całkowita: dokładne F_9 w setnych procenta i sumowanie 50 pozycji F_10/F_11 w groszach', () => {
    const assets: FixedAssetEntry[] = Array.from({ length: 50 }, (_, i) => ({
      id: `st-${i}`,
      lp: i + 1,
      assetKind: i % 3 === 0 ? 'WNIP' : 'ST',
      acquisitionDate: '2027-01-10',
      acceptanceDate: '2027-01-12',
      acquisitionType: 'F',
      name: `Urządzenie nr ${i + 1}`,
      depreciationRateBps: i === 0 ? 0 : i === 1 ? 3333 : i === 2 ? 10_000 : 2000,
      initialValueGrosze: 11_111, // 111,11 zł
      updatedInitialValueGrosze: i === 0 ? 22_222 : undefined,
      reclassification: '2',
      createdAt: '2027-01-12T10:00:00Z',
      updatedAt: '2027-01-12T10:00:00Z',
    }));

    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // 50 * 11111 = 555550 gr = 5555,50 zł
    expect(result.totalInitialValueGrosze).toBe(555_550);
    // 49 * 11111 + 22222 = 566661 gr = 5666,61 zł
    expect(result.totalEffectiveActiveValueGrosze).toBe(566_661);
    expect(result.xml).toContain('<F_9>0.00</F_9>');
    expect(result.xml).toContain('<F_9>33.33</F_9>');
    expect(result.xml).toContain('<F_9>100.00</F_9>');
    expect(result.xml).toContain('<F_10>111.11</F_10>');
    expect(result.xml).toContain('<F_11>222.22</F_11>');
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('5. akceptuje wszystkie 6 kodów nabycia F_6 i wszystkie 6 kodów wykreślenia F_13', () => {
    const acqCodes: AssetAcquisitionCode[] = ['S', 'D', 'N', 'W', 'F', 'I'];
    const dispCodes: AssetDisposalReasonCode[] = ['S', 'X', 'K', 'D', 'N', 'I'];

    const assets: FixedAssetEntry[] = acqCodes.map((acq, idx) => ({
      id: `code-${idx}`,
      lp: idx + 1,
      assetKind: 'ST',
      acquisitionDate: '2027-01-10',
      acceptanceDate: '2027-01-12',
      acquisitionType: acq,
      name: `Składnik ${acq}/${dispCodes[idx]}`,
      depreciationRateBps: 2000,
      initialValueGrosze: 100_000,
      disposal: {
        date: '2027-05-01',
        reason: dispCodes[idx]!,
        documentNumber: `DOK/WYK/${idx + 1}/2027`,
        ksefNumbers: [],
      },
      reclassification: '2',
      createdAt: '2027-01-12T10:00:00Z',
      updatedAt: '2027-05-01T10:00:00Z',
    }));

    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    for (const acq of acqCodes) {
      expect(result.xml).toContain(`<F_6>${acq}</F_6>`);
    }
    for (const disp of dispCodes) {
      expect(result.xml).toContain(`<F_13>${disp}</F_13>`);
    }
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('6. obsługuje wielokrotne numery F_15 wewnątrz <KSeF> i nigdy nie emituje pustego <KSeF/>', () => {
    const multiKsef: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      id: 'multi-ksef',
      lp: 1,
      disposal: {
        date: '2027-06-15',
        reason: 'S',
        documentNumber: 'FV/SPRZ/01/2027',
        ksefNumbers: [
          '5261040828-20270615-AAAAAA-BBBBBB-01',
          '5261040828-20270615-CCCCCC-DDDDDD-02',
          '   ',
        ],
      },
    };
    const noKsefDisposal: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      id: 'no-ksef',
      lp: 2,
      disposal: {
        date: '2027-06-20',
        reason: 'K',
        documentNumber: 'PROT/KRADZ/01/2027',
        ksefNumbers: ['', '  '],
      },
    };

    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [multiKsef, noKsefDisposal],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const ksefMatches = result.xml.match(/<F_15>([^<]+)<\/F_15>/g) ?? [];
    expect(ksefMatches).toHaveLength(2);
    for (const m of ksefMatches) {
      const inner = m.replace('<F_15>', '').replace('</F_15>', '');
      expect(KSEF_REGEX.test(inner)).toBe(true);
    }
    expect(result.xml).not.toContain('<KSeF/>');
    expect(result.xml).not.toContain('<KSeF />');
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('7. blokuje niekompletną grupę wykreślenia, zły F_9, ujemne F_10/F_11, błędny F_15 oraz zły KodUrzedu/NIP', () => {
    const broken: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      id: 'broken',
      depreciationRateBps: 10_050, // > 100%
      initialValueGrosze: -100,
      updatedInitialValueGrosze: -1,
      disposal: {
        date: '', // brak F_12!
        reason: 'S',
        documentNumber: '', // brak F_14!
        ksefNumbers: ['BLEDNY-KSEF'],
      },
    };

    const issues = validateFixedAsset(broken);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'depreciationRateBps')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'initialValueGrosze')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'updatedInitialValueGrosze')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'disposal.date')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'disposal.documentNumber')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'disposal.ksefNumbers')).toBe(true);

    const negativeRate = validateFixedAsset({
      ...SAMPLE_FIXED_ASSETS[0]!,
      depreciationRateBps: -10,
    });
    expect(negativeRate.some((i) => i.severity === 'error' && i.field === 'depreciationRateBps')).toBe(true);

    const badOffice = generateJpkStXml({
      settings: { ...DEFAULT_SETTINGS, taxOfficeCode: '9999' },
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badOffice.ok).toBe(false);

    const badNip = generateJpkStXml({
      settings: { ...DEFAULT_SETTINGS, nip: '1234567890' },
      assets: SAMPLE_FIXED_ASSETS,
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badNip.ok).toBe(false);
  });

  it('8. poprawnie obsługuje F_16 (1 i 2) oraz pomija opcjonalne puste pola F_5, F_8, F_11', () => {
    const minimal: FixedAssetEntry = {
      id: 'min-1',
      lp: 1,
      assetKind: 'WNIP',
      acquisitionDate: '2027-02-01',
      acceptanceDate: '2027-02-01',
      acceptanceDocumentNumber: '   ',
      acquisitionType: 'F',
      name: 'Licencja oprogramowania',
      kstSymbol: '',
      depreciationRateBps: 5000,
      initialValueGrosze: 350_000,
      updatedInitialValueGrosze: undefined,
      reclassification: '1',
      createdAt: '2027-02-01T10:00:00Z',
      updatedAt: '2027-02-01T10:00:00Z',
    };

    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [minimal],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.xml).not.toContain('<F_5>');
    expect(result.xml).not.toContain('<F_8>');
    expect(result.xml).not.toContain('<F_11>');
    expect(result.xml).toContain('<F_16>1</F_16>');
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('9. poprawnie obsługuje pusty wykaz <EWP />, wszystkie cele 0/1/2 oraz odrzuca zły cel lub zakres dat', () => {
    for (const cel of ['0', '1', '2'] as const) {
      const empty = generateJpkStXml({
        settings: DEFAULT_SETTINGS,
        assets: [],
        dateFrom: '2027-01-01',
        dateTo: '2027-12-31',
        celZlozenia: cel,
        generatedAt: fixedDate,
      });
      expect(empty.ok).toBe(true);
      if (!empty.ok) return;
      expect(empty.rowCount).toBe(0);
      expect(empty.xml).toContain('<EWP />');
      expect(empty.xml).toContain(`<CelZlozenia>${cel}</CelZlozenia>`);
      expect(validateXmlAgainstJpkStXsd(empty.xml).errors).toEqual([]);
    }

    const badCel = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '7' as unknown as JpkCelZlozenia,
      generatedAt: fixedDate,
    });
    expect(badCel.ok).toBe(false);

    const badRange = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [],
      dateFrom: '2027-12-31',
      dateTo: '2027-01-01',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(badRange.ok).toBe(false);
  });

  it('10. obsługuje OsobaFizyczna vs OsobaNiefizyczna, escapowanie XML, normalizację xsd:token i UTF-8', () => {
    const niefizSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      entityType: 'OSOBA_NIEFIZYCZNA',
      fullName: '  Budowa & Remont\n"ALFA"   s.c.  ',
    };
    const asset: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      name: '  Żuraw samojezdny — model\t"ŁÓDŹ"   & <PRO>  ',
    };

    const result = generateJpkStXml({
      settings: niefizSettings,
      assets: [asset],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '2',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.xml).toContain('<OsobaNiefizyczna>');
    expect(result.xml).toContain('<NIP>5261040828</NIP>');
    expect(result.xml).not.toContain('<etd:NIP>');
    expect(result.xml).toContain('<PelnaNazwa>Budowa &amp; Remont &quot;ALFA&quot; s.c.</PelnaNazwa>');
    expect(result.xml).toContain('<F_7>Żuraw samojezdny — model &quot;ŁÓDŹ&quot; &amp; &lt;PRO&gt;</F_7>');
    expect(validateXmlAgainstJpkStXsd(result.xml).errors).toEqual([]);
  });

  it('11. test negatywny weryfikatora XSD: wykrywa oba F_2+F_3, pusty <KSeF />, Kasowy_PIT, PKPIR i złą kolejność', () => {
    const base = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [SAMPLE_FIXED_ASSETS[3]!], // z wykreśleniem i KSeF
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(base.ok).toBe(true);
    if (!base.ok) return;

    // Oba F_2 i F_3 naraz
    const bothF2F3 = base.xml.replace(
      /(<F_2>[^<]+<\/F_2>)/,
      '$1\n      <F_3>2024-02-14</F_3>',
    );
    expect(validateXmlAgainstJpkStXsd(bothF2F3).valid).toBe(false);

    // Pusty <KSeF />
    const emptyKsef = base.xml.replace(/<KSeF>[\s\S]*?<\/KSeF>/, '<KSeF />');
    expect(validateXmlAgainstJpkStXsd(emptyKsef).valid).toBe(false);

    // Obecność Kasowy_PIT (nie istnieje w JPK_ST XSD!)
    const withKasowy = base.xml.replace(
      '<ZnacznikST>1</ZnacznikST>',
      '<Kasowy_PIT>1</Kasowy_PIT>\n    <ZnacznikST>1</ZnacznikST>',
    );
    expect(validateXmlAgainstJpkStXsd(withKasowy).valid).toBe(false);

    // Obecność węzła PKPIR
    const withPkpir = base.xml.replace('</JPK>', '  <PKPIR />\n</JPK>');
    expect(validateXmlAgainstJpkStXsd(withPkpir).valid).toBe(false);

    // Zamieniona kolejność F_9 i F_10
    const swappedOrder = base.xml.replace(
      /(<F_9>[^<]+<\/F_9>\n\s*)(<F_10>[^<]+<\/F_10>)/,
      '$2\n      $1',
    );
    expect(validateXmlAgainstJpkStXsd(swappedOrder).valid).toBe(false);
  });
});
