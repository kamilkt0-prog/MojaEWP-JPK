import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  SAMPLE_ENTRIES,
  SAMPLE_FIXED_ASSETS,
} from '../domain/sampleData';
import type { AppSettings, FixedAssetEntry, RevenueEntry } from '../domain/types';

export class MojaEwpDatabase extends Dexie {
  settings!: Table<AppSettings, 'default'>;
  entries!: Table<RevenueEntry, string>;
  fixedAssets!: Table<FixedAssetEntry, string>;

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
  }
}

export const db = new MojaEwpDatabase();

let initPromise: Promise<void> | null = null;

/**
 * Inicjalizuje lokalną bazę danych przy pierwszym uruchomieniu oraz bezpiecznie
 * migruje starsze zapisy (dodając pole `zus` i przykładowy wykaz ST/WNiP).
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
    })();
  }
  return initPromise;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.settings.put(settings);
}

export async function addRevenueEntry(
  entry: Omit<RevenueEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
): Promise<RevenueEntry> {
  const existing = await db.entries.toArray();
  const maxLp = existing.reduce((max, item) => Math.max(max, item.lp), 0);
  const now = new Date().toISOString();
  const created: RevenueEntry = {
    ...entry,
    id: crypto.randomUUID(),
    lp: maxLp + 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.entries.add(created);
  return created;
}

export async function toggleEntryStatus(id: string): Promise<void> {
  const entry = await db.entries.get(id);
  if (!entry) return;
  await db.entries.update(id, {
    status: entry.status === 'ACTIVE' ? 'CANCELLED' : 'ACTIVE',
    updatedAt: new Date().toISOString(),
  });
}

export async function addFixedAsset(
  asset: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
): Promise<FixedAssetEntry> {
  const existing = await db.fixedAssets.toArray();
  const maxLp = existing.reduce((max, item) => Math.max(max, item.lp), 0);
  const now = new Date().toISOString();
  const created: FixedAssetEntry = {
    ...asset,
    id: crypto.randomUUID(),
    lp: maxLp + 1,
    createdAt: now,
    updatedAt: now,
  };
  await db.fixedAssets.add(created);
  return created;
}

export async function updateFixedAsset(asset: FixedAssetEntry): Promise<void> {
  await db.fixedAssets.put({
    ...asset,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteFixedAsset(id: string): Promise<void> {
  await db.fixedAssets.delete(id);
}

export async function resetDemoData(): Promise<void> {
  await db.transaction('rw', db.settings, db.entries, db.fixedAssets, async () => {
    await db.settings.clear();
    await db.entries.clear();
    await db.fixedAssets.clear();
    await db.settings.put(DEFAULT_SETTINGS);
    await db.entries.bulkPut([...SAMPLE_ENTRIES]);
    await db.fixedAssets.bulkPut([...SAMPLE_FIXED_ASSETS]);
  });
}

export async function clearAllEntries(): Promise<void> {
  await db.transaction('rw', db.settings, db.entries, async () => {
    await db.entries.clear();
    const s = await db.settings.get('default');
    if (s) {
      await db.settings.put({ ...s, isDemoData: false });
    }
  });
}

export async function clearAllFixedAssets(): Promise<void> {
  await db.fixedAssets.clear();
}
