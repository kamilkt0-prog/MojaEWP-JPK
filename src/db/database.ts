import Dexie, { type Table } from 'dexie';
import { DEFAULT_SETTINGS, normalizeSettings, SAMPLE_ENTRIES } from '../domain/sampleData';
import type { AppSettings, RevenueEntry } from '../domain/types';

export class MojaEwpDatabase extends Dexie {
  settings!: Table<AppSettings, 'default'>;
  entries!: Table<RevenueEntry, string>;

  constructor() {
    super('MojaEwpJpkDb');
    this.version(1).stores({
      settings: 'id',
      entries: 'id, lp, revenueDate, entryDate, documentNumber, documentType, status',
    });
  }
}

export const db = new MojaEwpDatabase();

let initPromise: Promise<void> | null = null;

/**
 * Inicjalizuje lokalną bazę danych przy pierwszym uruchomieniu:
 * zapisuje domyślny profil (JDG, miesięcznie, 5,5%) i przykładowe wpisy testowe.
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

export async function resetDemoData(): Promise<void> {
  await db.transaction('rw', db.settings, db.entries, async () => {
    await db.settings.clear();
    await db.entries.clear();
    await db.settings.put(DEFAULT_SETTINGS);
    await db.entries.bulkPut([...SAMPLE_ENTRIES]);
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
