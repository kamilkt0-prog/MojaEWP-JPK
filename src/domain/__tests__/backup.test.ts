import { describe, expect, it } from 'vitest';
import {
  createBackupPayload,
  parseAndValidateBackupJson,
  serializeBackupJson,
} from '../backup';
import {
  DEFAULT_SETTINGS,
  SAMPLE_ENTRIES,
  SAMPLE_FIXED_ASSETS,
} from '../sampleData';
import type { AuditLogEntry } from '../types';

const sampleAuditLog: AuditLogEntry[] = [
  {
    id: 'audit-1',
    timestamp: '2027-01-10T10:00:00.000Z',
    entityType: 'REVENUE_ENTRY',
    entityId: 'e-1',
    action: 'CREATE',
    summary: 'Dodano przychód FV/01/2027 (Lp. 1) — 12 500,00 zł',
  },
];

describe('Kopia zapasowa JSON i ścisła walidacja Zod', () => {
  it('poprawnie zapisuje i odtwarza pełną kopię zapasową (round-trip)', () => {
    const payload = createBackupPayload({
      settings: DEFAULT_SETTINGS,
      entries: SAMPLE_ENTRIES,
      fixedAssets: SAMPLE_FIXED_ASSETS,
      auditLogs: sampleAuditLog,
      exportedAt: '2027-02-01T12:00:00.000Z',
    });
    const json = serializeBackupJson(payload);
    const parsed = parseAndValidateBackupJson(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.data.app).toBe('MojaEWP-JPK');
    expect(parsed.data.schemaVersion).toBe(1);
    expect(parsed.data.entries).toHaveLength(SAMPLE_ENTRIES.length);
    expect(parsed.data.fixedAssets).toHaveLength(SAMPLE_FIXED_ASSETS.length);
    expect(parsed.data.auditLogs).toHaveLength(1);
    expect(parsed.data.settings.zus).toEqual(DEFAULT_SETTINGS.zus);
  });

  it('odrzuca uszkodzony plik JSON', () => {
    const parsed = parseAndValidateBackupJson('{ uszkodzony json');
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('nie jest poprawnym plikiem JSON');
  });

  it('odrzuca obcy plik JSON lub błędną wersję schematu kopii', () => {
    const foreign = parseAndValidateBackupJson(JSON.stringify({ app: 'InnaAplikacja' }));
    expect(foreign.ok).toBe(false);

    const payload = createBackupPayload({
      settings: DEFAULT_SETTINGS,
      entries: [],
      fixedAssets: [],
      auditLogs: [],
    });
    const wrongVer = parseAndValidateBackupJson(
      JSON.stringify({ ...payload, schemaVersion: 99 }),
    );
    expect(wrongVer.ok).toBe(false);
  });

  it('odrzuca kopię zawierającą kwoty zmiennoprzecinkowe (float zamiast groszy)', () => {
    const payload = createBackupPayload({
      settings: DEFAULT_SETTINGS,
      entries: [
        {
          ...SAMPLE_ENTRIES[0]!,
          lines: [{ rate: '5.5', amountGrosze: 123.45 }],
        },
      ],
      fixedAssets: [],
      auditLogs: [],
    });
    const parsed = parseAndValidateBackupJson(serializeBackupJson(payload));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain('całkowitą');
  });

  it('odrzuca kopię z nieprawidłową stawką amortyzacyjną F_9 > 10000 lub złą stawką ryczałtu', () => {
    const badBps = createBackupPayload({
      settings: DEFAULT_SETTINGS,
      entries: [],
      fixedAssets: [{ ...SAMPLE_FIXED_ASSETS[0]!, depreciationRateBps: 10_500 }],
      auditLogs: [],
    });
    expect(parseAndValidateBackupJson(serializeBackupJson(badBps)).ok).toBe(false);

    const badRate = createBackupPayload({
      settings: DEFAULT_SETTINGS,
      entries: [
        {
          ...SAMPLE_ENTRIES[0]!,
          lines: [{ rate: '9' as unknown as '5.5', amountGrosze: 10_000 }],
        },
      ],
      fixedAssets: [],
      auditLogs: [],
    });
    expect(parseAndValidateBackupJson(serializeBackupJson(badRate)).ok).toBe(false);
  });
});
