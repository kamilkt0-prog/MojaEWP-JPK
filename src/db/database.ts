import Dexie, { type Table } from 'dexie';
import { createBackupPayload } from '../domain/backup';
import { describeRevenueEntryChanges } from '../domain/entryDiff';
import { formatGroszePln, getEntryTotalGrosze } from '../domain/money';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  SAMPLE_ENTRIES,
  SAMPLE_FIXED_ASSETS,
} from '../domain/sampleData';
import type {
  AppSettings,
  AuditAction,
  AuditEntityType,
  AuditLogEntry,
  BackupPayload,
  FixedAssetEntry,
  RevenueEntry,
  UpoRecord,
} from '../domain/types';

export class MojaEwpDatabase extends Dexie {
  settings!: Table<AppSettings, 'default'>;
  entries!: Table<RevenueEntry, string>;
  fixedAssets!: Table<FixedAssetEntry, string>;
  auditLogs!: Table<AuditLogEntry, string>;
  upoVault!: Table<UpoRecord, string>;

  constructor() {
    super('MojaEwpJpkDb');
    this.version(1).stores({
      settings: 'id',
      entries: 'id, lp, revenueDate, entryDate, documentNumber, documentType, status',
    });
    this.version(2).stores({
      settings: 'id',
      entries: 'id, lp, revenueDate, entryDate, documentNumber, documentType, status',
      fixedAssets: 'id, lp, assetKind, acceptanceDate, acquisitionType',
    });
    this.version(3).stores({
      settings: 'id',
      entries: 'id, lp, revenueDate, entryDate, documentNumber, documentType, status',
      fixedAssets: 'id, lp, assetKind, acceptanceDate, acquisitionType',
      auditLogs: 'id, timestamp, entityType, entityId, action',
    });
    this.version(4).stores({
      settings: 'id',
      entries: 'id, lp, revenueDate, entryDate, documentNumber, documentType, status',
      fixedAssets: 'id, lp, assetKind, acceptanceDate, acquisitionType',
      auditLogs: 'id, timestamp, entityType, entityId, action',
      upoVault: 'id, jpkType, taxYear, uploadedAt',
    });
  }
}

export const db = new MojaEwpDatabase();

function createAuditEvent(
  entityType: AuditEntityType,
  entityId: string,
  action: AuditAction,
  summary: string,
  details?: string,
  timestamp = new Date().toISOString(),
): AuditLogEntry {
  return {
    id: crypto.randomUUID(),
    timestamp,
    entityType,
    entityId,
    action,
    summary,
    details,
  };
}

let initPromise: Promise<void> | null = null;

/**
 * Inicjalizuje lokalną bazę danych przy pierwszym uruchomieniu oraz bezpiecznie
 * migruje starsze zapisy (dodając pole `zus`, wykaz ST/WNiP i pierwszy wpis AuditLog).
 */
export function ensureInitialData(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const existingSettings = await db.settings.get('default');
      if (!existingSettings) {
        await db.settings.put(DEFAULT_SETTINGS);
      } else if (!existingSettings.zus) {
        await db.settings.put(normalizeSettings(existingSettings));
      }

      const entryCount = await db.entries.count();
      if (entryCount === 0 && !existingSettings) {
        await db.entries.bulkPut([...SAMPLE_ENTRIES]);
      }

      const assetCount = await db.fixedAssets.count();
      const shouldSeedAssets =
        !existingSettings || (existingSettings.isDemoData && assetCount === 0);
      if (assetCount === 0 && shouldSeedAssets) {
        await db.fixedAssets.bulkPut([...SAMPLE_FIXED_ASSETS]);
      }

      if (!existingSettings) {
        await db.auditLogs.add(
          createAuditEvent(
            'SETTINGS',
            'default',
            'CREATE',
            'Zainicjowano lokalną bazę danych (dane przykładowe)',
            `Utworzono ${SAMPLE_ENTRIES.length} przychodów i ${SAMPLE_FIXED_ASSETS.length} składników ST/WNiP.`,
          ),
        );
      }
    })();
  }
  return initPromise;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.settings, db.auditLogs, async () => {
    await db.settings.put(settings);
    await db.auditLogs.add(
      createAuditEvent(
        'SETTINGS',
        'default',
        'UPDATE',
        'Zapisano ustawienia profilu firmy i modułów',
        `NIP: ${settings.nip || '—'} • US: ${settings.taxOfficeCode} • ${settings.settlementFrequency === 'MONTHLY' ? 'miesięcznie' : 'kwartalnie'}`,
        now,
      ),
    );
  });
}

