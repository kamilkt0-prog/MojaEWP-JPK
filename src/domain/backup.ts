import { z } from 'zod';
import { normalizeSettings } from './sampleData';
import type {
  AppSettings,
  AuditLogEntry,
  BackupPayload,
  FixedAssetEntry,
  RevenueEntry,
  UpoRecord,
} from './types';

const safeIntegerSchema = z
  .number()
  .int('Kwota musi być liczbą całkowitą w groszach.')
  .refine((v) => Number.isSafeInteger(v), 'Wartość wykracza poza bezpieczny zakres całkowity.');

const ryczaltRateSchema = z.enum([
  '17',
  '15',
  '14',
  '12.5',
  '12',
  '10',
  '8.5',
  '5.5',
  '3',
]);

const documentTypeSchema = z.enum([
  'INVOICE_KSEF',
  'INVOICE_NON_KSEF',
  'FISCAL_REPORT',
  'INTERNAL_DOC',
  'CORRECTION',
]);

const revenueLineSchema = z.object({
  rate: ryczaltRateSchema,
  amountGrosze: safeIntegerSchema,
  description: z.string().optional(),
});

const currencyInfoSchema = z.object({
  code: z.string().min(3).max(10),
  foreignAmountCents: safeIntegerSchema,
  nbpRate: z.number().finite().positive(),
  nbpTableNumber: z.string(),
  nbpRateDate: z.string(),
});

