import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileCode2,
  HeartPulse,
  Plus,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import { DOCUMENT_TYPE_LABELS, RYCZALT_RATE_MAP } from '../domain/dictionaries';
import {
  calculateEstimatedRyczalt,
  calculateHealthThresholdProgress,
  formatGroszePln,
  getEntryTotalGrosze,
  getNext20thDeadlineInfo,
  sumGrosze,
} from '../domain/money';
import type {
  AppRoute,
  AppSettings,
  FixedAssetEntry,
  RevenueEntry,
  ValidationIssue,
} from '../domain/types';

interface DashboardPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  fixedAssets: FixedAssetEntry[];
  issues: ValidationIssue[];
  onNavigate: (route: AppRoute) => void;
}

export function DashboardPage({
  settings,
  entries,
  fixedAssets,
  issues,
  onNavigate,
}: DashboardPageProps) {
  const activeEntries = entries.filter((e) => e.status === 'ACTIVE');
  const activeAssets = fixedAssets.filter((a) => !a.disposal);
  const activeAssetsValueGrosze = sumGrosze(
    activeAssets.map((a) => a.updatedInitialValueGrosze ?? a.initialValueGrosze),
  );
  const annualRevenueGrosze = sumGrosze(activeEntries.map(getEntryTotalGrosze));

  // Wyliczenie ryczałtu w groszach wyłącznie w arytmetyce całkowitej (z opcjonalnym ZUS)
  const estimate = calculateEstimatedRyczalt(entries, settings.zus);

  const health = calculateHealthThresholdProgress(annualRevenueGrosze);
  const deadline = getNext20thDeadlineInfo(new Date(), settings.settlementFrequency);

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  const recentEntries = [...entries]
    .sort((a, b) => b.revenueDate.localeCompare(a.revenueDate) || b.lp - a.lp)
    .slice(0, 5);

  const periodLabel =
    settings.settlementFrequency === 'MONTHLY'
      ? 'Bieżący okres (rozliczenie miesięczne)'
      : 'Bieżący okres (rozliczenie kwartalne)';

  return (
    <div className="space-y-6">
      {/* Karta powitalna */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F2942] via-[#153B5E] to-[#0F5A58] p-5 text-white shadow-sm sm:p-6">
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-1 text-xs font-medium text-teal-100 ring-1 ring-white/15">
              <CalendarClock className="h-3.5 w-3.5" />
              Termin {deadline.deadlineDate}
              {deadline.wasShifted ? ' (art. 12 § 5 OP)' : ''} • {deadline.label}
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">
              {settings.entityType === 'OSOBA_FIZYCZNA'
                ? `Dzień dobry, ${settings.firstName || 'Przedsiębiorco'}`
                : settings.fullName || 'Panel ewidencji spółki'}
            </h2>
            <p className="mt-1 text-sm text-slate-200">
              {periodLabel} • Ulubione stawki:{' '}
              <span className="font-semibold text-white">
                {settings.favoriteRates.map((r) => RYCZALT_RATE_MAP[r].label).join(', ')}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('quick-add')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2942] shadow-sm transition hover:bg-teal-50"
            >
              <Plus className="h-4 w-4" />
              Dodaj przychód
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jpk-center')}
              className="inline-flex items-center gap-2 rounded-xl bg-white/12 px-4 py-2.5 text-sm font-medium text-white ring-1 ring-white/25 transition hover:bg-white/20"
            >
              <FileCode2 className="h-4 w-4" />
              Podgląd JPK_EWP
            </button>
          </div>
        </div>
      </section>

      {/* 4 karty KPI */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Przychód {settings.taxYear}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatGroszePln(annualRevenueGrosze)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {activeEntries.length} aktywnych dokumentów (anulowane pominięte)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Szacowany ryczałt
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-[#0F2942]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          {estimate.zusApplied && (
            <div className="mt-2">
              <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                Po odliczeniu ZUS
              </span>
            </div>
          )}
          <div
            className={`${estimate.zusApplied ? 'mt-1.5' : 'mt-3'} text-2xl font-bold tracking-tight text-slate-900 tabular-nums`}
          >
            {formatGroszePln(
              estimate.zusApplied
                ? estimate.taxAfterZusRoundedGrosze
                : estimate.taxBeforeZusRoundedGrosze,
            )}
          </div>
          {estimate.zusApplied ? (
            <div className="mt-1 text-xs text-slate-500 tabular-nums">
              Odliczono ZUS: {formatGroszePln(estimate.appliedDeductionGrosze)} (
              {estimate.activeMonthsCount} mies.) • Bez ZUS:{' '}
              {formatGroszePln(estimate.taxBeforeZusRoundedGrosze)}
            </div>
          ) : (
            <div className="mt-1 flex flex-col gap-1 text-xs text-slate-500">
              <span className="tabular-nums">
                Przed zaokr. do pełnych zł:{' '}
                {formatGroszePln(estimate.taxBeforeZusRawGrosze)}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-1 self-start font-medium text-teal-700 hover:text-teal-800"
              >
                Skonfiguruj ZUS w Ustawieniach <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Najbliższy termin
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {deadline.deadlineDate}
          </div>
          <div className="mt-1 space-y-1 text-xs text-slate-500">
            <div>
              {deadline.label} —{' '}
              {settings.settlementFrequency === 'MONTHLY'
                ? 'zapłata ryczałtu i wpis do ewidencji'
                : 'uzupełnienie ewidencji za poprzedni miesiąc'}
            </div>
            {deadline.shiftSummary && (
              <div className="rounded-lg bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-900">
                {deadline.shiftSummary}
              </div>
            )}
            {deadline.quarterlyTaxDeadlineDate && (
              <div className="text-[11px] text-slate-600 tabular-nums">
                Zapłata kwartalna:{' '}
                <strong className="text-slate-900">
                  {deadline.quarterlyTaxDeadlineDate}
                </strong>
                {deadline.quarterlyShiftSummary ? ' (po art. 12 § 5 OP)' : ''}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('jpk-center')}
          className="rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-teal-300"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wide">
              Gotowość JPK_EWP(4)
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                errorCount > 0
                  ? 'bg-rose-50 text-rose-600'
                  : warningCount > 0
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {errorCount > 0 || warningCount > 0 ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </span>
          </div>
          <div className="mt-3 text-lg font-bold tracking-tight text-slate-900">
            {errorCount > 0
              ? `${errorCount} błędów do poprawy`
              : warningCount > 0
                ? `${warningCount} uwag do sprawdzenia`
                : 'Gotowy do eksportu ✓'}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-teal-700">
            Przejdź do audytu XML <ArrowRight className="h-3 w-3" />
          </div>
        </button>
      </section>

      {/* Pasek progów składki zdrowotnej */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <HeartPulse className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Progi składki zdrowotnej (roczny przychód)
              </h3>
              <p className="text-xs text-slate-500">{health.tierLabel}</p>
            </div>
          </div>
          <div className="text-sm font-medium text-slate-700 tabular-nums">
            {health.nextThresholdGrosze !== null ? (
              <>
                Do następnego progu zostało{' '}
                <span className="font-bold text-[#0F2942]">
                  {formatGroszePln(health.remainingToNextGrosze)}
                </span>
              </>
            ) : (
              <span className="font-semibold text-amber-700">
                Przekroczony próg 300 000 zł
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 tabular-nums">
              <span>Próg I → II (60 000 zł)</span>
              <span>{health.progressTo60kPercent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-teal-700 transition-all duration-500"
                style={{ width: `${health.progressTo60kPercent}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-600 tabular-nums">
              <span>Próg II → III (300 000 zł)</span>
              <span>{health.progressTo300kPercent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0F2942] to-sky-600 transition-all duration-500"
                style={{ width: `${health.progressTo300kPercent}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Karta skrótu Wykazu ST i WNiP */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0F2942]">
            <Truck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Wykaz Środków Trwałych i WNiP (JPK_ST(1) — węzeł EWP)
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              Aktywne składniki: <strong>{activeAssets.length}</strong> • Wartość początkowa / zakt.:{' '}
              <strong>{formatGroszePln(activeAssetsValueGrosze)}</strong>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('fixed-assets')}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-100 sm:text-sm"
        >
          Otwórz wykaz i PDF <ArrowRight className="h-4 w-4" />
        </button>
      </section>

      {/* Ostatnie wpisy */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
          <h3 className="text-base font-semibold text-slate-900">
            Ostatnie dokumenty w ewidencji
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800"
          >
            Zobacz wszystkie <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {recentEntries.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              Ewidencja jest pusta. Kliknij „Dodaj przychód”, żeby wprowadzić pierwszy dokument.
            </div>
          ) : (
            recentEntries.map((entry) => {
              const total = getEntryTotalGrosze(entry);
              const isCancelled = entry.status === 'CANCELLED';
              return (
                <div
                  key={entry.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6 ${
                    isCancelled ? 'bg-slate-50/70 opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 text-sm">
                        {entry.documentNumber}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {DOCUMENT_TYPE_LABELS[entry.documentType].shortLabel}
                      </span>
                      {entry.ksefNumber && !isCancelled && (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          KSeF ✓
                        </span>
                      )}
                      {isCancelled && (
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          Anulowano
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">
                      <span className="tabular-nums">{entry.revenueDate}</span>
                      {' • '}
                      {entry.contractorName ||
                        (entry.documentType === 'INTERNAL_DOC'
                          ? 'Dowód wewnętrzny'
                          : 'Brak danych kontrahenta')}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="hidden sm:flex items-center gap-1">
                      {entry.lines.map((line, idx) => (
                        <span
                          key={`${entry.id}-${idx}`}
                          className={`rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                            RYCZALT_RATE_MAP[line.rate].badgeClass
                          }`}
                        >
                          {RYCZALT_RATE_MAP[line.rate].label}
                        </span>
                      ))}
                    </div>
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        isCancelled
                          ? 'line-through text-slate-400'
                          : total < 0
                            ? 'text-rose-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {formatGroszePln(total)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