export async function addRevenueEntry(
  entry: Omit<RevenueEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
): Promise<RevenueEntry> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.entries, db.auditLogs, async () => {
    const existing = await db.entries.toArray();
    const maxLp = existing.reduce((max, item) => Math.max(max, item.lp), 0);
    const created: RevenueEntry = {
      ...entry,
      id: crypto.randomUUID(),
      lp: maxLp + 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.entries.add(created);
    const total = formatGroszePln(getEntryTotalGrosze(created));
    await db.auditLogs.add(
      createAuditEvent(
        'REVENUE_ENTRY',
        created.id,
        'CREATE',
        `Dodano przychód ${created.documentNumber} (Lp. ${created.lp}) — ${total}`,
        `Data przychodu (K_3): ${created.revenueDate} • Liczba stawek: ${created.lines.length}`,
        now,
      ),
    );
    return created;
  });
}

export async function updateRevenueEntry(entry: RevenueEntry): Promise<void> {
  const now = new Date().toISOString();
  const updated: RevenueEntry = { ...entry, updatedAt: now };
  await db.transaction('rw', db.entries, db.auditLogs, async () => {
    const previous = await db.entries.get(entry.id);
    const changes = previous ? describeRevenueEntryChanges(previous, updated) : [];
    await db.entries.put(updated);
    const total = formatGroszePln(getEntryTotalGrosze(updated));
    const details =
      changes.length > 0 ? changes.join(' • ') : 'Zapisano bez zmian wartości';
    await db.auditLogs.add(
      createAuditEvent(
        'REVENUE_ENTRY',
        updated.id,
        'UPDATE',
        `Zaktualizowano wpis ${updated.documentNumber} (Lp. ${updated.lp}) — ${total}`,
        details,
        now,
      ),
    );
  });
}

export async function toggleEntryStatus(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.entries, db.auditLogs, async () => {
    const entry = await db.entries.get(id);
    if (!entry) return;
    const nextStatus = entry.status === 'ACTIVE' ? 'CANCELLED' : 'ACTIVE';
    await db.entries.update(id, {
      status: nextStatus,
      updatedAt: now,
    });
    const action: AuditAction = nextStatus === 'CANCELLED' ? 'CANCEL' : 'RESTORE';
    const summary =
      nextStatus === 'CANCELLED'
        ? `Anulowano wpis ${entry.documentNumber} (Lp. ${entry.lp})`
        : `Przywrócono wpis ${entry.documentNumber} (Lp. ${entry.lp})`;
    await db.auditLogs.add(
      createAuditEvent(
        'REVENUE_ENTRY',
        entry.id,
        action,
        summary,
        nextStatus === 'CANCELLED'
          ? 'Wpis zostanie pominięty przy eksporcie XML i PDF.'
          : 'Wpis znów jest aktywny w ewidencji.',
        now,
      ),
    );
  });
}

