import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { validateFixedAsset } from '../jpkStValidators';
import { generateJpkStXml, JPK_ST_TARGET_NAMESPACE } from '../jpkStXmlGenerator';
import { ETD_NAMESPACE, KUS_NAMESPACE } from '../jpkXmlGenerator';
import { DEFAULT_SETTINGS, SAMPLE_FIXED_ASSETS } from '../sampleData';
import type { AppSettings, FixedAssetEntry } from '../types';
import { KSEF_REGEX } from '../validators';

interface OrderedNode {
  [key: string]: unknown;
  ':@'?: Record<string, string>;
}

function getTagName(node: OrderedNode): string | undefined {
  return Object.keys(node).find((k) => k !== ':@');
}

function getChildren(node: OrderedNode, tag: string): OrderedNode[] {
  const val = node[tag];
  return Array.isArray(val) ? (val as OrderedNode[]) : [];
}

function getText(node: OrderedNode, tag: string): string {
  const children = getChildren(node, tag);
  const first = children[0];
  if (!first) return '';
  const text = first['#text'];
  return text === undefined ? '' : String(text);
}

describe('Generator XML JPK_ST(1) v1-2 (węzeł EWP) i zgodność z oficjalnym XSD', () => {
  const fixedDate = new Date('2028-04-10T10:15:00Z');
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
  });

  it('potwierdza zgodność stałych ze schematem Struktura_Schemat_JPK_ST(1)_v1-2.xsd', () => {
    const xsdPath = resolve(process.cwd(), 'Struktura_Schemat_JPK_ST(1)_v1-2.xsd');
    const xsdContent = readFileSync(xsdPath, 'utf-8');
    expect(xsdContent).toContain(`targetNamespace="${JPK_ST_TARGET_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:etd="${ETD_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:kus="${KUS_NAMESPACE}"`);
    expect(xsdContent).toContain('fixed="JPK_ST (1)"');
    expect(xsdContent).toContain('fixed="1-2"');
    expect(xsdContent).toContain('name="ZnacznikST"');
    expect(xsdContent).not.toContain('Kasowy_PIT');
  });

  it('generuje poprawny XML z węzłem EWP, ZnacznikST=1 oraz bez Kasowy_PIT i PKPIR', () => {
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      modules: { ...DEFAULT_SETTINGS.modules, kasowyPit: true }, // NIE może pojawić się w JPK_ST!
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

    expect(result.rowCount).toBe(4);
    expect(result.activeCount).toBe(3);
    expect(result.disposedCount).toBe(1);
    expect(result.xml).toContain('<ZnacznikST>1</ZnacznikST>');
    expect(result.xml).not.toContain('Kasowy_PIT');
    expect(result.xml).not.toContain('<PKPIR>');
    expect(result.xml).not.toContain('EWPCtrl');
    expect(result.xml).toContain('<KodFormularza kodSystemowy="JPK_ST (1)" wersjaSchemy="1-2">JPK_ST</KodFormularza>');
    expect(result.xml).toContain('<WariantFormularza>1</WariantFormularza>');
  });

  it('wymusza ścisłą rozłączność F_2 (ST) vs F_3 (WNiP) i poprawną kolejność F_1–F_16', () => {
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

    const doc = parser.parse(result.xml) as OrderedNode[];
    const jpkNode = doc.find((n) => getTagName(n) === 'JPK');
    expect(jpkNode).toBeDefined();
    if (!jpkNode) return;

    const jpkChildren = getChildren(jpkNode, 'JPK');
    expect(jpkChildren.map((c) => getTagName(c))).toEqual(['Naglowek', 'Podmiot1', 'EWP']);

    const ewpNode = jpkChildren[2]!;
    const rows = getChildren(ewpNode, 'EWP').filter((n) => getTagName(n) === 'Wiersz');
    expect(rows).toHaveLength(4);

    const allowedOrder = [
      'F_1', 'F_2', 'F_3', 'F_4', 'F_5', 'F_6', 'F_7', 'F_8', 'F_9', 'F_10', 'F_11',
      'F_12', 'F_13', 'F_14', 'KSeF', 'F_16',
    ];

    for (const row of rows) {
      const fields = getChildren(row, 'Wiersz');
      const tags = fields.map((f) => getTagName(f) ?? '');

      // Albo F_2 albo F_3 — nigdy oba i nigdy żadne
      const hasF2 = tags.includes('F_2');
      const hasF3 = tags.includes('F_3');
      expect(hasF2 !== hasF3).toBe(true);

      // Kolejność zgodna z XSD
      const indices = tags.map((t) => allowedOrder.indexOf(t));
      expect(indices.every((idx) => idx >= 0)).toBe(true);
      for (let i = 1; i < indices.length; i++) {
        expect(indices[i]! > indices[i - 1]!).toBe(true);
      }

      const f9 = fields.find((f) => getTagName(f) === 'F_9');
      expect(/^\d{1,3}\.\d{2}$/.test(getText(f9!, 'F_9'))).toBe(true);

      const f10 = fields.find((f) => getTagName(f) === 'F_10');
      expect(/^\d+\.\d{2}$/.test(getText(f10!, 'F_10'))).toBe(true);
    }

    // WNiP (Lp. 3) ma F_3, a nie F_2
    const wnipRow = rows[2]!;
    expect(getChildren(wnipRow, 'Wiersz').some((f) => getTagName(f) === 'F_3')).toBe(true);
    expect(getChildren(wnipRow, 'Wiersz').some((f) => getTagName(f) === 'F_2')).toBe(false);
  });

  it('obsługuje wielokrotne numery F_15 wewnątrz <KSeF> i nigdy nie emituje pustego <KSeF/>', () => {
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
    expect(result.xml).not.toContain('<KSeF>\n      </KSeF>');
  });

  it('blokuje niekompletną grupę wykreślenia i nieprawidłowy F_9 / F_15', () => {
    const broken: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      id: 'broken',
      depreciationRateBps: 10_050, // > 100%
      disposal: {
        date: '2027-03-10',
        reason: 'S',
        documentNumber: '', // brak F_14!
        ksefNumbers: ['BLEDNY-KSEF'],
      },
    };

    const issues = validateFixedAsset(broken);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'depreciationRateBps')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'disposal.documentNumber')).toBe(true);
    expect(issues.some((i) => i.severity === 'error' && i.field === 'disposal.ksefNumbers')).toBe(true);
  });

  it('poprawnie obsługuje pusty wykaz <EWP /> (0 wierszy jest zgodne z XSD)', () => {
    const result = generateJpkStXml({
      settings: DEFAULT_SETTINGS,
      assets: [],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rowCount).toBe(0);
    expect(result.xml).toContain('<EWP />');
    expect(result.xml).toContain('<ZnacznikST>1</ZnacznikST>');
  });

  it('obsługuje OsobaNiefizyczna, escapowanie XML i polskie znaki UTF-8', () => {
    const niefizSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      entityType: 'OSOBA_NIEFIZYCZNA',
      fullName: 'Budowa & Remont "ALFA" s.c.',
    };
    const asset: FixedAssetEntry = {
      ...SAMPLE_FIXED_ASSETS[0]!,
      name: 'Żuraw samojezdny — model "ŁÓDŹ" & <PRO>',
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
  });
});
