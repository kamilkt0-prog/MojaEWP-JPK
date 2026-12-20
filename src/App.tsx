import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Layout } from './components/Layout';
import { OnboardingModal } from './components/OnboardingModal';
import {
  addFixedAsset,
  addRevenueEntry,
  addUpoRecord,
  clearAllEntries,
  db,
  deleteFixedAsset,
  deleteUpoRecord,
  ensureInitialData,
  exportFullBackup,
  importFullBackup,
  resetDemoData,
  saveSettings,
  toggleEntryStatus,
  updateFixedAsset,
  updateRevenueEntry,
} from './db/database';
import { validateFixedAsset } from './domain/jpkStValidators';
import { DEFAULT_SETTINGS, normalizeSettings } from './domain/sampleData';
import type { AppRoute, AppSettings, RevenueEntry } from './domain/types';
import { validateEntry, validateSettingsForJpk } from './domain/validators';
import { DashboardPage } from './pages/DashboardPage';
import { FixedAssetsPage } from './pages/FixedAssetsPage';
import { JpkCenterPage } from './pages/JpkCenterPage';
import { LedgerPage } from './pages/LedgerPage';
import { QuickAddPage } from './pages/QuickAddPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  const [ready, setReady] = useState(false);
  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [editingEntry, setEditingEntry] = useState<RevenueEntry | null>(null);
  const [lastEditedNotice, setLastEditedNotice] = useState<{
    entryId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    void ensureInitialData().then(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!lastEditedNotice) return;
    const timer = window.setTimeout(() => setLastEditedNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [lastEditedNotice]);

  const rawSettings = useLiveQuery(() => db.settings.get('default'), []);
  const settings = useMemo(
    () => (rawSettings ? normalizeSettings(rawSettings) : DEFAULT_SETTINGS),
    [rawSettings],
  );
  const entries = useLiveQuery(() => db.entries.toArray(), []) ?? [];
  const fixedAssets = useLiveQuery(() => db.fixedAssets.toArray(), []) ?? [];
  const auditLogs =
    useLiveQuery(() => db.auditLogs.orderBy('timestamp').reverse().toArray(), []) ?? [];
  const upoRecords =
    useLiveQuery(() => db.upoVault.orderBy('uploadedAt').reverse().toArray(), []) ?? [];

  const ewpIssues = useMemo(() => {
    const list = [...validateSettingsForJpk(settings)];
    for (const entry of entries) {
      list.push(...validateEntry(entry, entries));
    }
    return list;
  }, [settings, entries]);

  const stIssues = useMemo(() => {
    const list = [...validateSettingsForJpk(settings)];
    for (const asset of fixedAssets) {
      list.push(...validateFixedAsset(asset, fixedAssets));
    }
    return list;
  }, [settings, fixedAssets]);

  const totalIssueCount =
    ewpIssues.length + stIssues.length - validateSettingsForJpk(settings).length;

  const handleSaveSettings = async (next: AppSettings) => {
    await saveSettings(next);
  };

  const handleNavigate = (route: AppRoute) => {
    if (route === 'quick-add') {
      setEditingEntry(null);
    }
    setActiveRoute(route);
  };

  const handleEditEntry = (entry: RevenueEntry) => {
    setEditingEntry(entry);
    setActiveRoute('quick-add');
  };

  const editingEntrySummary = editingEntry
    ? `${editingEntry.documentNumber} (Lp. ${editingEntry.lp})`
    : null;

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] text-slate-600">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-3 border-slate-200 border-t-[#0F2942]" />
          <p className="mt-3 text-sm font-medium">Uruchamianie MojaEWP-JPK…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Layout
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        settings={settings}
        issueCount={Math.max(0, totalIssueCount)}
        editingEntrySummary={editingEntrySummary}
        onOpenOnboarding={() => setShowOnboarding(true)}
      >
        {activeRoute === 'dashboard' && (
          <DashboardPage
            settings={settings}
            entries={entries}
            issues={ewpIssues}
            onNavigate={handleNavigate}
          />
        )}
        {activeRoute === 'ledger' && (
          <LedgerPage
            settings={settings}
            entries={entries}
            lastEditedNotice={lastEditedNotice}
            onDismissNotice={() => setLastEditedNotice(null)}
            onToggleStatus={toggleEntryStatus}
            onEditEntry={handleEditEntry}
          />
        )}
        {activeRoute === 'fixed-assets' && (
          <FixedAssetsPage
            settings={settings}
            assets={fixedAssets}
            onAdd={async (asset) => {
              await addFixedAsset(asset);
            }}
            onUpdate={updateFixedAsset}
            onDelete={deleteFixedAsset}
          />
        )}
        {activeRoute === 'quick-add' && (
          <QuickAddPage
            settings={settings}
            existingEntries={entries}
            editingEntry={editingEntry}
            onAddEntry={async (entry) => {
              await addRevenueEntry(entry);
            }}
            onUpdateEntry={async (updated) => {
              await updateRevenueEntry(updated);
              setLastEditedNotice({
                entryId: updated.id,
                message: `Zapisano zmiany we wpisie ${updated.documentNumber} (Lp. ${updated.lp}).`,
              });
            }}
            onSaved={() => {
              setEditingEntry(null);
              setActiveRoute('ledger');
            }}
            onCancel={() => {
              setEditingEntry(null);
              setActiveRoute('ledger');
            }}
          />
        )}
        {activeRoute === 'jpk-center' && (
          <JpkCenterPage
            settings={settings}
            entries={entries}
            fixedAssets={fixedAssets}
            ewpIssues={ewpIssues}
            stIssues={stIssues}
            upoRecords={upoRecords}
            onSaveUpo={async (record) => {
              await addUpoRecord(record);
            }}
            onDeleteUpo={deleteUpoRecord}
            onFixRevenueEntry={(entryId) => {
              const target = entries.find((e) => e.id === entryId);
              if (target) {
                handleEditEntry(target);
              } else {
                setActiveRoute('ledger');
              }
            }}
            onFixFixedAsset={() => setActiveRoute('fixed-assets')}
            onFixSettings={() => setActiveRoute('settings')}
          />
        )}
        {activeRoute === 'settings' && (
          <SettingsPage
            settings={settings}
            auditLogs={auditLogs}
            onSave={handleSaveSettings}
            onOpenOnboarding={() => setShowOnboarding(true)}
            onResetDemo={resetDemoData}
            onClearEntries={clearAllEntries}
            onExportBackup={exportFullBackup}
            onImportBackup={importFullBackup}
          />
        )}
      </Layout>

      {showOnboarding && (
        <OnboardingModal
          settings={settings}
          onSave={handleSaveSettings}
          onClose={() => setShowOnboarding(false)}
        />
      )}
    </>
  );
}
export default App;