export async function addFixedAsset(
  asset: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
): Promise<FixedAssetEntry> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.fixedAssets, db.auditLogs, async () => {
    const existing = await db.fixedAssets.toArray();
    const maxLp = existing.reduce((max, item) => Math.max(max, item.lp), 0);
    const created: FixedAssetEntry = {
      ...asset,
      id: crypto.randomUUID(),
      lp: maxLp + 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.fixedAssets.add(created);
    await db.auditLogs.add(
      createAuditEvent(
        'FIXED_ASSET',
        created.id,
        'CREATE',
        `Dodano składnik ${created.assetKind === 'ST' ? 'ST' : 'WNiP'}: ${created.name} (Lp. ${created.lp})`,
        `Wartość początkowa: ${formatGroszePln(created.initialValueGrosze)}`,
        now,
      ),
    );
    return created;
  });
}

export async function updateFixedAsset(asset: FixedAssetEntry): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.fixedAssets, db.auditLogs, async () => {
    await db.fixedAssets.put({
      ...asset,
      updatedAt: now,
    });
    await db.auditLogs.add(
      createAuditEvent(
        'FIXED_ASSET',
        asset.id,
        'UPDATE',
        `Zaktualizowano składnik ${asset.assetKind === 'ST' ? 'ST' : 'WNiP'}: ${asset.name} (Lp. ${asset.lp})`,
        `Wartość początkowa: ${formatGroszePln(asset.initialValueGrosze)}`,
        now,
      ),
    );
  });
}

export async function deleteFixedAsset(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.fixedAssets, db.auditLogs, async () => {
    const existing = await db.fixedAssets.get(id);
    await db.fixedAssets.delete(id);
    if (existing) {
      await db.auditLogs.add(
        createAuditEvent(
          'FIXED_ASSET',
          existing.id,
          'DELETE',
          `Usunięto składnik z wykazu: ${existing.name} (Lp. ${existing.lp})`,
          undefined,
          now,
        ),
      );
    }
  });
}

export async function resetDemoData(): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    db.settings,
    db.entries,
    db.fixedAssets,
    db.auditLogs,
    async () => {
      await db.settings.clear();
      await db.entries.clear();
      await db.fixedAssets.clear();
      await db.settings.put(DEFAULT_SETTINGS);
      await db.entries.bulkPut([...SAMPLE_ENTRIES]);
      await db.fixedAssets.bulkPut([...SAMPLE_FIXED_ASSETS]);
      await db.auditLogs.add(
        createAuditEvent(
          'BACKUP',
          'demo-reset',
          'RESET_DEMO',
          'Przywrócono przykładowe dane testowe (historia zmian zachowana)',
          `Wczytano ${SAMPLE_ENTRIES.length} przychodów i ${SAMPLE_FIXED_ASSETS.length} składników ST/WNiP.`,
          now,
        ),
      );
    },
  );
}

export async function clearAllEntries(): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    db.settings,
    db.entries,
    db.fixedAssets,
    db.auditLogs,
    async () => {
      const entriesCount = await db.entries.count();
      const assetsCount = await db.fixedAssets.count();
      await db.entries.clear();
      await db.fixedAssets.clear();
      const s = await db.settings.get('default');
      if (s) {
        await db.settings.put({ ...s, isDemoData: false });
      }
      await db.auditLogs.add(
        createAuditEvent(
          'REVENUE_ENTRY',
          'all-entries',
          'CLEAR',
          `Wyczyszczono wszystkie wpisy: ${entriesCount} przychodów i ${assetsCount} składników ST/WNiP`,
          'Historia zmian (Audit Log) pozostała nienaruszona.',
          now,
        ),
      );
    },
  );
}

export async function clearAllFixedAssets(): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.fixedAssets, db.auditLogs, async () => {
    const count = await db.fixedAssets.count();
    await db.fixedAssets.clear();
    await db.auditLogs.add(
      createAuditEvent(
        'FIXED_ASSET',
        'all-assets',
        'CLEAR',
        `Wyczyszczono wykaz środków trwałych i WNiP (${count})`,
        undefined,
        now,
      ),
    );
  });
}

