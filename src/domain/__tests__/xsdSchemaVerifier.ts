import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { VALID_COUNTRY_CODES, VALID_TAX_OFFICE_CODES } from '../dictionaries';
import { parsePlnToGrosze, sumGrosze } from '../money';
import { isValidDateString, isValidPolishNip, MAX_NATURAL_JPK } from '../validators';

interface OrderedNode {
  [key: string]: unknown;
  ':@'?: Record<string, string>;
}

export interface XsdVerificationResult {
  valid: boolean;
  errors: string[];
}

const xmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  trimValues: false,
});

function getTagName(node: OrderedNode): string | undefined {
  return Object.keys(node).find((k) => k !== ':@' && k !== '#text' && k !== '#comment');
}

function getChildren(node: OrderedNode, tag: string): OrderedNode[] {
  const val = node[tag];
  return Array.isArray(val) ? (val as OrderedNode[]) : [];
}

function getElementChildren(node: OrderedNode, tag: string): OrderedNode[] {
  return getChildren(node, tag).filter((child) => getTagName(child) !== undefined);
}

function getRawText(node: OrderedNode, tag: string): string {
  const children = getChildren(node, tag);
  let out = '';
  for (const child of children) {
    if ('#text' in child && child['#text'] !== undefined) {
      out += String(child['#text']);
    }
  }
  return out;
}

function findFirstChild(nodes: OrderedNode[], tag: string): OrderedNode | undefined {
  return nodes.find((n) => getTagName(n) === tag);
}

function findAllChildren(nodes: OrderedNode[], tag: string): OrderedNode[] {
  return nodes.filter((n) => getTagName(n) === tag);
}

function findDescendantByAttr(
  nodes: OrderedNode[],
  targetTag: string,
  attrName: string,
  attrValue: string,
): OrderedNode | undefined {
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag) continue;
    if (tag === targetTag && node[':@']?.[`@_${attrName}`] === attrValue) {
      return node;
    }
    const found = findDescendantByAttr(getElementChildren(node, tag), targetTag, attrName, attrValue);
    if (found) return found;
  }
  return undefined;
}

function extractSimpleTypeRestriction(
  schemaChildren: OrderedNode[],
  typeName: string,
): OrderedNode | undefined {
  const st = findDescendantByAttr(schemaChildren, 'xsd:simpleType', 'name', typeName);
  if (!st) return undefined;
  return findFirstChild(getElementChildren(st, 'xsd:simpleType'), 'xsd:restriction');
}

function extractEnumerations(restriction: OrderedNode | undefined): Set<string> {
  if (!restriction) return new Set();
  const values = findAllChildren(
    getElementChildren(restriction, 'xsd:restriction'),
    'xsd:enumeration',
  )
    .map((n) => n[':@']?.['@_value'])
    .filter((v): v is string => v !== undefined);
  return new Set(values);
}

function extractFacetValue(
  restriction: OrderedNode | undefined,
  facetTag: string,
): string | undefined {
  if (!restriction) return undefined;
  return findFirstChild(getElementChildren(restriction, 'xsd:restriction'), facetTag)?.[':@']?.[
    '@_value'
  ];
}

function isNormalizedToken(val: string): boolean {
  if (val.length === 0) return true;
  if (/^\s|\s$/.test(val)) return false;
  if (/[\r\n\t]/.test(val)) return false;
  if (/ {2,}/.test(val)) return false;
  return true;
}

function isValidDateTime(val: string): boolean {
  // etd:TDataCzas: RRRR-MM-DDTGG:MM:SS (opcjonalnie ułamki sekund i strefa Z lub ±GG:MM)
  const m =
    /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)?$/.exec(
      val,
    );
  if (!m || !m[1]) return false;
  return isValidDateString(m[1]);
}

function isValidDecimal(
  val: string,
  totalDigits: number,
  fractionDigits: number,
): boolean {
  const m = /^-?(\d+)\.(\d+)$/.exec(val);
  if (!m || !m[1] || !m[2]) return false;
  if (m[2].length !== fractionDigits) return false;
  const digitCount = m[1].length + m[2].length;
  return digitCount <= totalDigits;
}

function isValidPercent(val: string): boolean {
  // etd:TProcentowy: 0.00–100.00, totalDigits=5, fractionDigits=2
  if (!isValidDecimal(val, 5, 2)) return false;
  if (val.startsWith('-')) return false;
  const [whole, frac] = val.split('.');
  const bps = Number(whole) * 100 + Number(frac);
  return Number.isSafeInteger(bps) && bps >= 0 && bps <= 10_000;
}

function isValidNaturalPositive(val: string): boolean {
  if (!/^\d+$/.test(val)) return false;
  if (val.length > 14) return false;
  const num = Number(val);
  return Number.isSafeInteger(num) && num > 0 && num <= MAX_NATURAL_JPK;
}

function checkSequenceOrder(
  children: OrderedNode[],
  allowedOrder: readonly string[],
  context: string,
  errors: string[],
): void {
  let prevIdx = -1;
  for (const child of children) {
    const tag = getTagName(child) ?? '';
    const idx = allowedOrder.indexOf(tag);
    if (idx === -1) {
      errors.push(`${context}: niedozwolony element <${tag}>.`);
      continue;
    }
    if (idx <= prevIdx) {
      errors.push(`${context}: nieprawidłowa kolejność lub powielony element <${tag}>.`);
    }
    prevIdx = idx;
  }
}

