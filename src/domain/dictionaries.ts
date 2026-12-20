import type {
  AssetAcquisitionCode,
  AssetDisposalReasonCode,
  AssetKind,
  DocumentType,
  RyczaltRate,
} from './types';

export interface RateInfo {
  value: RyczaltRate;
  label: string;
  shortDesc: string;
  /** Wartość stawki w promilach (np. 5.5% = 55) do arytmetyki całkowitej. */
  permille: number;
  badgeClass: string;
}

export const RYCZALT_RATES: readonly RateInfo[] = [
  {
    value: '17',
    label: '17%',
    shortDesc: 'Wolne zawody (np. adwokat, tłumacz, księgowy)',
    permille: 170,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    value: '15',
    label: '15%',
    shortDesc: 'Usługi specjalistyczne (np. reklama, doradztwo, fotograf)',
    permille: 150,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    value: '14',
    label: '14%',
    shortDesc: 'Usługi zdrowotne, architektoniczne, inżynierskie',
    permille: 140,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: '12.5',
    label: '12,5%',
    shortDesc: 'Najem i wybrane usługi powyżej limitu 100 000 zł',
    permille: 125,
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  {
    value: '12',
    label: '12%',
    shortDesc: 'Usługi IT, programowanie, wydawanie oprogramowania',
    permille: 120,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    value: '10',
    label: '10%',
    shortDesc: 'Kupno i sprzedaż nieruchomości na własny rachunek',
    permille: 100,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    value: '8.5',
    label: '8,5%',
    shortDesc: 'Pozostałe usługi, najem do 100 000 zł',
    permille: 85,
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  {
    value: '5.5',
    label: '5,5%',
    shortDesc: 'Roboty budowlane, produkcja, transport powyżej 2 t',
    permille: 55,
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  {
    value: '3',
    label: '3%',
    shortDesc: 'Handel towarami, gastronomia, usługi produkcyjne rolne',
    permille: 30,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
] as const;

export const RYCZALT_RATE_MAP: Record<RyczaltRate, RateInfo> = Object.fromEntries(
  RYCZALT_RATES.map((r) => [r.value, r]),
) as Record<RyczaltRate, RateInfo>;

/** Kolejność kolumn w urzędowej tabeli 17-kolumnowej (Dz.U. 2025 poz. 1294). */
export const OFFICIAL_TABLE_RATES: readonly RyczaltRate[] = [
  '17',
  '15',
  '14',
  '12.5',
  '12',
  '10',
  '8.5',
  '5.5',
  '3',
] as const;

export const DOCUMENT_TYPE_LABELS: Record<
  DocumentType,
  { label: string; shortLabel: string; description: string }
> = {
  INVOICE_KSEF: {
    label: 'Faktura KSeF',
    shortLabel: 'KSeF',
    description: 'Faktura B2B wystawiona przez KSeF (wymaga numeru KSeF w K_5).',
  },
  INVOICE_NON_KSEF: {
    label: 'Faktura poza KSeF',
    shortLabel: 'Poza KSeF',
    description: 'Faktura zagraniczna lub dla osoby prywatnej bez NIP.',
  },
  FISCAL_REPORT: {
    label: 'Raport z kasy',
    shortLabel: 'Kasa',
    description: 'Raport okresowy/dobowy z kasy fiskalnej (K_5–K_7 puste).',
  },
  INTERNAL_DOC: {
    label: 'Dowód wewnętrzny',
    shortLabel: 'DW',
    description: 'Sprzedaż bez faktury/kasy (K_5–K_7 zawsze puste).',
  },
  CORRECTION: {
    label: 'Faktura korygująca',
    shortLabel: 'Korekta',
    description: 'Zmniejszenie lub zwiększenie przychodu (kwota może być ujemna).',
  },
};

export interface CountryOption {
  code: string;
  name: string;
}

/** Wybór kodów krajów zgodny ze słownikiem etd:TKodKraju w JPK_EWP(4). */
export const COUNTRY_CODES: readonly CountryOption[] = [
  { code: 'PL', name: 'Polska' },
  { code: 'DE', name: 'Niemcy' },
  { code: 'CZ', name: 'Czechy' },
  { code: 'SK', name: 'Słowacja' },
  { code: 'AT', name: 'Austria' },
  { code: 'BE', name: 'Belgia' },
  { code: 'BG', name: 'Bułgaria' },
  { code: 'HR', name: 'Chorwacja' },
  { code: 'CY', name: 'Cypr' },
  { code: 'DK', name: 'Dania' },
  { code: 'EE', name: 'Estonia' },
  { code: 'FI', name: 'Finlandia' },
  { code: 'FR', name: 'Francja' },
  { code: 'GR', name: 'Grecja' },
  { code: 'ES', name: 'Hiszpania' },
  { code: 'IE', name: 'Irlandia' },
  { code: 'LT', name: 'Litwa' },
  { code: 'LU', name: 'Luksemburg' },
  { code: 'LV', name: 'Łotwa' },
  { code: 'MT', name: 'Malta' },
  { code: 'NL', name: 'Holandia (Niderlandy)' },
  { code: 'PT', name: 'Portugalia' },
  { code: 'RO', name: 'Rumunia' },
  { code: 'SI', name: 'Słowenia' },
  { code: 'SE', name: 'Szwecja' },
  { code: 'HU', name: 'Węgry' },
  { code: 'IT', name: 'Włochy' },
  { code: 'XI', name: 'Irlandia Północna (XI)' },
  { code: 'GB', name: 'Wielka Brytania' },
  { code: 'CH', name: 'Szwajcaria' },
  { code: 'NO', name: 'Norwegia' },
  { code: 'IS', name: 'Islandia' },
  { code: 'LI', name: 'Liechtenstein' },
  { code: 'UA', name: 'Ukraina' },
  { code: 'US', name: 'Stany Zjednoczone' },
  { code: 'CA', name: 'Kanada' },
  { code: 'AU', name: 'Australia' },
  { code: 'JP', name: 'Japonia' },
  { code: 'CN', name: 'Chiny' },
  { code: 'KR', name: 'Korea Południowa' },
  { code: 'SG', name: 'Singapur' },
  { code: 'IL', name: 'Izrael' },
  { code: 'AE', name: 'Zjednoczone Emiraty Arabskie' },
  { code: 'BR', name: 'Brazylia' },
  { code: 'IN', name: 'Indie' },
  { code: 'TR', name: 'Turcja' },
  { code: 'NZ', name: 'Nowa Zelandia' },
  { code: 'MX', name: 'Meksyk' },
] as const;

export const VALID_COUNTRY_CODES = new Set(COUNTRY_CODES.map((c) => c.code));

export interface TaxOfficeOption {
  code: string;
  name: string;
}

/**
 * Słownik kodów urzędów skarbowych zgodny z kus:TKodUS
 * ze Struktura_Schemat_JPK_EWP(4)_v1-0.pdf.
 */
export const TAX_OFFICES: readonly TaxOfficeOption[] = [
  { code: '0202', name: 'Urząd Skarbowy w Bolesławcu' },
  { code: '0203', name: 'Urząd Skarbowy w Bystrzycy Kłodzkiej' },
  { code: '0204', name: 'Urząd Skarbowy w Dzierżoniowie' },
  { code: '0205', name: 'Urząd Skarbowy w Głogowie' },
  { code: '0206', name: 'Urząd Skarbowy w Jaworze' },
  { code: '0207', name: 'Urząd Skarbowy w Jeleniej Górze' },
  { code: '0208', name: 'Urząd Skarbowy w Kamiennej Górze' },
  { code: '0209', name: 'Urząd Skarbowy w Kłodzku' },
  { code: '0210', name: 'Urząd Skarbowy w Legnicy' },
  { code: '0211', name: 'Urząd Skarbowy w Lubaniu' },
  { code: '0212', name: 'Urząd Skarbowy w Lubinie' },
  { code: '0213', name: 'Urząd Skarbowy w Lwówku Śląskim' },
  { code: '0214', name: 'Urząd Skarbowy w Miliczu' },
  { code: '0215', name: 'Urząd Skarbowy w Nowej Rudzie' },
  { code: '0216', name: 'Urząd Skarbowy w Oleśnicy' },
  { code: '0217', name: 'Urząd Skarbowy w Oławie' },
  { code: '0218', name: 'Urząd Skarbowy w Strzelinie' },
  { code: '0219', name: 'Urząd Skarbowy w Środzie Śląskiej' },
  { code: '0220', name: 'Urząd Skarbowy w Świdnicy' },
  { code: '0221', name: 'Urząd Skarbowy w Trzebnicy' },
  { code: '0222', name: 'Urząd Skarbowy w Wałbrzychu' },
  { code: '0223', name: 'Urząd Skarbowy w Wołowie' },
  { code: '0224', name: 'Urząd Skarbowy Wrocław-Fabryczna' },
  { code: '0225', name: 'Urząd Skarbowy Wrocław-Krzyki' },
  { code: '0226', name: 'Urząd Skarbowy Wrocław-Psie Pole' },
  { code: '0227', name: 'Urząd Skarbowy Wrocław-Stare Miasto' },
  { code: '0228', name: 'Urząd Skarbowy Wrocław-Śródmieście' },
  { code: '0229', name: 'Pierwszy Urząd Skarbowy we Wrocławiu' },
  { code: '0230', name: 'Urząd Skarbowy w Ząbkowicach Śląskich' },
  { code: '0231', name: 'Urząd Skarbowy w Zgorzelcu' },
  { code: '0232', name: 'Urząd Skarbowy w Złotoryi' },
  { code: '0233', name: 'Urząd Skarbowy w Górze' },
  { code: '0234', name: 'Urząd Skarbowy w Polkowicach' },
  { code: '0404', name: 'Pierwszy Urząd Skarbowy w Bydgoszczy' },
  { code: '0405', name: 'Drugi Urząd Skarbowy w Bydgoszczy' },
  { code: '0406', name: 'Trzeci Urząd Skarbowy w Bydgoszczy' },
  { code: '0408', name: 'Urząd Skarbowy w Grudziądzu' },
  { code: '0409', name: 'Urząd Skarbowy w Inowrocławiu' },
  { code: '0416', name: 'Pierwszy Urząd Skarbowy w Toruniu' },
  { code: '0417', name: 'Drugi Urząd Skarbowy w Toruniu' },
  { code: '0420', name: 'Urząd Skarbowy we Włocławku' },
  { code: '0610', name: 'Pierwszy Urząd Skarbowy w Lublinie' },
  { code: '0611', name: 'Drugi Urząd Skarbowy w Lublinie' },
  { code: '0612', name: 'Trzeci Urząd Skarbowy w Lublinie' },
  { code: '0620', name: 'Urząd Skarbowy w Zamościu' },
  { code: '0802', name: 'Urząd Skarbowy w Gorzowie Wielkopolskim' },
  { code: '0808', name: 'Pierwszy Urząd Skarbowy w Zielonej Górze' },
  { code: '0809', name: 'Drugi Urząd Skarbowy w Zielonej Górze' },
  { code: '1008', name: 'Pierwszy Urząd Skarbowy Łódź-Bałuty' },
  { code: '1009', name: 'Drugi Urząd Skarbowy Łódź-Bałuty' },
  { code: '1010', name: 'Pierwszy Urząd Skarbowy Łódź-Górna' },
  { code: '1011', name: 'Drugi Urząd Skarbowy Łódź-Górna' },
  { code: '1012', name: 'Urząd Skarbowy Łódź-Polesie' },
  { code: '1013', name: 'Urząd Skarbowy Łódź-Śródmieście' },
  { code: '1014', name: 'Urząd Skarbowy Łódź-Widzew' },
  { code: '1207', name: 'Pierwszy Urząd Skarbowy Kraków' },
  { code: '1208', name: 'Urząd Skarbowy Kraków-Krowodrza' },
  { code: '1209', name: 'Urząd Skarbowy Kraków-Nowa Huta' },
  { code: '1210', name: 'Urząd Skarbowy Kraków-Podgórze' },
  { code: '1211', name: 'Urząd Skarbowy Kraków-Prądnik' },
  { code: '1212', name: 'Urząd Skarbowy Kraków-Stare Miasto' },
  { code: '1213', name: 'Urząd Skarbowy Kraków-Śródmieście' },
  { code: '1217', name: 'Urząd Skarbowy w Nowym Sączu' },
  { code: '1223', name: 'Pierwszy Urząd Skarbowy w Tarnowie' },
  { code: '1224', name: 'Drugi Urząd Skarbowy w Tarnowie' },
  { code: '1228', name: 'Drugi Urząd Skarbowy Kraków' },
  { code: '1407', name: 'Urząd Skarbowy w Grodzisku Mazowieckim' },
  { code: '1409', name: 'Urząd Skarbowy w Legionowie' },
  { code: '1417', name: 'Urząd Skarbowy w Otwocku' },
  { code: '1418', name: 'Urząd Skarbowy w Piasecznie' },
  { code: '1419', name: 'Urząd Skarbowy w Płocku' },
  { code: '1421', name: 'Urząd Skarbowy w Pruszkowie' },
  { code: '1424', name: 'Pierwszy Urząd Skarbowy w Radomiu' },
  { code: '1425', name: 'Drugi Urząd Skarbowy w Radomiu' },
  { code: '1426', name: 'Urząd Skarbowy w Siedlcach' },
  { code: '1431', name: 'Urząd Skarbowy Warszawa-Bemowo' },
  { code: '1432', name: 'Urząd Skarbowy Warszawa-Bielany' },
  { code: '1433', name: 'Urząd Skarbowy Warszawa-Mokotów' },
  { code: '1434', name: 'Urząd Skarbowy Warszawa-Praga' },
  { code: '1435', name: 'Pierwszy Urząd Skarbowy Warszawa-Śródmieście' },
  { code: '1436', name: 'Drugi Urząd Skarbowy Warszawa-Śródmieście' },
  { code: '1437', name: 'Urząd Skarbowy Warszawa-Targówek' },
  { code: '1438', name: 'Urząd Skarbowy Warszawa-Ursynów' },
  { code: '1439', name: 'Urząd Skarbowy Warszawa-Wawer' },
  { code: '1440', name: 'Urząd Skarbowy Warszawa-Wola' },
  { code: '1442', name: 'Urząd Skarbowy w Wołominie' },
  { code: '1449', name: 'Trzeci Urząd Skarbowy Warszawa-Śródmieście' },
  { code: '1609', name: 'Pierwszy Urząd Skarbowy w Opolu' },
  { code: '1610', name: 'Drugi Urząd Skarbowy w Opolu' },
  { code: '1816', name: 'Pierwszy Urząd Skarbowy w Rzeszowie' },
  { code: '1822', name: 'Drugi Urząd Skarbowy w Rzeszowie' },
  { code: '2003', name: 'Pierwszy Urząd Skarbowy w Białymstoku' },
  { code: '2004', name: 'Drugi Urząd Skarbowy w Białymstoku' },
  { code: '2205', name: 'Pierwszy Urząd Skarbowy w Gdańsku' },
  { code: '2206', name: 'Drugi Urząd Skarbowy w Gdańsku' },
  { code: '2207', name: 'Trzeci Urząd Skarbowy w Gdańsku' },
  { code: '2208', name: 'Pierwszy Urząd Skarbowy w Gdyni' },
  { code: '2209', name: 'Drugi Urząd Skarbowy w Gdyni' },
  { code: '2216', name: 'Urząd Skarbowy w Słupsku' },
  { code: '2217', name: 'Urząd Skarbowy w Sopocie' },
  { code: '2403', name: 'Pierwszy Urząd Skarbowy w Bielsku-Białej' },
  { code: '2404', name: 'Drugi Urząd Skarbowy w Bielsku-Białej' },
  { code: '2409', name: 'Pierwszy Urząd Skarbowy w Częstochowie' },
  { code: '2410', name: 'Drugi Urząd Skarbowy w Częstochowie' },
  { code: '2412', name: 'Pierwszy Urząd Skarbowy w Gliwicach' },
  { code: '2413', name: 'Drugi Urząd Skarbowy w Gliwicach' },
  { code: '2416', name: 'Pierwszy Urząd Skarbowy w Katowicach' },
  { code: '2417', name: 'Drugi Urząd Skarbowy w Katowicach' },
  { code: '2429', name: 'Urząd Skarbowy w Sosnowcu' },
  { code: '2431', name: 'Urząd Skarbowy w Tychach' },
  { code: '2433', name: 'Urząd Skarbowy w Zabrzu' },
  { code: '2604', name: 'Pierwszy Urząd Skarbowy w Kielcach' },
  { code: '2605', name: 'Drugi Urząd Skarbowy w Kielcach' },
  { code: '2805', name: 'Urząd Skarbowy w Elblągu' },
  { code: '2813', name: 'Urząd Skarbowy w Olsztynie' },
  { code: '3007', name: 'Pierwszy Urząd Skarbowy w Kaliszu' },
  { code: '3008', name: 'Drugi Urząd Skarbowy w Kaliszu' },
  { code: '3020', name: 'Urząd Skarbowy Poznań-Grunwald' },
  { code: '3021', name: 'Urząd Skarbowy Poznań-Jeżyce' },
  { code: '3022', name: 'Urząd Skarbowy Poznań-Nowe Miasto' },
  { code: '3023', name: 'Pierwszy Urząd Skarbowy w Poznaniu' },
  { code: '3025', name: 'Urząd Skarbowy Poznań-Winogrady' },
  { code: '3026', name: 'Urząd Skarbowy Poznań-Wilda' },
  { code: '3210', name: 'Pierwszy Urząd Skarbowy w Koszalinie' },
  { code: '3211', name: 'Drugi Urząd Skarbowy w Koszalinie' },
  { code: '3215', name: 'Pierwszy Urząd Skarbowy w Szczecinie' },
  { code: '3216', name: 'Drugi Urząd Skarbowy w Szczecinie' },
  { code: '3217', name: 'Trzeci Urząd Skarbowy w Szczecinie' },
] as const;

export const VALID_TAX_OFFICE_CODES = new Set(TAX_OFFICES.map((o) => o.code));

export function getTaxOfficeName(code: string): string {
  return TAX_OFFICES.find((o) => o.code === code)?.name ?? `Kod urzędu: ${code}`;
}

export const ASSET_KIND_LABELS: Record<
  AssetKind,
  { label: string; shortLabel: string; xmlField: 'F_2' | 'F_3'; description: string }
> = {
  ST: {
    label: 'Środek trwały (F_2)',
    shortLabel: 'ST',
    xmlField: 'F_2',
    description: 'Data nabycia lub wytworzenia środka trwałego (pole F_2 w JPK_ST).',
  },
  WNIP: {
    label: 'WNiP (F_3)',
    shortLabel: 'WNiP',
    xmlField: 'F_3',
    description: 'Data nabycia wartości niematerialnej i prawnej lub zakończenia prac rozwojowych (pole F_3).',
  },
};

export const ASSET_ACQUISITION_LABELS: Record<AssetAcquisitionCode, string> = {
  S: 'S — umowa sprzedaży',
  D: 'D — darowizna',
  N: 'N — wkład niepieniężny',
  W: 'W — wytworzenie',
  F: 'F — faktura VAT',
  I: 'I — inne',
};

export const ASSET_DISPOSAL_REASON_LABELS: Record<AssetDisposalReasonCode, string> = {
  S: 'S — sprzedaż',
  X: 'X — stwierdzenie niedoboru',
  K: 'K — kradzież',
  D: 'D — darowizna',
  N: 'N — wkład niepieniężny',
  I: 'I — inne',
};

/** Czytelne polskie nazwy sposobów nabycia (bez technicznych kodów XML) do tabel urzędowych i PDF. */
export const ASSET_ACQUISITION_PLAIN_LABELS: Record<AssetAcquisitionCode, string> = {
  S: 'Umowa sprzedaży',
  D: 'Darowizna',
  N: 'Wkład niepieniężny',
  W: 'Wytworzenie',
  F: 'Faktura VAT',
  I: 'Inne',
};

/** Czytelne polskie nazwy przyczyn wykreślenia (bez technicznych kodów XML) do tabel urzędowych i PDF. */
export const ASSET_DISPOSAL_PLAIN_LABELS: Record<AssetDisposalReasonCode, string> = {
  S: 'Sprzedaż',
  X: 'Stwierdzenie niedoboru',
  K: 'Kradzież',
  D: 'Darowizna',
  N: 'Wkład niepieniężny',
  I: 'Inne',
};

export const COMMON_DEPRECIATION_PRESETS: readonly {
  bps: number;
  label: string;
  hint: string;
}[] = [
  { bps: 1400, label: '14%', hint: 'Maszyny budowlane' },
  { bps: 2000, label: '20%', hint: 'Samochody / urządzenia' },
  { bps: 3000, label: '30%', hint: 'Komputery' },
  { bps: 5000, label: '50%', hint: 'Oprogramowanie / WNiP' },
  { bps: 0, label: '0%', hint: 'Bez amortyzacji (np. grunt)' },
] as const;
