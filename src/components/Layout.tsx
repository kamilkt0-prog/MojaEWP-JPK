import { useEffect, useState, type ReactNode } from 'react';
import {
  Clock,
  FileCode2,
  LayoutDashboard,
  ListChecks,
  Plus,
  PlusCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { formatPolishDateTime, resolveAppNow } from '../domain/appClock';
import type { AppRoute, AppSettings } from '../domain/types';

interface LayoutProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  settings: AppSettings;
  issueCount: number;
  editingEntrySummary?: string | null;
  onOpenOnboarding: () => void;
  children: ReactNode;
}

const ROUTE_META: Record<AppRoute, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Pulpit',
    subtitle: 'Podsumowanie przychodów, ryczałtu i gotowości JPK_EWP(4)',
  },
  ledger: {
    title: 'Ewidencja Przychodów',
    subtitle: 'Widok codzienny i urzędowa tabela 17-kolumnowa (Dz.U. 2025 poz. 1294)',
  },
  'fixed-assets': {
    title: 'Wykaz ST i WNiP',
    subtitle: 'Środki trwałe oraz wartości niematerialne i prawne (JPK_ST(1) — węzeł EWP)',
  },
  'quick-add': {
    title: 'Szybki wpis',
    subtitle: 'Dodaj nowy dokument przychodu dopasowany do Twoich ustawień',
  },
  'jpk-center': {
    title: 'Centrum JPK_EWP(4)',
    subtitle: 'Audyt przedwysyłkowy, zestawienie pod PIT-28 i eksport XML',
  },
  settings: {
    title: 'Ustawienia',
    subtitle: 'Profil firmy, ulubione stawki i moduły opcjonalne',
  },
};