function loadSchema(fileName: string): {
  attrs: Record<string, string>;
  children: OrderedNode[];
} {
  const xsdPath = resolve(process.cwd(), fileName);
  const content = readFileSync(xsdPath, 'utf-8');
  const parsed = xmlParser.parse(content) as OrderedNode[];
  const schemaNode = findFirstChild(parsed, 'xsd:schema');
  if (!schemaNode) {
    throw new Error(`Nie znaleziono elementu <xsd:schema> w pliku ${fileName}.`);
  }
  return {
    attrs: schemaNode[':@'] ?? {},
    children: getElementChildren(schemaNode, 'xsd:schema'),
  };
}

function verifyXmlDeclarationAndParse(
  xml: string,
  errors: string[],
): OrderedNode | null {
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) {
    errors.push('Brak wymaganej deklaracji XML UTF-8 na początku pliku.');
  }

  const syntax = XMLValidator.validate(xml, { allowBooleanAttributes: false });
  if (syntax !== true) {
    errors.push(`Błąd składni XML: ${syntax.err.msg} (linia ${syntax.err.line}).`);
    return null;
  }

  const parsed = xmlParser.parse(xml) as OrderedNode[];
  const jpkNode = findFirstChild(parsed, 'JPK');
  if (!jpkNode) {
    errors.push('Brak głównego elementu <JPK>.');
    return null;
  }
  return jpkNode;
}

function extractInlineElementNames(
  seqNode: OrderedNode | undefined,
): string[] {
  if (!seqNode) return [];
  const names: string[] = [];
  for (const child of getElementChildren(seqNode, 'xsd:sequence')) {
    const tag = getTagName(child);
    if (tag === 'xsd:element' && child[':@']?.['@_name']) {
      names.push(child[':@']['@_name']);
    }
  }
  return names;
}

