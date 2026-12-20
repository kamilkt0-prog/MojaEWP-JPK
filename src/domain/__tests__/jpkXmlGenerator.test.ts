import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  ETD_NAMESPACE,
  generateJpkEwpXml,
  JPK_TARGET_NAMESPACE,
  KUS_NAMESPACE,
} from '../jpkXmlGenerator';
import { DEFAULT_SETTINGS, SAMPLE_ENTRIES } from '../sampleData';
import type { AppSettings, RevenueEntry } from '../types';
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

describe('Generator XML JPK_EWP(4) v1-0 i zgodność z oficjalnym XSD', () => {
  const fixedDate = new Date('2028-04-10T10:15:00Z');
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
  });

  it('odczytuje oficjalny schemat XSD i potwierdza zgodność targetNamespace oraz stałych', () => {
    const xsdPath = resolve(process.cwd(), 'Struktura_Schemat_JPK_EWP(4)_v1-0.xsd');
    const xsdContent = readFileSync(xsdPath, 'utf-8');
    expect(xsdContent).toContain(`targetNamespace="${JPK_TARGET_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:etd="${ETD_NAMESPACE}"`);
    expect(xsdContent).toContain(`xmlns:kus="${KUS_NAMESPACE}"`);
    expect(xsdContent).toContain('fixed="JPK_EWP (4)"');
    expect(xsdContent).toContain('fixed="1-0"');
    expect(xsdContent).toContain('fixed="Podatnik"');
  });

  it('rozwija fakturę wielostawkową, pomija anulowane i dokładnie liczy EWPCtrl', () => {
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

    // 6 aktywnych dokumentów, z czego FV/02/2027 ma 2 stawki -> 7 węzłów EWPWiersz
    expect(result.rowCount).toBe(7);
    // 12500.00 + 8400.50 + 2150.25 + 15000.00 + 3200.00 - 450.00 + 890.33 = 41691.08
    expect(result.totalRevenueGrosze).toBe(4_169_108);
    expect(result.totalRevenueFormatted).toBe('41691.08');
    expect(result.xml).toContain('<LiczbaWierszy>7</LiczbaWierszy>');
    expect(result.xml).toContain('<SumaPrzychodow>41691.08</SumaPrzychodow>');
    // Faktura anulowana FV/05/2027 nie może trafić do XML
    expect(result.xml).not.toContain('FV/05/2027');
    // Korekta ujemna musi trafić z minusem
    expect(result.xml).toContain('<K_8>-450.00</K_8>');
    // Faktura wielostawkowa powiela K_1 i K_4
    const matchesFv02 = result.xml.match(/<K_4>FV\/02\/2027<\/K_4>/g);
    expect(matchesFv02).toHaveLength(2);
  });

  it('pomija linie zerowe (K_8 = 0.00)', () => {
    const zeroLineEntry: RevenueEntry = {
      id: 'zero-1',
      lp: 1,
      entryDate: '2027-02-01',
      revenueDate: '2027-02-01',
      documentNumber: 'FV/ZERO/2027',
      documentType: 'INVOICE_NON_KSEF',
      lines: [
        { rate: '5.5', amountGrosze: 0 },
        { rate: '3', amountGrosze: 10_000 },
      ],
      status: 'ACTIVE',
      createdAt: '2027-02-01T10:00:00Z',
      updatedAt: '2027-02-01T10:00:00Z',
    };

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [zeroLineEntry],
      dateFrom: '2027-02-01',
      dateTo: '2027-02-28',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.rowCount).toBe(1);
    expect(result.xml).not.toContain('<K_8>0.00</K_8>');
    expect(result.xml).toContain('<K_8>100.00</K_8>');
    expect(result.xml).toContain('<K_9>3</K_9>');
  });

  it('pomija K_5, K_6 i K_7 dla raportów z kasy fiskalnej i dowodów wewnętrznych', () => {
    const fiscal: RevenueEntry = {
      id: 'f-1',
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

    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [fiscal],
      dateFrom: '2027-03-01',
      dateTo: '2027-03-31',
      celZlozenia: '0',
      generatedAt: fixedDate,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.xml).not.toContain('<K_5>');
    expect(result.xml).not.toContain('<K_6>');
    expect(result.xml).not.toContain('<K_7>');
  });

  it('używa poprawnych prefiksów dla OsobaFizyczna vs OsobaNiefizyczna oraz Kasowy_PIT', () => {
    const entry = SAMPLE_ENTRIES[0]!;

    // OsobaFizyczna bez Kasowy_PIT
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
    expect(fiz.xml).toContain('<OsobaFizyczna>');
    expect(fiz.xml).toContain('<etd:NIP>5261040828</etd:NIP>');
    expect(fiz.xml).toContain('<etd:ImiePierwsze>Jan</etd:ImiePierwsze>');
    expect(fiz.xml).toContain('<etd:Nazwisko>Kowalski</etd:Nazwisko>');
    expect(fiz.xml).toContain('<etd:DataUrodzenia>1985-05-10</etd:DataUrodzenia>');
    expect(fiz.xml).toContain('<Email>biuro@moja-firma.pl</Email>');
    expect(fiz.xml).not.toContain('<etd:Email>');
    expect(fiz.xml).not.toContain('<Kasowy_PIT>');

    // OsobaNiefizyczna z Kasowy_PIT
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
    expect(niefiz.xml).toContain('<OsobaNiefizyczna>');
    expect(niefiz.xml).toContain('<NIP>5261040828</NIP>');
    expect(niefiz.xml).not.toContain('<etd:NIP>');
    expect(niefiz.xml).toContain('<PelnaNazwa>Kowalski &amp; Nowak s.c.</PelnaNazwa>');
    expect(niefiz.xml).toContain('<Kasowy_PIT>1</Kasowy_PIT>');
  });

  it('escapuje znaki specjalne XML i poprawnie zapisuje polskie znaki UTF-8', () => {
    const entry: RevenueEntry = {
      id: 'esc-1',
      lp: 1,
      entryDate: '2027-04-01',
      revenueDate: '2027-04-01',
      documentNumber: 'FV "1/A" & <B> \'C\'',
      documentType: 'INVOICE_NON_KSEF',
      lines: [{ rate: '5.5', amountGrosze: 50_000 }],
      notes: 'Zażółć gęślą jaźń — ĄĆĘŁŃÓŚŹŻ',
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

    // Parser XML musi bez błędu zdekodować wygenerowany dokument
    const parsed = parser.parse(result.xml) as OrderedNode[];
    expect(parsed.length).toBeGreaterThan(0);
  });

  it('blokuje eksport pustej ewidencji (pułapka XSD: LiczbaWierszy > 0)', () => {
    const result = generateJpkEwpXml({
      settings: DEFAULT_SETTINGS,
      entries: [],
      dateFrom: '2027-01-01',
      dateTo: '2027-12-31',
      celZlozenia: '1',
      generatedAt: fixedDate,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.message).toContain('LiczbaWierszy > 0');
  });

  it('zachowuje dokładną kolejność elementów i słowniki zgodnie z XSD', () => {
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

    const doc = parser.parse(result.xml) as OrderedNode[];
    const jpkNode = doc.find((n) => getTagName(n) === 'JPK');
    expect(jpkNode).toBeDefined();
    if (!jpkNode) return;

    expect(jpkNode[':@']?.['@_xmlns']).toBe(JPK_TARGET_NAMESPACE);
    const jpkChildren = getChildren(jpkNode, 'JPK');
    const childNames = jpkChildren.map((c) => getTagName(c));

    expect(childNames[0]).toBe('Naglowek');
    expect(childNames[1]).toBe('Podmiot1');
    expect(childNames[childNames.length - 1]).toBe('EWPCtrl');
    const rowNodes = jpkChildren.filter((c) => getTagName(c) === 'EWPWiersz');
    expect(rowNodes).toHaveLength(7);

    // Kolejność pól w Naglowek
    const naglowek = jpkChildren[0]!;
    const naglowekChildren = getChildren(naglowek, 'Naglowek');
    expect(naglowekChildren.map((c) => getTagName(c))).toEqual([
      'KodFormularza',
      'WariantFormularza',
      'CelZlozenia',
      'DataWytworzeniaJPK',
      'DataOd',
      'DataDo',
      'KodUrzedu',
    ]);
    expect(naglowekChildren[0]?.[':@']?.['@_kodSystemowy']).toBe('JPK_EWP (4)');
    expect(naglowekChildren[0]?.[':@']?.['@_wersjaSchemy']).toBe('1-0');

    // Atrybut rola="Podatnik"
    const podmiot = jpkChildren[1]!;
    expect(podmiot[':@']?.['@_rola']).toBe('Podatnik');

    // Kolejność pól K_1..K_10 i poprawność wartości w każdym wierszu
    const allowedRates = new Set(['17', '15', '14', '12.5', '12', '10', '8.5', '5.5', '3']);
    const allowedOrder = ['K_1', 'K_2', 'K_3', 'K_4', 'K_5', 'K_6', 'K_7', 'K_8', 'K_9', 'K_10'];
    for (const rowNode of rowNodes) {
      const fields = getChildren(rowNode, 'EWPWiersz');
      const tags = fields.map((f) => getTagName(f) ?? '');
      const indices = tags.map((t) => allowedOrder.indexOf(t));
      expect(indices.every((idx) => idx >= 0)).toBe(true);
      for (let i = 1; i < indices.length; i++) {
        expect(indices[i]! > indices[i - 1]!).toBe(true);
      }

      const k5 = fields.find((f) => getTagName(f) === 'K_5');
      if (k5) expect(KSEF_REGEX.test(getText(k5, 'K_5'))).toBe(true);

      const k8 = fields.find((f) => getTagName(f) === 'K_8');
      expect(k8).toBeDefined();
      expect(/^-?\d+\.\d{2}$/.test(getText(k8!, 'K_8'))).toBe(true);

      const k9 = fields.find((f) => getTagName(f) === 'K_9');
      expect(k9).toBeDefined();
      expect(allowedRates.has(getText(k9!, 'K_9'))).toBe(true);
    }
  });
});
