/**
 * 9 urzędowych stawek ryczałtu ze słownika tns:TStawkaPodatku w JPK_EWP(4).
 * Zawsze kropka jako separator dziesiętny.
 */
export type RyczaltRate =
  | '17'
  | '15'
  | '14'
  | '12.5'
  | '12'
  | '10'
  | '8.5'
  | '5.5'
  | '3';

export type DocumentType =
  | 'INVOICE_KSEF'      // Faktura ustrukturyzowana KSeF (wymaga K_5 + K_6/K_7 dla B2B)
  | 'INVOICE_NON_KSEF'  // Faktura spoza KSeF (zagraniczna, B2C bez NIP itp.)
  | 'FISCAL_REPORT'     // Raport okresowy/dobowy z kasy fiskalnej (K_5, K_6, K_7 puste!)
  | 'INTERNAL_DOC'      // Dowód wewnętrzny (K_5, K_6, K_7 puste!)
  | 'CORRECTION';       // Faktura korygująca (kwota może być ujemna)

export interface RevenueLine {
  rate: RyczaltRate;        // -> K_9
  amountGrosze: number;     // Kwota przychodu w PLN w groszach (integer) -> K_8
  description?: string;     // Roboczy opis pozycji (nie trafia do XML)
}

export interface CurrencyInfo {
  code: string;               // np. 'EUR', 'USD', 'GBP'
  foreignAmountCents: number; // Kwota w walucie obcej w centach/setnych (integer)
  nbpRate: number;            // Średni kurs NBP (metadane informacyjne)
  nbpTableNumber: string;     // np. '012/A/NBP/2027'
  nbpRateDate: string;        // Ostatni dzień roboczy przed revenueDate (YYYY-MM-DD)
}

export interface RevenueEntry {
  id: string;
  lp: number;                     // -> K_1 (ciągła numeracja w roku podatkowym)
  entryDate: string;              // -> K_2 (YYYY-MM-DD, data wpisu)
  revenueDate: string;            // -> K_3 (YYYY-MM-DD, data uzyskania przychodu)
  documentNumber: string;         // -> K_4 (1–256 znaków)
  documentType: DocumentType;
  ksefNumber?: string;            // -> K_5 (opcjonalny w XSD, wymagany merytorycznie dla KSeF)
  contractorCountryCode?: string; // -> K_6 (kod kraju etd:TKodKraju, puste dla kasy/DW/B2C bez NIP)
  contractorTaxId?: string;       // -> K_7 (NIP kontrahenta bez kresek, nigdy PESEL!)
  contractorName?: string;        // Pole pomocnicze UI (nie trafia do XML)
  currency?: CurrencyInfo;        // Opcjonalne metadane dla walut obcych
  lines: RevenueLine[];           // 1 lub więcej stawek ryczałtu
  notes?: string;                 // -> K_10 (Uwagi, 1–256 znaków)
  paymentReceivedDate?: string;   // Dla Kasowego PIT / rozliczeń kwartalnych
  status: 'ACTIVE' | 'CANCELLED'; // Anulowane nigdy nie trafiają jako K_8 = 0 do XML
  createdAt: string;              // ISO timestamp
  updatedAt: string;              // ISO timestamp
}

export type EntityType = 'OSOBA_FIZYCZNA' | 'OSOBA_NIEFIZYCZNA';

export type SettlementFrequency = 'MONTHLY' | 'QUARTERLY';

export interface OptionalModules {
  fiscalCashRegister: boolean; // Kasa fiskalna (domyślnie false)
  foreignCurrencies: boolean;  // Waluty obce i kursy NBP (domyślnie false)
  kasowyPit: boolean;          // Metoda kasowa PIT (domyślnie false)
}

export interface ZusDeductionSettings {
  enabled: boolean;            // czy uwzględniać odliczenie ZUS w szacowanym ryczałcie
  socialMonthlyGrosze: number; // 100% odliczenia (składki społeczne, bez Funduszu Pracy)
  healthMonthlyGrosze: number; // pełna miesięczna składka zdrowotna (aplikacja odlicza 50%)
}

export interface AppSettings {
  id: 'default';
  entityType: EntityType;
  nip: string;
  firstName: string;       // dla OsobaFizyczna (etd:ImiePierwsze, max 30)
  lastName: string;        // dla OsobaFizyczna (etd:Nazwisko, max 81)
  birthDate: string;       // dla OsobaFizyczna (etd:DataUrodzenia, YYYY-MM-DD)
  fullName: string;        // dla OsobaNiefizyczna (PelnaNazwa, max 240)
  email: string;           // opcjonalnie (3–255 znaków)
  phone: string;           // opcjonalnie (1–16 znaków)
  taxOfficeCode: string;   // 4-cyfrowy kod kus:TKodUS (zawsze urząd właściwy dla PIT)
  settlementFrequency: SettlementFrequency;
  favoriteRates: RyczaltRate[];
  modules: OptionalModules;
  zus: ZusDeductionSettings;
  onboardingCompleted: boolean;
  taxYear: number;
  isDemoData: boolean;
}

export type JpkCelZlozenia = '0' | '1' | '2';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  entryId?: string;
  field?: string;
  message: string;
}

export interface JpkXmlRow {
  k1: number;
  k2: string;
  k3: string;
  k4: string;
  k5?: string;
  k6?: string;
  k7?: string;
  k8Grosze: number;
  k8Formatted: string;
  k9: RyczaltRate;
  k10?: string;
}

export type JpkGenerationResult =
  | {
      ok: true;
      xml: string;
      rows: JpkXmlRow[];
      rowCount: number;
      totalRevenueGrosze: number;
      totalRevenueFormatted: string;
      rateBreakdownGrosze: Record<RyczaltRate, number>;
    }
  | {
      ok: false;
      errors: ValidationIssue[];
    };

export type AppRoute =
  | 'dashboard'
  | 'ledger'
  | 'quick-add'
  | 'jpk-center'
  | 'settings';
