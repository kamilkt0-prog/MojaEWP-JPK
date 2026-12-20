import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Layout } from './components/Layout';
import { OnboardingModal } from './components/OnboardingModal';
import {
  addFixedAsset,
  addRevenueEntry,
  clearAllEntries,
  db,
  deleteFixedAsset,
  ensureInitialData,
  resetDemoData,
  saveSettings,
  toggleEntryStatus,
  updateFixedAsset,
} from './db/database';
import { validateFixedAsset } from './domain/jpkStValidators';
import { DEFAULT_SETTINGS, normalizeSettings } from './domain/sampleData';
import type { AppRoute, AppSettings } from './domain/types';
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

  useEffect(() => {
    void ensureInitialData().then(() => setReady(true));
  }, []);

  const rawSettings = useLiveQuery(() => db.settings.get('default'), []);
  const settings = useMemo(
    () => (rawSettings ? normalizeSettings(rawSettings) : DEFAULT_SETTINGS),
    [rawSettings],
  );
  const entries = useLiveQuery(() => db.entries.toArray(), []) ?? [];
  const fixedAssets = useLiveQuery(() => db.fixedAssets.toArray(), []) ?? [];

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

  const totalIssueCount = ewpIssues.length + stIssues.length - validateSettingsForJpk(settings).length;

  const handleSaveSettings = async (next: AppSettings) => {
    await saveSettings(next);
  };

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
        onNavigate={setActiveRoute}
        settings={settings}
        issueCount={Math.max(0, totalIssueCount)}
        onOpenOnboarding={() => setShowOnboarding(true)}
      >
        {activeRoute === 'dashboard' && (
          <DashboardPage
            settings={settings}
            entries={entries}
            fixedAssets={fixedAssets}
            issues={ewpIssues}
            onNavigate={setActiveRoute}
          />
        )}
        {activeRoute === 'ledger' && (
          <LedgerPage
            settings={settings}
            entries={entries}
            onToggleStatus={toggleEntryStatus}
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
            onAddEntry={async (entry) => {
              await addRevenueEntry(entry);
            }}
            onSaved={() => setActiveRoute('ledger')}
          />
        )}
        {activeRoute === 'jpk-center' && (
          <JpkCenterPage
            settings={settings}
            entries={entries}
            fixedAssets={fixedAssets}
            ewpIssues={ewpIssues}
            stIssues={stIssues}
          />
        )}
        {activeRoute === 'settings' && (
          <SettingsPage
            settings={settings}
            onSave={handleSaveSettings}
            onOpenOnboarding={() => setShowOnboarding(true)}
            onResetDemo={resetDemoData}
            onClearEntries={clearAllEntries}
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