function verifyPodmiot1(
  podmiotNode: OrderedNode | undefined,
  schemaChildren: OrderedNode[],
  emailRegex: RegExp,
  emailMin: number,
  emailMax: number,
  pelnaNazwaMin: number,
  pelnaNazwaMax: number,
  telefonMax: number,
  options: { allowKasowyPit: boolean; requireZnacznikSt: boolean; znacznikEnum?: Set<string> },
  errors: string[],
): void {
  if (!podmiotNode) {
    errors.push('Brak wymaganego elementu <Podmiot1>.');
    return;
  }

  const podmiotDef = findDescendantByAttr(schemaChildren, 'xsd:element', 'name', 'Podmiot1');
  const rolaAttrDef = podmiotDef
    ? findDescendantByAttr(
        getElementChildren(podmiotDef, 'xsd:element'),
        'xsd:attribute',
        'name',
        'rola',
      )
    : undefined;
  const expectedRola = rolaAttrDef?.[':@']?.['@_fixed'] ?? 'Podatnik';
  if (podmiotNode[':@']?.['@_rola'] !== expectedRola) {
    errors.push(`Podmiot1: atrybut rola musi mieć wartość "${expectedRola}".`);
  }

  const children = getElementChildren(podmiotNode, 'Podmiot1');
  const osobaFiz = findFirstChild(children, 'OsobaFizyczna');
  const osobaNiefiz = findFirstChild(children, 'OsobaNiefizyczna');

  if (Boolean(osobaFiz) === Boolean(osobaNiefiz)) {
    errors.push('Podmiot1: musi zawierać dokładnie jeden element <OsobaFizyczna> albo <OsobaNiefizyczna>.');
    return;
  }

  const childTags = children.map((c) => getTagName(c) ?? '');

  if (osobaFiz) {
    if (childTags[0] !== 'OsobaFizyczna') {
      errors.push('Podmiot1: <OsobaFizyczna> musi być pierwszym elementem.');
    }
    const fizFields = getElementChildren(osobaFiz, 'OsobaFizyczna');
    checkSequenceOrder(
      fizFields,
      ['etd:NIP', 'etd:ImiePierwsze', 'etd:Nazwisko', 'etd:DataUrodzenia', 'Email', 'Telefon'],
      'Podmiot1/OsobaFizyczna',
      errors,
    );
    const nip = getRawText(findFirstChild(fizFields, 'etd:NIP') ?? {}, 'etd:NIP');
    const imie = getRawText(findFirstChild(fizFields, 'etd:ImiePierwsze') ?? {}, 'etd:ImiePierwsze');
    const nazwisko = getRawText(findFirstChild(fizFields, 'etd:Nazwisko') ?? {}, 'etd:Nazwisko');
    const dataUr = getRawText(findFirstChild(fizFields, 'etd:DataUrodzenia') ?? {}, 'etd:DataUrodzenia');

    if (!isValidPolishNip(nip) || !/^\d{10}$/.test(nip)) {
      errors.push(`Podmiot1/OsobaFizyczna/etd:NIP: nieprawidłowy NIP "${nip}".`);
    }
    if (!imie || imie.length > 30 || !isNormalizedToken(imie)) {
      errors.push('Podmiot1/OsobaFizyczna/etd:ImiePierwsze: wymagane (1–30 znaków xsd:token).');
    }
    if (!nazwisko || nazwisko.length > 81 || !isNormalizedToken(nazwisko)) {
      errors.push('Podmiot1/OsobaFizyczna/etd:Nazwisko: wymagane (1–81 znaków xsd:token).');
    }
    if (!isValidDateString(dataUr)) {
      errors.push(`Podmiot1/OsobaFizyczna/etd:DataUrodzenia: nieprawidłowa data "${dataUr}".`);
    }
    const emailNode = findFirstChild(fizFields, 'Email');
    if (emailNode) {
      const email = getRawText(emailNode, 'Email');
      if (
        email.length < emailMin ||
        email.length > emailMax ||
        !emailRegex.test(email) ||
        !isNormalizedToken(email)
      ) {
        errors.push(`Podmiot1/OsobaFizyczna/Email: nieprawidłowy e-mail "${email}".`);
      }
    }
    const telNode = findFirstChild(fizFields, 'Telefon');
    if (telNode) {
      const tel = getRawText(telNode, 'Telefon');
      if (tel.length < 1 || tel.length > telefonMax || !isNormalizedToken(tel)) {
        errors.push(`Podmiot1/OsobaFizyczna/Telefon: nieprawidłowy telefon "${tel}".`);
      }
    }
  } else if (osobaNiefiz) {
    if (childTags[0] !== 'OsobaNiefizyczna') {
      errors.push('Podmiot1: <OsobaNiefizyczna> musi być pierwszym elementem.');
    }
    const niefizFields = getElementChildren(osobaNiefiz, 'OsobaNiefizyczna');
    checkSequenceOrder(
      niefizFields,
      ['NIP', 'PelnaNazwa', 'Email', 'Telefon'],
      'Podmiot1/OsobaNiefizyczna',
      errors,
    );
    const nip = getRawText(findFirstChild(niefizFields, 'NIP') ?? {}, 'NIP');
    const nazwa = getRawText(findFirstChild(niefizFields, 'PelnaNazwa') ?? {}, 'PelnaNazwa');

    if (!isValidPolishNip(nip) || !/^\d{10}$/.test(nip)) {
      errors.push(`Podmiot1/OsobaNiefizyczna/NIP: nieprawidłowy NIP "${nip}".`);
    }
    if (
      nazwa.length < pelnaNazwaMin ||
      nazwa.length > pelnaNazwaMax ||
      !isNormalizedToken(nazwa)
    ) {
      errors.push(
        `Podmiot1/OsobaNiefizyczna/PelnaNazwa: wymagane (${pelnaNazwaMin}–${pelnaNazwaMax} znaków xsd:token).`,
      );
    }
    const emailNode = findFirstChild(niefizFields, 'Email');
    if (emailNode) {
      const email = getRawText(emailNode, 'Email');
      if (
        email.length < emailMin ||
        email.length > emailMax ||
        !emailRegex.test(email) ||
        !isNormalizedToken(email)
      ) {
        errors.push(`Podmiot1/OsobaNiefizyczna/Email: nieprawidłowy e-mail "${email}".`);
      }
    }
    const telNode = findFirstChild(niefizFields, 'Telefon');
    if (telNode) {
      const tel = getRawText(telNode, 'Telefon');
      if (tel.length < 1 || tel.length > telefonMax || !isNormalizedToken(tel)) {
        errors.push(`Podmiot1/OsobaNiefizyczna/Telefon: nieprawidłowy telefon "${tel}".`);
      }
    }
  }

  const kasowyNodes = findAllChildren(children, 'Kasowy_PIT');
  if (!options.allowKasowyPit && kasowyNodes.length > 0) {
    errors.push('Podmiot1: element <Kasowy_PIT> nie występuje w tym schemacie XSD.');
  } else if (options.allowKasowyPit && kasowyNodes.length > 0) {
    if (kasowyNodes.length > 1) {
      errors.push('Podmiot1: dozwolony jest maksymalnie jeden element <Kasowy_PIT>.');
    }
    if (getRawText(kasowyNodes[0]!, 'Kasowy_PIT') !== '1') {
      errors.push('Podmiot1/Kasowy_PIT: jedyna dozwolona wartość to "1".');
    }
    if (childTags[childTags.length - 1] !== 'Kasowy_PIT') {
      errors.push('Podmiot1: <Kasowy_PIT> musi występować po danych podmiotu.');
    }
  }

  const znacznikNodes = findAllChildren(children, 'ZnacznikST');
  if (options.requireZnacznikSt) {
    if (znacznikNodes.length !== 1) {
      errors.push('Podmiot1: wymagany jest dokładnie jeden element <ZnacznikST>.');
    } else {
      const val = getRawText(znacznikNodes[0]!, 'ZnacznikST');
      if (options.znacznikEnum && !options.znacznikEnum.has(val)) {
        errors.push(`Podmiot1/ZnacznikST: niedozwolona wartość "${val}".`);
      }
      if (childTags[childTags.length - 1] !== 'ZnacznikST') {
        errors.push('Podmiot1: <ZnacznikST> musi występować po danych podmiotu.');
      }
    }
  } else if (znacznikNodes.length > 0) {
    errors.push('Podmiot1: element <ZnacznikST> nie występuje w tym schemacie XSD.');
  }

  // Wykryj wszelkie inne nieoczekiwane dzieci Podmiot1
  const allowedPodmiotTags = new Set([
    'OsobaFizyczna',
    'OsobaNiefizyczna',
    ...(options.allowKasowyPit ? ['Kasowy_PIT'] : []),
    ...(options.requireZnacznikSt ? ['ZnacznikST'] : []),
  ]);
  for (const tag of childTags) {
    if (!allowedPodmiotTags.has(tag)) {
      errors.push(`Podmiot1: niedozwolony element <${tag}>.`);
    }
  }
}