export async function addUpoRecord(
  record: Omit<UpoRecord, 'id' | 'uploadedAt'>,
): Promise<UpoRecord> {
  const now = new Date().toISOString();
  const created: UpoRecord = {
    ...record,
    id: crypto.randomUUID(),
    uploadedAt: now,
  };
  await db.transaction('rw', db.upoVault, db.auditLogs, async () => {
    await db.upoVault.add(created);
    await db.auditLogs.add(
      createAuditEvent(
        'UPO',
        created.id,
        'CREATE',
        `Zarchiwizowano UPO w Sejfie: ${created.upoFileName} (${created.jpkType} ${created.taxYear})`,
        `Powiązano z ${created.xmlFileName} • SHA-256: ${created.xmlSha256.slice(0, 12)}…`,
        now,
      ),
    );
  });
  return created;
}

export async function deleteUpoRecord(id: string): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.upoVault, db.auditLogs, async () => {
    const existing = await db.upoVault.get(id);
    await db.upoVault.delete(id);
    if (existing) {
      await db.auditLogs.add(
        createAuditEvent(
          'UPO',
          existing.id,
          'DELETE',
          `Usunięto UPO z Sejfu: ${existing.upoFileName}`,
          `${existing.jpkType} ${existing.taxYear} (${existing.dateFrom} — ${existing.dateTo})`,
          now,
        ),
      );
    }
  });
}

export async function exportFullBackup(): Promise<BackupPayload> {
  const now = new Date().toISOString();
  return db.transaction(
    'rw',
    db.settings,
    db.entries,
    db.fixedAssets,
    db.auditLogs,
    db.upoVault,
    async () => {
      const rawSettings = await db.settings.get('default');
      const settings = rawSettings ? normalizeSettings(rawSettings) : DEFAULT_SETTINGS;
      const entries = await db.entries.toArray();
      const fixedAssets = await db.fixedAssets.toArray();
      const upoVault = await db.upoVault.toArray();

      const exportEvent = createAuditEvent(
        'BACKUP',
        'json-export',
        'BACKUP_EXPORT',
        'Wyeksportowano kopię zapasową JSON',
        `${entries.length} przychodów • ${fixedAssets.length} ST/WNiP • ${upoVault.length} UPO`,
        now,
      );
      await db.auditLogs.add(exportEvent);
      const auditLogs = await db.auditLogs.toArray();

      return createBackupPayload({
        settings,
        entries,
        fixedAssets,
        auditLogs,
        upoVault,
        exportedAt: now,
      });
    },
  );
}

export async function importFullBackup(payload: BackupPayload): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    db.settings,
    db.entries,
    db.fixedAssets,
    db.auditLogs,
    db.upoVault,
    async () => {
      await db.settings.clear();
      await db.entries.clear();
      await db.fixedAssets.clear();
      await db.auditLogs.clear();
      await db.upoVault.clear();

      await db.settings.put(normalizeSettings(payload.settings));
      if (payload.entries.length > 0) {
        await db.entries.bulkPut(payload.entries);
      }
      if (payload.fixedAssets.length > 0) {
        await db.fixedAssets.bulkPut(payload.fixedAssets);
      }
      if (payload.auditLogs.length > 0) {
        await db.auditLogs.bulkPut(payload.auditLogs);
      }
      if (payload.upoVault.length > 0) {
        await db.upoVault.bulkPut(payload.upoVault);
      }

      const exportedDate = payload.exportedAt.slice(0, 10);
      await db.auditLogs.add(
        createAuditEvent(
          'BACKUP',
          'json-import',
          'BACKUP_IMPORT',
          `Odtworzono kopię zapasową z ${exportedDate}: ${payload.entries.length} przychodów, ${payload.fixedAssets.length} ST/WNiP, ${payload.upoVault.length} UPO`,
          `Zachowano ${payload.auditLogs.length} archiwalnych wpisów dziennika zmian.`,
          now,
        ),
      );
    },
  );
}