const revenueEntrySchema = z.object({
  id: z.string().min(1),
  lp: safeIntegerSchema.refine((v) => v > 0, 'Pole lp musi być > 0.'),
  entryDate: z.string().min(1),
  revenueDate: z.string().min(1),
  documentNumber: z.string().min(1),
  documentType: documentTypeSchema,
  ksefNumber: z.string().optional(),
  contractorCountryCode: z.string().optional(),
  contractorTaxId: z.string().optional(),
  contractorName: z.string().optional(),
  currency: currencyInfoSchema.optional(),
  lines: z.array(revenueLineSchema).min(1),
  notes: z.string().optional(),
  paymentReceivedDate: z.string().optional(),
  status: z.enum(['ACTIVE', 'CANCELLED']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const assetDisposalSchema = z.object({
  date: z.string(),
  reason: z.enum(['S', 'X', 'K', 'D', 'N', 'I']),
  documentNumber: z.string(),
  ksefNumbers: z.array(z.string()),
});

const fixedAssetSchema = z.object({
  id: z.string().min(1),
  lp: safeIntegerSchema.refine((v) => v > 0, 'Pole lp musi być > 0.'),
  assetKind: z.enum(['ST', 'WNIP']),
  acquisitionDate: z.string().min(1),
  acceptanceDate: z.string().min(1),
  acceptanceDocumentNumber: z.string().optional(),
  acquisitionType: z.enum(['S', 'D', 'N', 'W', 'F', 'I']),
  name: z.string().min(1),
  kstSymbol: z.string().optional(),
  depreciationRateBps: z
    .number()
    .int('Stawka amortyzacyjna (F_9) musi być liczbą całkowitą w setnych procenta.')
    .min(0)
    .max(10_000),
  initialValueGrosze: safeIntegerSchema.refine((v) => v >= 0),
  updatedInitialValueGrosze: safeIntegerSchema.refine((v) => v >= 0).optional(),
  disposal: assetDisposalSchema.optional(),
  reclassification: z.enum(['1', '2']),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const auditLogEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().min(1),
  entityType: z.enum(['REVENUE_ENTRY', 'FIXED_ASSET', 'SETTINGS', 'BACKUP', 'UPO']),
  entityId: z.string().min(1),
  action: z.enum([
    'CREATE',
    'UPDATE',
    'CANCEL',
    'RESTORE',
    'DELETE',
    'BACKUP_EXPORT',
    'BACKUP_IMPORT',
    'RESET_DEMO',
    'CLEAR',
  ]),
  summary: z.string().min(1),
  details: z.string().optional(),
});

const appSettingsSchema = z.object({
  id: z.literal('default'),
  entityType: z.enum(['OSOBA_FIZYCZNA', 'OSOBA_NIEFIZYCZNA']),
  nip: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: z.string(),
  fullName: z.string(),
  email: z.string(),
  phone: z.string(),
  taxOfficeCode: z.string(),
  settlementFrequency: z.enum(['MONTHLY', 'QUARTERLY']),
  favoriteRates: z.array(ryczaltRateSchema).min(1),
  modules: z.object({
    fiscalCashRegister: z.boolean(),
    foreignCurrencies: z.boolean(),
    kasowyPit: z.boolean(),
  }),
  zus: z
    .object({
      enabled: z.boolean(),
      socialMonthlyGrosze: safeIntegerSchema.refine((v) => v >= 0),
      healthMonthlyGrosze: safeIntegerSchema.refine((v) => v >= 0),
    })
    .optional(),
  clock: z
    .object({
      mode: z.enum(['AUTO', 'MANUAL']),
      manualDateTime: z.string().optional(),
    })
    .optional(),
  onboardingCompleted: z.boolean(),
  taxYear: safeIntegerSchema.refine((v) => v >= 2020 && v <= 2050),
  isDemoData: z.boolean(),
  googleDriveClientId: z.string().optional(),
});

const upoRecordSchema = z.object({
  id: z.string().min(1),
  jpkType: z.enum(['JPK_EWP', 'JPK_ST']),
  taxYear: safeIntegerSchema.refine((v) => v >= 2020 && v <= 2050),
  celZlozenia: z.enum(['0', '1', '2']),
  dateFrom: z.string().min(1),
  dateTo: z.string().min(1),
  xmlFileName: z.string().min(1),
  xmlSha256: z.string().min(1),
  upoFileName: z.string().min(1),
  upoMimeType: z.string().min(1),
  upoContentBase64: z.string().min(1),
  upoSizeBytes: safeIntegerSchema.refine((v) => v >= 0),
  referenceNumber: z.string().optional(),
  uploadedAt: z.string().min(1),
  notes: z.string().optional(),
});

export const BackupPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  app: z.literal('MojaEWP-JPK'),
  exportedAt: z.string().min(1),
  settings: appSettingsSchema,
  entries: z.array(revenueEntrySchema),
  fixedAssets: z.array(fixedAssetSchema),
  auditLogs: z.array(auditLogEntrySchema).default([]),
  upoVault: z.array(upoRecordSchema).default([]),
});

export function createBackupPayload(params: {
  settings: AppSettings;
  entries: readonly RevenueEntry[];
  fixedAssets: readonly FixedAssetEntry[];
  auditLogs: readonly AuditLogEntry[];
  upoVault?: readonly UpoRecord[];
  exportedAt?: string;
}): BackupPayload {
  return {
    schemaVersion: 1,
    app: 'MojaEWP-JPK',
    exportedAt: params.exportedAt ?? new Date().toISOString(),
    settings: params.settings,
    entries: [...params.entries],
    fixedAssets: [...params.fixedAssets],
    auditLogs: [...params.auditLogs],
    upoVault: [...(params.upoVault ?? [])],
  };
}

export function serializeBackupJson(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export type BackupParseResult =
  | { ok: true; data: BackupPayload }
  | { ok: false; error: string };

/**
 * Parsuje i ściśle waliduje plik kopii zapasowej JSON (Zod).
 * Blokuje obce pliki, uszkodzony JSON oraz kwoty zmiennoprzecinkowe (float zamiast groszy).
 */
export function parseAndValidateBackupJson(rawText: string): BackupParseResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'Wybrany plik nie jest poprawnym plikiem JSON.',
    };
  }

  const result = BackupPayloadSchema.safeParse(parsedJson);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join('.') || 'kopia';
    const msg = firstIssue?.message || 'niezgodna struktura danych';
    return {
      ok: false,
      error: `Plik kopii zapasowej jest nieprawidłowy (${path}: ${msg}). Sprawdź, czy pochodzi z aplikacji MojaEWP-JPK.`,
    };
  }

  const normalizedSettings = normalizeSettings(
    result.data.settings as Partial<AppSettings>,
  );

  return {
    ok: true,
    data: {
      schemaVersion: result.data.schemaVersion,
      app: result.data.app,
      exportedAt: result.data.exportedAt,
      settings: normalizedSettings,
      entries: result.data.entries,
      fixedAssets: result.data.fixedAssets,
      auditLogs: result.data.auditLogs,
      upoVault: result.data.upoVault,
    },
  };
}