function verifyNaglowek(
  naglowekNode: OrderedNode | undefined,
  schemaChildren: OrderedNode[],
  errors: string[],
): void {
  if (!naglowekNode) {
    errors.push('Brak wymaganego elementu <Naglowek>.');
    return;
  }

  const tNaglowek = findDescendantByAttr(schemaChildren, 'xsd:complexType', 'name', 'TNaglowek');
  const seqNode = tNaglowek
    ? findFirstChild(getElementChildren(tNaglowek, 'xsd:complexType'), 'xsd:sequence')
    : undefined;
  const expectedOrder = extractInlineElementNames(seqNode);
  const children = getElementChildren(naglowekNode, 'Naglowek');

  const actualTags = children.map((c) => getTagName(c) ?? '');
  if (JSON.stringify(actualTags) !== JSON.stringify(expectedOrder)) {
    errors.push(
      `Naglowek: oczekiwano elementów [${expectedOrder.join(', ')}], otrzymano [${actualTags.join(', ')}].`,
    );
    return;
  }

  const kodFormNode = findFirstChild(children, 'KodFormularza')!;
  const kodFormDef = seqNode
    ? findDescendantByAttr(getElementChildren(seqNode, 'xsd:sequence'), 'xsd:element', 'name', 'KodFormularza')
    : undefined;
  const kodSysFixed = kodFormDef
    ? findDescendantByAttr(getElementChildren(kodFormDef, 'xsd:element'), 'xsd:attribute', 'name', 'kodSystemowy')?.[':@']?.['@_fixed']
    : undefined;
  const wersjaFixed = kodFormDef
    ? findDescendantByAttr(getElementChildren(kodFormDef, 'xsd:element'), 'xsd:attribute', 'name', 'wersjaSchemy')?.[':@']?.['@_fixed']
    : undefined;

  if (kodFormNode[':@']?.['@_kodSystemowy'] !== kodSysFixed) {
    errors.push(`Naglowek/KodFormularza/@kodSystemowy: oczekiwano "${kodSysFixed}".`);
  }
  if (kodFormNode[':@']?.['@_wersjaSchemy'] !== wersjaFixed) {
    errors.push(`Naglowek/KodFormularza/@wersjaSchemy: oczekiwano "${wersjaFixed}".`);
  }
  const kodFormAllowed = extractEnumerations(
    extractSimpleTypeRestriction(schemaChildren, 'TKodFormularza'),
  );
  const kodFormVal = getRawText(kodFormNode, 'KodFormularza');
  if (!kodFormAllowed.has(kodFormVal)) {
    errors.push(`Naglowek/KodFormularza: niedozwolona wartość "${kodFormVal}".`);
  }

  const wariantDef = seqNode
    ? findDescendantByAttr(getElementChildren(seqNode, 'xsd:sequence'), 'xsd:element', 'name', 'WariantFormularza')
    : undefined;
  const wariantRestr = wariantDef
    ? findFirstChild(
        getElementChildren(
          findFirstChild(getElementChildren(wariantDef, 'xsd:element'), 'xsd:simpleType') ?? {},
          'xsd:simpleType',
        ),
        'xsd:restriction',
      )
    : undefined;
  const wariantAllowed = extractEnumerations(wariantRestr);
  const wariantVal = getRawText(findFirstChild(children, 'WariantFormularza')!, 'WariantFormularza');
  if (!wariantAllowed.has(wariantVal)) {
    errors.push(`Naglowek/WariantFormularza: niedozwolona wartość "${wariantVal}".`);
  }

  const celAllowed = extractEnumerations(
    extractSimpleTypeRestriction(schemaChildren, 'TCelZlozenia'),
  );
  const celVal = getRawText(findFirstChild(children, 'CelZlozenia')!, 'CelZlozenia');
  if (!celAllowed.has(celVal)) {
    errors.push(`Naglowek/CelZlozenia: niedozwolona wartość "${celVal}".`);
  }

  const dataWytw = getRawText(findFirstChild(children, 'DataWytworzeniaJPK')!, 'DataWytworzeniaJPK');
  if (!isValidDateTime(dataWytw)) {
    errors.push(`Naglowek/DataWytworzeniaJPK: nieprawidłowy format daty i czasu "${dataWytw}".`);
  }

  const dataOd = getRawText(findFirstChild(children, 'DataOd')!, 'DataOd');
  const dataDo = getRawText(findFirstChild(children, 'DataDo')!, 'DataDo');
  if (!isValidDateString(dataOd)) {
    errors.push(`Naglowek/DataOd: nieprawidłowa data "${dataOd}".`);
  }
  if (!isValidDateString(dataDo)) {
    errors.push(`Naglowek/DataDo: nieprawidłowa data "${dataDo}".`);
  }
  if (isValidDateString(dataOd) && isValidDateString(dataDo) && dataOd > dataDo) {
    errors.push('Naglowek: DataOd nie może być późniejsza niż DataDo.');
  }

  const kodUrzedu = getRawText(findFirstChild(children, 'KodUrzedu')!, 'KodUrzedu');
  if (!VALID_TAX_OFFICE_CODES.has(kodUrzedu)) {
    errors.push(`Naglowek/KodUrzedu: kod "${kodUrzedu}" nie znajduje się w słowniku MF kus:TKodUS.`);
  }
}

