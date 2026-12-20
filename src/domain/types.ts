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

export interface AppClockSettings {
  mode: 'AUTO' | 'MANUAL';
  /** Lokalna data i godzina w formacie "YYYY-MM-DDTHH:mm" gdy mode === 'MANUAL'. */
  manualDateTime?: string;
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
  clock: AppClockSettings;
  onboardingCompleted: boolean;
  taxYear: number;
  isDemoData: boolean;
  googleDriveClientId?: string;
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

export type AssetKind = 'ST' | 'WNIP';

/** Słownik tns:TNabycia ze schematu JPK_ST(1) v1-2 */
export type AssetAcquisitionCode = 'S' | 'D' | 'N' | 'W' | 'F' | 'I';

/** Słownik tns:TWykreslenie ze schematu JPK_ST(1) v1-2 */
export type AssetDisposalReasonCode = 'S' | 'X' | 'K' | 'D' | 'N' | 'I';

/** Słownik etd:TWybor1_2 (F_16: 1 = TAK, 2 = NIE) */
export type AssetReclassification = '1' | '2';

export interface AssetDisposalInfo {
  date: string;                    // -> F_12 (RRRR-MM-DD)
  reason: AssetDisposalReasonCode; // -> F_13
  documentNumber: string;          // -> F_14 (1–256 znaków)
  ksefNumbers: string[];           // -> KSeF/F_15 (opcjonalne, 1..∞ gdy podane)
}

export interface FixedAssetEntry {
  id: string;
  lp: number;                         // -> F_1 (TNaturalnyJPK > 0)
  assetKind: AssetKind;               // 'ST' -> F_2, 'WNIP' -> F_3 (ścisły choice!)
  acquisitionDate: string;            // -> F_2 albo F_3 (RRRR-MM-DD)
  acceptanceDate: string;             // -> F_4 (RRRR-MM-DD)
  acceptanceDocumentNumber?: string;  // -> F_5 (opcjonalne, 1–256 znaków)
  acquisitionType: AssetAcquisitionCode; // -> F_6
  name: string;                       // -> F_7 (1–256 znaków)
  kstSymbol?: string;                 // -> F_8 (opcjonalne, 1–256 znaków)
  /** Stawka amortyzacji w setnych procenta (0–10000), np. 2000 = 20.00%, 3333 = 33.33%. Zero float! */
  depreciationRateBps: number;        // -> F_9 (etd:TProcentowy)
  initialValueGrosze: number;         // -> F_10 (w groszach, integer)
  updatedInitialValueGrosze?: number; // -> F_11 (opcjonalne, w groszach, integer)
  disposal?: AssetDisposalInfo;       // -> F_12..F_14 + opcjonalne KSeF/F_15
  reclassification: AssetReclassification; // -> F_16 (domyślnie '2')
  createdAt: string;
  updatedAt: string;
}

export type JpkStGenerationResult =
  | {
      ok: true;
      xml: string;
      rowCount: number;
      activeCount: number;
      disposedCount: number;
      totalInitialValueGrosze: number;
      totalActiveInitialValueGrosze: number;
      totalEffectiveActiveValueGrosze: number;
    }
  | {
      ok: false;
      errors: ValidationIssue[];
    };

export type AppRoute =
  | 'dashboard'
  | 'ledger'
  | 'fixed-assets'
  | 'quick-add'
  | 'jpk-center'
  | 'settings';

export type AuditEntityType =
  | 'REVENUE_ENTRY'
  | 'FIXED_ASSET'
  | 'SETTINGS'
  | 'BACKUP'
  | 'UPO';

export interface UpoRecord {
  id: string;
  jpkType: 'JPK_EWP' | 'JPK_ST';
  taxYear: number;
  celZlozenia: JpkCelZlozenia;
  dateFrom: string;
  dateTo: string;
  xmlFileName: string;
  xmlSha256: string;
  upoFileName: string;
  upoMimeType: string;
  upoContentBase64: string;
  upoSizeBytes: number;
  referenceNumber?: string;
  uploadedAt: string;
  notes?: string;
}

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'CANCEL'
  | 'RESTORE'
  | 'DELETE'
  | 'BACKUP_EXPORT'
  | 'BACKUP_IMPORT'
  | 'RESET_DEMO'
  | 'CLEAR';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  summary: string;
  details?: string;
}

export interface BackupPayload {
  schemaVersion: 1;
  app: 'MojaEWP-JPK';
  exportedAt: string;
  settings: AppSettings;
  entries: RevenueEntry[];
  fixedAssets: FixedAssetEntry[];
  auditLogs: AuditLogEntry[];
  upoVault: UpoRecord[];
}