export function Layout({
  activeRoute,
  onNavigate,
  settings,
  issueCount,
  editingEntrySummary,
  onOpenOnboarding,
  children,
}: LayoutProps) {
  const [deviceTick, setDeviceTick] = useState(() => new Date());

  useEffect(() => {
    if (settings.clock.mode !== 'AUTO') return;
    const id = window.setInterval(() => setDeviceTick(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [settings.clock.mode]);

  const appNow = resolveAppNow(settings.clock, deviceTick);
  const isManualClock = settings.clock.mode === 'MANUAL';
  const desktopNavItems: Array<{
    id: AppRoute;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Pulpit', icon: LayoutDashboard },
    { id: 'ledger', label: 'Ewidencja', icon: ListChecks },
    { id: 'fixed-assets', label: 'Środki trwałe (ST)', icon: Truck },
    { id: 'quick-add', label: 'Szybki wpis', icon: PlusCircle },
    {
      id: 'jpk-center',
      label: 'Centrum JPK',
      icon: FileCode2,
      badge: issueCount > 0 ? issueCount : undefined,
    },
    { id: 'settings', label: 'Ustawienia', icon: Settings },
  ];

  // Dolny pasek mobilny: 5 wygodnych przycisków (Ustawienia w górnym pasku telefonu)
  const mobileNavItems: Array<{
    id: AppRoute;
    mobileLabel: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', mobileLabel: 'Pulpit', icon: LayoutDashboard },
    { id: 'ledger', mobileLabel: 'Ewidencja', icon: ListChecks },
    { id: 'quick-add', mobileLabel: 'Dodaj', icon: PlusCircle },
    { id: 'fixed-assets', mobileLabel: 'Majątek ST', icon: Truck },
    {
      id: 'jpk-center',
      mobileLabel: 'JPK',
      icon: FileCode2,
      badge: issueCount > 0 ? issueCount : undefined,
    },
  ];

  const meta =
    activeRoute === 'quick-add' && editingEntrySummary
      ? {
          title: 'Edycja wpisu w ewidencji',
          subtitle: `Edytujesz ${editingEntrySummary} — zmiany zapiszą się w bazie i Dzienniku zmian`,
        }
      : ROUTE_META[activeRoute];
  const entityLabel =
    settings.entityType === 'OSOBA_FIZYCZNA'
      ? `${settings.firstName} ${settings.lastName}`.trim() || 'JDG'
      : settings.fullName.trim() || 'Spółka';

  return (
    <div className="flex min-h-dvh w-full bg-[#F8FAFC] text-slate-900">
      {/* Pasek boczny — Desktop (lg+) */}
      <aside className="no-print hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-68 lg:flex-col bg-[#0F2942] text-white">
        <div className="flex items-center gap-3 px-6 py-6 border-b border-white/10">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold tracking-tight">
              MojaEWP-JPK
            </div>
            <div className="text-xs text-slate-300">
              Ryczałt • v1-0
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Nawigacja główna">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-white/14 text-white shadow-sm ring-1 ring-white/15'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-5 w-5 ${
                      isActive ? 'text-teal-300' : 'text-slate-400 group-hover:text-teal-300'
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-300/30">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="rounded-xl bg-white/8 p-3.5 text-xs">
            <div className="font-semibold text-white truncate">{entityLabel}</div>
            <div className="mt-0.5 text-slate-300 tabular-nums">
              NIP: {settings.nip || 'nie ustawiono'}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-teal-300">
              <span className="h-2 w-2 rounded-full bg-teal-400" />
              Dane zapisane lokalnie (offline)
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="mt-2.5 flex w-full items-center justify-between gap-1.5 rounded-lg bg-white/8 px-2 py-1.5 text-left text-[11px] text-slate-200 transition hover:bg-white/14"
              title="Kliknij, aby zmienić datę i godzinę aplikacji w Ustawieniach"
            >
              <span className="flex items-center gap-1.5 tabular-nums">
                <Clock className="h-3 w-3 text-teal-300" />
                {formatPolishDateTime(appNow)}
              </span>
              {isManualClock && (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 ring-1 ring-amber-300/30">
                  Ręczny
                </span>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Główny obszar treści */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-68">
        {/* Górny pasek mobilny z bezpiecznym marginesem iPhone */}
        <header className="no-print sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden safe-top">
          <div className="flex h-14 items-center justify-between safe-x">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F2942] text-teal-300">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900">
                  {meta.title}
                </div>
                <div className="text-[11px] text-slate-500">MojaEWP-JPK • Ryczałt</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Sparkles className="h-3.5 w-3.5 text-teal-600" />
                Kreator
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                aria-label="Ustawienia"
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                  activeRoute === 'settings'
                    ? 'border-[#0F2942] bg-[#0F2942] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Nagłówek desktopowy */}
        <header className="no-print hidden lg:flex lg:items-center lg:justify-between border-b border-slate-200/80 bg-white px-8 py-5">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {meta.title}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">{meta.subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-teal-600" />
              Kreator firmy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quick-add')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#163B5E]"
            >
              <Plus className="h-4 w-4" />
              Dodaj przychód
            </button>
          </div>
        </header>

        {/* Pasek informacyjny o danych przykładowych */}
        {settings.isDemoData && (
          <div className="no-print border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 lg:px-8">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Tryb demonstracyjny:</strong> widzisz przykładowe wpisy testowe, zapisane lokalnie w Twojej przeglądarce (IndexedDB).
              </span>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="font-semibold text-amber-950 underline underline-offset-2 hover:text-amber-700"
              >
                Zmień ustawienia lub wyczyść dane
              </button>
            </div>
          </div>
        )}

        {/* Treść wybranego ekranu */}
        <main className="print-full mx-auto w-full max-w-7xl flex-1 safe-x py-5 lg:px-8 lg:py-7 mobile-content-pad lg:pb-10">
          {children}
        </main>
      </div>

      {/* Dolna nawigacja mobilna z bezpiecznym marginesem iPhone */}
      <nav
        aria-label="Nawigacja mobilna"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden safe-bottom"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-1 pt-1.5 pb-1.5">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            const isCenterAdd = item.id === 'quick-add';

            if (isCenterAdd) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="flex flex-col items-center justify-center gap-0.5 pb-0.5"
                >
                  <span
                    className={`-mt-6 flex h-12 w-12 items-center justify-center rounded-2xl shadow-lg ring-4 ring-white transition ${
                      isActive
                        ? 'bg-teal-600 text-white'
                        : 'bg-[#0F2942] text-white active:scale-95'
                    }`}
                  >
                    <Plus className="h-6 w-6" />
                  </span>
                  <span
                    className={`text-[10px] font-semibold ${
                      isActive ? 'text-teal-700' : 'text-slate-600'
                    }`}
                  >
                    {item.mobileLabel}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 transition ${
                  isActive ? 'text-[#0F2942]' : 'text-slate-500'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {item.badge !== undefined && (
                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[10px] ${
                    isActive ? 'font-semibold text-[#0F2942]' : 'font-medium'
                  }`}
                >
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