/**
 * Waliduje plik XML bezpośrednio względem reguł odczytanych z oficjalnego pliku
 * Struktura_Schemat_JPK_EWP(4)_v1-0.xsd (w tym kolejność elementów, słowniki, wzorce,
 * prefiksy przestrzeni nazw, typy etd/kus, zgodność z xsd:token i sumy kontrolne EWPCtrl).
 */
export function validateXmlAgainstJpkEwpXsd(xml: string): XsdVerificationResult {
  const errors: string[] = [];
  const jpkNode = verifyXmlDeclarationAndParse(xml, errors);
  if (!jpkNode) return { valid: false, errors };

  const schema = loadSchema('Struktura_Schemat_JPK_EWP(4)_v1-0.xsd');
  const expectedNs = schema.attrs['@_targetNamespace'];
  const expectedEtd = schema.attrs['@_xmlns:etd'];
  const expectedKus = schema.attrs['@_xmlns:kus'];

  if (jpkNode[':@']?.['@_xmlns'] !== expectedNs) {
    errors.push(`JPK/@xmlns: oczekiwano "${expectedNs}".`);
  }
  if (jpkNode[':@']?.['@_xmlns:etd'] !== expectedEtd) {
    errors.push(`JPK/@xmlns:etd: oczekiwano "${expectedEtd}".`);
  }
  if (jpkNode[':@']?.['@_xmlns:kus'] !== expectedKus) {
    errors.push(`JPK/@xmlns:kus: oczekiwano "${expectedKus}".`);
  }

  const kwotowyRestr = extractSimpleTypeRestriction(schema.children, 'TKwotowy');
  const totalDigits = Number(extractFacetValue(kwotowyRestr, 'xsd:totalDigits') ?? '18');
  const fractionDigits = Number(extractFacetValue(kwotowyRestr, 'xsd:fractionDigits') ?? '2');
  const ksefPattern = extractFacetValue(
    extractSimpleTypeRestriction(schema.children, 'TNumerKSeF'),
    'xsd:pattern',
  );
  const ksefRegex = new RegExp(`^(?:${ksefPattern ?? ''})$`);
  const allowedRates = extractEnumerations(
    extractSimpleTypeRestriction(schema.children, 'TStawkaPodatku'),
  );
  const znakowyRestr = extractSimpleTypeRestriction(schema.children, 'TZnakowyJPK');
  const znakowyMin = Number(extractFacetValue(znakowyRestr, 'xsd:minLength') ?? '1');
  const znakowyMax = Number(extractFacetValue(znakowyRestr, 'xsd:maxLength') ?? '256');
  const emailRestr = extractSimpleTypeRestriction(schema.children, 'TAdresEmail');
  const emailRegex = new RegExp(`^(?:${extractFacetValue(emailRestr, 'xsd:pattern') ?? '.+@.+'})$`);
  const emailMin = Number(extractFacetValue(emailRestr, 'xsd:minLength') ?? '3');
  const emailMax = Number(extractFacetValue(emailRestr, 'xsd:maxLength') ?? '255');

  const jpkChildren = getElementChildren(jpkNode, 'JPK');
  const jpkTags = jpkChildren.map((c) => getTagName(c) ?? '');

  if (jpkTags[0] !== 'Naglowek' || jpkTags[1] !== 'Podmiot1') {
    errors.push('JPK: pierwszymi elementami muszą być <Naglowek> i <Podmiot1>.');
  }
  if (jpkTags[jpkTags.length - 1] !== 'EWPCtrl') {
    errors.push('JPK: ostatnim elementem musi być <EWPCtrl>.');
  }
  for (let i = 2; i < jpkTags.length - 1; i++) {
    if (jpkTags[i] !== 'EWPWiersz') {
      errors.push(`JPK: między <Podmiot1> a <EWPCtrl> dozwolone są tylko <EWPWiersz>, znaleziono <${jpkTags[i]}>.`);
    }
  }

  verifyNaglowek(findFirstChild(jpkChildren, 'Naglowek'), schema.children, errors);
  verifyPodmiot1(
    findFirstChild(jpkChildren, 'Podmiot1'),
    schema.children,
    emailRegex,
    emailMin,
    emailMax,
    1,
    240,
    16,
    { allowKasowyPit: true, requireZnacznikSt: false },
    errors,
  );

  const rowOrder = ['K_1', 'K_2', 'K_3', 'K_4', 'K_5', 'K_6', 'K_7', 'K_8', 'K_9', 'K_10'];
  const rowNodes = findAllChildren(jpkChildren, 'EWPWiersz');
  const rowAmountsGrosze: number[] = [];

  rowNodes.forEach((rowNode, rowIdx) => {
    const ctx = `EWPWiersz[${rowIdx + 1}]`;
    const fields = getElementChildren(rowNode, 'EWPWiersz');
    checkSequenceOrder(fields, rowOrder, ctx, errors);

    const k1Node = findFirstChild(fields, 'K_1');
    const k2Node = findFirstChild(fields, 'K_2');
    const k3Node = findFirstChild(fields, 'K_3');
    const k4Node = findFirstChild(fields, 'K_4');
    const k5Node = findFirstChild(fields, 'K_5');
    const k6Node = findFirstChild(fields, 'K_6');
    const k7Node = findFirstChild(fields, 'K_7');
    const k8Node = findFirstChild(fields, 'K_8');
    const k9Node = findFirstChild(fields, 'K_9');
    const k10Node = findFirstChild(fields, 'K_10');

    if (!k1Node || !isValidNaturalPositive(getRawText(k1Node, 'K_1'))) {
      errors.push(`${ctx}/K_1: wymagana liczba naturalna > 0 (max 14 cyfr).`);
    }
    if (!k2Node || !isValidDateString(getRawText(k2Node, 'K_2'))) {
      errors.push(`${ctx}/K_2: nieprawidłowa data wpisu.`);
    }
    if (!k3Node || !isValidDateString(getRawText(k3Node, 'K_3'))) {
      errors.push(`${ctx}/K_3: nieprawidłowa data uzyskania przychodu.`);
    }
    if (!k4Node) {
      errors.push(`${ctx}/K_4: brak wymaganego numeru dowodu.`);
    } else {
      const k4 = getRawText(k4Node, 'K_4');
      if (k4.length < znakowyMin || k4.length > znakowyMax || !isNormalizedToken(k4)) {
        errors.push(`${ctx}/K_4: nieprawidłowa długość lub format xsd:token.`);
      }
    }
    if (k5Node) {
      const k5 = getRawText(k5Node, 'K_5');
      if (!ksefRegex.test(k5) || !isNormalizedToken(k5)) {
        errors.push(`${ctx}/K_5: numer KSeF "${k5}" nie pasuje do wzorca XSD.`);
      }
    }
    if (k6Node) {
      const k6 = getRawText(k6Node, 'K_6');
      if (!VALID_COUNTRY_CODES.has(k6)) {
        errors.push(`${ctx}/K_6: kod kraju "${k6}" nie znajduje się w słowniku MF etd:TKodKraju.`);
      }
    }
    if (k7Node) {
      const k7 = getRawText(k7Node, 'K_7');
      if (k7.length < 1 || k7.length > 50 || !isNormalizedToken(k7)) {
        errors.push(`${ctx}/K_7: nieprawidłowy identyfikator kontrahenta "${k7}".`);
      }
    }
    if (!k8Node) {
      errors.push(`${ctx}/K_8: brak wymaganej kwoty przychodu.`);
    } else {
      const k8 = getRawText(k8Node, 'K_8');
      if (!isValidDecimal(k8, totalDigits, fractionDigits)) {
        errors.push(`${ctx}/K_8: kwota "${k8}" niezgodna z typem TKwotowy.`);
      } else {
        const grosze = parsePlnToGrosze(k8);
        if (grosze === null) {
          errors.push(`${ctx}/K_8: nie udało się sparsować kwoty "${k8}".`);
        } else {
          rowAmountsGrosze.push(grosze);
        }
      }
    }
    if (!k9Node) {
      errors.push(`${ctx}/K_9: brak wymaganej stawki ryczałtu.`);
    } else {
      const k9 = getRawText(k9Node, 'K_9');
      if (!allowedRates.has(k9)) {
        errors.push(`${ctx}/K_9: niedozwolona stawka ryczałtu "${k9}".`);
      }
    }
    if (k10Node) {
      const k10 = getRawText(k10Node, 'K_10');
      if (k10.length < znakowyMin || k10.length > znakowyMax || !isNormalizedToken(k10)) {
        errors.push(`${ctx}/K_10: nieprawidłowa długość lub format xsd:token.`);
      }
    }
  });

  const ctrlNode = findFirstChild(jpkChildren, 'EWPCtrl');
  if (!ctrlNode) {
    errors.push('Brak wymaganego elementu <EWPCtrl>.');
  } else {
    const ctrlFields = getElementChildren(ctrlNode, 'EWPCtrl');
    const ctrlTags = ctrlFields.map((f) => getTagName(f) ?? '');
    if (JSON.stringify(ctrlTags) !== JSON.stringify(['LiczbaWierszy', 'SumaPrzychodow'])) {
      errors.push(`EWPCtrl: oczekiwano [LiczbaWierszy, SumaPrzychodow], otrzymano [${ctrlTags.join(', ')}].`);
    } else {
      const lwVal = getRawText(ctrlFields[0]!, 'LiczbaWierszy');
      if (!isValidNaturalPositive(lwVal)) {
        errors.push(`EWPCtrl/LiczbaWierszy: wymagana liczba naturalna > 0, otrzymano "${lwVal}".`);
      } else if (Number(lwVal) !== rowNodes.length) {
        errors.push(`EWPCtrl/LiczbaWierszy: wartość ${lwVal} nie zgadza się z liczbą wierszy (${rowNodes.length}).`);
      }

      const spVal = getRawText(ctrlFields[1]!, 'SumaPrzychodow');
      if (!isValidDecimal(spVal, totalDigits, fractionDigits)) {
        errors.push(`EWPCtrl/SumaPrzychodow: kwota "${spVal}" niezgodna z typem TKwotowy.`);
      } else {
        const expectedSum = sumGrosze(rowAmountsGrosze);
        const actualSum = parsePlnToGrosze(spVal);
        if (actualSum !== expectedSum) {
          errors.push(
            `EWPCtrl/SumaPrzychodow: niezgodność sumy kontrolnej (XML: ${spVal}, suma K_8: ${(expectedSum / 100).toFixed(2)}).`,
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Waliduje plik XML bezpośrednio względem reguł odczytanych z oficjalnego pliku
 * Struktura_Schemat_JPK_ST(1)_v1-2.xsd (wyłącznie węzeł EWP dla ryczałtowców).
 */
export function validateXmlAgainstJpkStXsd(xml: string): XsdVerificationResult {
  const errors: string[] = [];
  const jpkNode = verifyXmlDeclarationAndParse(xml, errors);
  if (!jpkNode) return { valid: false, errors };

  const schema = loadSchema('Struktura_Schemat_JPK_ST(1)_v1-2.xsd');
  const expectedNs = schema.attrs['@_targetNamespace'];
  const expectedEtd = schema.attrs['@_xmlns:etd'];
  const expectedKus = schema.attrs['@_xmlns:kus'];

  if (jpkNode[':@']?.['@_xmlns'] !== expectedNs) {
    errors.push(`JPK/@xmlns: oczekiwano "${expectedNs}".`);
  }
  if (jpkNode[':@']?.['@_xmlns:etd'] !== expectedEtd) {
    errors.push(`JPK/@xmlns:etd: oczekiwano "${expectedEtd}".`);
  }
  if (jpkNode[':@']?.['@_xmlns:kus'] !== expectedKus) {
    errors.push(`JPK/@xmlns:kus: oczekiwano "${expectedKus}".`);
  }

  const kwotowyRestr = extractSimpleTypeRestriction(schema.children, 'TKwotowy');
  const totalDigits = Number(extractFacetValue(kwotowyRestr, 'xsd:totalDigits') ?? '18');
  const fractionDigits = Number(extractFacetValue(kwotowyRestr, 'xsd:fractionDigits') ?? '2');
  const ksefPattern = extractFacetValue(
    extractSimpleTypeRestriction(schema.children, 'TNumerKSeF'),
    'xsd:pattern',
  );
  const ksefRegex = new RegExp(`^(?:${ksefPattern ?? ''})$`);
  const allowedAcq = extractEnumerations(
    extractSimpleTypeRestriction(schema.children, 'TNabycia'),
  );
  const allowedDisp = extractEnumerations(
    extractSimpleTypeRestriction(schema.children, 'TWykreslenie'),
  );
  const allowedZnacznik = extractEnumerations(
    extractSimpleTypeRestriction(schema.children, 'TZnacznikST'),
  );
  const znakowyRestr = extractSimpleTypeRestriction(schema.children, 'TZnakowyJPK');
  const znakowyMin = Number(extractFacetValue(znakowyRestr, 'xsd:minLength') ?? '1');
  const znakowyMax = Number(extractFacetValue(znakowyRestr, 'xsd:maxLength') ?? '256');
  const emailRestr = extractSimpleTypeRestriction(schema.children, 'TAdresEmail');
  const emailRegex = new RegExp(`^(?:${extractFacetValue(emailRestr, 'xsd:pattern') ?? '.+@.+'})$`);
  const emailMin = Number(extractFacetValue(emailRestr, 'xsd:minLength') ?? '3');
  const emailMax = Number(extractFacetValue(emailRestr, 'xsd:maxLength') ?? '255');

  const jpkChildren = getElementChildren(jpkNode, 'JPK');
  const jpkTags = jpkChildren.map((c) => getTagName(c) ?? '');

  if (JSON.stringify(jpkTags) !== JSON.stringify(['Naglowek', 'Podmiot1', 'EWP'])) {
    errors.push(
      `JPK: oczekiwano dokładnie [Naglowek, Podmiot1, EWP] (bez PKPIR i bez EWPCtrl), otrzymano [${jpkTags.join(', ')}].`,
    );
  }

  verifyNaglowek(findFirstChild(jpkChildren, 'Naglowek'), schema.children, errors);
  verifyPodmiot1(
    findFirstChild(jpkChildren, 'Podmiot1'),
    schema.children,
    emailRegex,
    emailMin,
    emailMax,
    1,
    240,
    16,
    { allowKasowyPit: false, requireZnacznikSt: true, znacznikEnum: allowedZnacznik },
    errors,
  );

  const ewpNode = findFirstChild(jpkChildren, 'EWP');
  if (!ewpNode) {
    return { valid: false, errors };
  }

  const ewpChildren = getElementChildren(ewpNode, 'EWP');
  const allowedRowOrder = [
    'F_1',
    'F_2',
    'F_3',
    'F_4',
    'F_5',
    'F_6',
    'F_7',
    'F_8',
    'F_9',
    'F_10',
    'F_11',
    'F_12',
    'F_13',
    'F_14',
    'KSeF',
    'F_16',
  ];

  ewpChildren.forEach((rowNode, rowIdx) => {
    const tag = getTagName(rowNode);
    const ctx = `EWP/Wiersz[${rowIdx + 1}]`;
    if (tag !== 'Wiersz') {
      errors.push(`EWP: dozwolony jest wyłącznie element <Wiersz>, znaleziono <${tag}>.`);
      return;
    }

    const fields = getElementChildren(rowNode, 'Wiersz');
    checkSequenceOrder(fields, allowedRowOrder, ctx, errors);

    const f1Node = findFirstChild(fields, 'F_1');
    const f2Node = findFirstChild(fields, 'F_2');
    const f3Node = findFirstChild(fields, 'F_3');
    const f4Node = findFirstChild(fields, 'F_4');
    const f5Node = findFirstChild(fields, 'F_5');
    const f6Node = findFirstChild(fields, 'F_6');
    const f7Node = findFirstChild(fields, 'F_7');
    const f8Node = findFirstChild(fields, 'F_8');
    const f9Node = findFirstChild(fields, 'F_9');
    const f10Node = findFirstChild(fields, 'F_10');
    const f11Node = findFirstChild(fields, 'F_11');
    const f12Node = findFirstChild(fields, 'F_12');
    const f13Node = findFirstChild(fields, 'F_13');
    const f14Node = findFirstChild(fields, 'F_14');
    const ksefContainer = findFirstChild(fields, 'KSeF');
    const f16Node = findFirstChild(fields, 'F_16');

    if (!f1Node || !isValidNaturalPositive(getRawText(f1Node, 'F_1'))) {
      errors.push(`${ctx}/F_1: wymagana liczba naturalna > 0 (max 14 cyfr).`);
    }

    if (Boolean(f2Node) === Boolean(f3Node)) {
      errors.push(`${ctx}: ścisły wybór xsd:choice wymaga dokładnie jednego z pól <F_2> albo <F_3>.`);
    } else if (f2Node && !isValidDateString(getRawText(f2Node, 'F_2'))) {
      errors.push(`${ctx}/F_2: nieprawidłowa data nabycia ST.`);
    } else if (f3Node && !isValidDateString(getRawText(f3Node, 'F_3'))) {
      errors.push(`${ctx}/F_3: nieprawidłowa data nabycia WNiP.`);
    }

    if (!f4Node || !isValidDateString(getRawText(f4Node, 'F_4'))) {
      errors.push(`${ctx}/F_4: nieprawidłowa data przyjęcia do używania.`);
    }

    if (f5Node) {
      const f5 = getRawText(f5Node, 'F_5');
      if (f5.length < znakowyMin || f5.length > znakowyMax || !isNormalizedToken(f5)) {
        errors.push(`${ctx}/F_5: nieprawidłowa długość lub format xsd:token.`);
      }
    }

    if (!f6Node || !allowedAcq.has(getRawText(f6Node, 'F_6'))) {
      errors.push(`${ctx}/F_6: nieprawidłowy kod sposobu nabycia.`);
    }

    if (!f7Node) {
      errors.push(`${ctx}/F_7: brak wymaganej nazwy składnika.`);
    } else {
      const f7 = getRawText(f7Node, 'F_7');
      if (f7.length < znakowyMin || f7.length > znakowyMax || !isNormalizedToken(f7)) {
        errors.push(`${ctx}/F_7: nieprawidłowa długość lub format xsd:token.`);
      }
    }

    if (f8Node) {
      const f8 = getRawText(f8Node, 'F_8');
      if (f8.length < znakowyMin || f8.length > znakowyMax || !isNormalizedToken(f8)) {
        errors.push(`${ctx}/F_8: nieprawidłowa długość lub format xsd:token.`);
      }
    }

    if (!f9Node || !isValidPercent(getRawText(f9Node, 'F_9'))) {
      errors.push(`${ctx}/F_9: stawka amortyzacyjna niezgodna z typem etd:TProcentowy (0.00–100.00).`);
    }

    if (!f10Node || !isValidDecimal(getRawText(f10Node, 'F_10'), totalDigits, fractionDigits)) {
      errors.push(`${ctx}/F_10: wartość początkowa niezgodna z typem TKwotowy.`);
    }

    if (f11Node && !isValidDecimal(getRawText(f11Node, 'F_11'), totalDigits, fractionDigits)) {
      errors.push(`${ctx}/F_11: zaktualizowana wartość niezgodna z typem TKwotowy.`);
    }

    const hasAnyDisposal = Boolean(f12Node || f13Node || f14Node || ksefContainer);
    if (hasAnyDisposal) {
      if (!f12Node || !f13Node || !f14Node) {
        errors.push(`${ctx}: grupa wykreślenia jest niepodzielna — wymagane są łącznie F_12, F_13 i F_14.`);
      } else {
        if (!isValidDateString(getRawText(f12Node, 'F_12'))) {
          errors.push(`${ctx}/F_12: nieprawidłowa data wykreślenia.`);
        }
        if (!allowedDisp.has(getRawText(f13Node, 'F_13'))) {
          errors.push(`${ctx}/F_13: nieprawidłowa przyczyna wykreślenia.`);
        }
        const f14 = getRawText(f14Node, 'F_14');
        if (f14.length < znakowyMin || f14.length > znakowyMax || !isNormalizedToken(f14)) {
          errors.push(`${ctx}/F_14: nieprawidłowa długość lub format xsd:token.`);
        }
      }

      if (ksefContainer) {
        const ksefChildren = getElementChildren(ksefContainer, 'KSeF');
        if (ksefChildren.length === 0) {
          errors.push(`${ctx}/KSeF: zakaz emitowania pustego węzła <KSeF/> (wymagany >= 1 element <F_15>).`);
        }
        for (const kChild of ksefChildren) {
          if (getTagName(kChild) !== 'F_15') {
            errors.push(`${ctx}/KSeF: niedozwolony element <${getTagName(kChild)}>, oczekiwano <F_15>.`);
            continue;
          }
          const f15 = getRawText(kChild, 'F_15');
          if (!ksefRegex.test(f15) || !isNormalizedToken(f15)) {
            errors.push(`${ctx}/KSeF/F_15: numer KSeF "${f15}" nie pasuje do wzorca XSD.`);
          }
        }
      }
    }

    if (!f16Node || !['1', '2'].includes(getRawText(f16Node, 'F_16'))) {
      errors.push(`${ctx}/F_16: wymagana wartość "1" lub "2" (etd:TWybor1_2).`);
    }
  });

  return { valid: errors.length === 0, errors };
}
