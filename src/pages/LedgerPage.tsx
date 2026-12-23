import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Edit3,
  FileDown,
  LayoutList,
  Printer,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { resolveAppNow } from '../domain/appClock';
import {
  DOCUMENT_TYPE_LABELS,
  OFFICIAL_TABLE_RATES,
  RYCZALT_RATE_MAP,
  RYCZALT_RATES,
} from '../domain/dictionaries';
import { formatGroszePln, getEntryTotalGrosze, sumGrosze } from '../domain/money';
import {
  buildEwpPdfDocument,
  getAvailableTaxYears,
  getLedgerPeriodRange,
  resolveDefaultTaxYear,
} from '../domain/pdfDocuments';
import type {
  AppSettings,
  DocumentType,
  RevenueEntry,
  RyczaltRate,
  ValidationIssue,
} from '../domain/types';
import { validateEntry } from '../domain/validators';
import { downloadPdfDocument } from '../utils/pdfDownload';

interface LedgerPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  lastEditedNotice?: { entryId: string; message: string } | null;
  onDismissNotice?: () => void;
  onToggleStatus: (id: string) => Promise<void>;
  onEditEntry: (entry: RevenueEntry) => void;
}

const MONTH_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'ALL', label: 'Cały rok' },
  { value: '01', label: 'Styczeń' },
  { value: '02', label: 'Luty' },
  { value: '03', label: 'Marzec' },
  { value: '04', label: 'Kwiecień' },
  { value: '05', label: 'Maj' },
  { value: '06', label: 'Czerwiec' },
  { value: '07', label: 'Lipiec' },
  { value: '08', label: 'Sierpień' },
  { value: '09', label: 'Wrzesień' },
  { value: '10', label: 'Październik' },
  { value: '11', label: 'Listopad' },
  { value: '12', label: 'Grudzień' },
];

export function LedgerPage({
  settings,
  entries,
  lastEditedNotice,
  onDismissNotice,
  onToggleStatus,
  onEditEntry,
}: LedgerPageProps) {
  const [viewMode, setViewMode] = useState<'modern' | 'official'>('modern');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [search, setSearch] = useState('');
  const [rateFilter, setRateFilter] = useState<RyczaltRate | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'ALL'>('ALL');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [onlyWarnings, setOnlyWarnings] = useState(false);

  const appYear = resolveAppNow(settings.clock).getFullYear();
  const availableYears = useMemo(
    () => getAvailableTaxYears(entries, appYear, true),
    [entries, appYear],
  );
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    resolveDefaultTaxYear(entries, appYear),
  );

  useEffect(() => {
    if (!availableYears.includes(selectedYear)) {
      setSelectedYear(resolveDefaultTaxYear(entries, appYear));
    }
  }, [availableYears, selectedYear, entries, appYear]);

  const issuesByEntryId = useMemo(() => {
    const map = new Map<string, ValidationIssue[]>();
    for (const entry of entries) {
      const issues = validateEntry(entry, entries);
      if (issues.length > 0) {
        map.set(entry.id, issues);
      }
    }
    return map;
  }, [entries]);

  const warningEntriesCount = issuesByEntryId.size;

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...entries]
      .sort((a, b) => a.lp - b.lp || a.revenueDate.localeCompare(b.revenueDate))
      .filter((entry) => {
        if (typeFilter !== 'ALL' && entry.documentType !== typeFilter) return false;
        if (rateFilter !== 'ALL' && !entry.lines.some((l) => l.rate === rateFilter)) {
          return false;
        }
        if (entry.revenueDate.slice(0, 4) !== String(selectedYear)) return false;
        if (monthFilter !== 'ALL' && entry.revenueDate.slice(5, 7) !== monthFilter) {
          return false;
        }
        if (onlyWarnings && !issuesByEntryId.has(entry.id)) {
          return false;
        }
        if (!q) return true;
        return (
          entry.documentNumber.toLowerCase().includes(q) ||
          (entry.contractorName ?? '').toLowerCase().includes(q) ||
          (entry.contractorTaxId ?? '').toLowerCase().includes(q) ||
          (entry.ksefNumber ?? '').toLowerCase().includes(q) ||
          (entry.notes ?? '').toLowerCase().includes(q)
        );
      });
  }, [entries, search, rateFilter, typeFilter, selectedYear, monthFilter, onlyWarnings, issuesByEntryId]);

  const activeFiltered = filteredEntries.filter((e) => e.status === 'ACTIVE');
  const totalFilteredGrosze = sumGrosze(activeFiltered.map(getEntryTotalGrosze));

  // Wyznaczenie etykiety okresu dla nagłówka tabeli urzędowej, wydruku i pliku PDF
  const ledgerPeriod = useMemo(
    () => getLedgerPeriodRange(selectedYear, monthFilter),
    [selectedYear, monthFilter],
  );

  // Sumy kolumn dla tabeli 17-kolumnowej
  const columnTotals = useMemo(() => {
    const totals: Record<RyczaltRate, number> = {
      '17': 0,
      '15': 0,
      '14': 0,
      '12.5': 0,
      '12': 0,
      '10': 0,
      '8.5': 0,
      '5.5': 0,
      '3': 0,
    };
    for (const entry of activeFiltered) {
      for (const line of entry.lines) {
        totals[line.rate] += line.amountGrosze;
      }
    }
    return totals;
  }, [activeFiltered]);

  const handlePrint = () => {
    if (viewMode !== 'official') {
      setViewMode('official');
      window.setTimeout(() => window.print(), 120);
    } else {
      window.print();
    }
  };

  return (
    <div className="space-y-4">
      {lastEditedNotice && (
        <div className="no-print flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="font-medium">{lastEditedNotice.message}</span>
          </div>
          {onDismissNotice && (
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label="Zamknij komunikat"
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Pasek narzędzi i przełącznik widoku */}
      <div className="no-print flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode('modern')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:flex-none sm:text-sm ${
              viewMode === 'modern'
                ? 'bg-white text-[#0F2942] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutList className="h-4 w-4" />
            Widok nowoczesny
          </button>
          <button
            type="button"
            onClick={() => setViewMode('official')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:flex-none sm:text-sm ${
              viewMode === 'official'
                ? 'bg-white text-[#0F2942] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="h-4 w-4" />
            Tabela urzędowa (17 kol.)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="text-sm font-medium text-slate-600 tabular-nums">
            Suma aktywnych:{' '}
            <span className="font-bold text-slate-900">
              {formatGroszePln(totalFilteredGrosze)}
            </span>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <Printer className="h-4 w-4 text-slate-500" />
            Drukuj
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={async () => {
              setDownloadingPdf(true);
              try {
                const built = buildEwpPdfDocument({
                  settings,
                  entries: filteredEntries,
                  dateFrom: ledgerPeriod.dateFrom,
                  dateTo: ledgerPeriod.dateTo,
                  periodLabel: ledgerPeriod.label,
                  generatedAt: resolveAppNow(settings.clock),
                });
                await downloadPdfDocument(built.docDefinition, built.fileName);
              } finally {
                setDownloadingPdf(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2942] shadow-xs hover:bg-slate-50 disabled:opacity-60"
          >
            <FileDown className="h-4 w-4 text-teal-700" />
            {downloadingPdf ? 'Generuję PDF…' : 'Pobierz PDF (17 kol.)'}
          </button>
        </div>
      </div>

      {/* Filtry */}
      <div className="no-print grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Szukaj numeru, NIP, kontrahenta…"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
          />
        </div>
        <select
          aria-label="Rok podatkowy"
          value={selectedYear}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        >
          {availableYears.map((yr) => (
            <option key={yr} value={yr}>
              Rok {yr}
            </option>
          ))}
        </select>
        <select
          aria-label="Miesiąc"
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        >
          {MONTH_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as DocumentType | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        >
          <option value="ALL">Wszystkie dokumenty</option>
          {Object.entries(DOCUMENT_TYPE_LABELS).map(([key, info]) => (
            <option key={key} value={key}>
              {info.label}
            </option>
          ))}
        </select>
        <select
          value={rateFilter}
          onChange={(e) => setRateFilter(e.target.value as RyczaltRate | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        >
          <option value="ALL">Wszystkie stawki</option>
          {RYCZALT_RATES.map((rate) => (
            <option key={rate.value} value={rate.value}>
              Stawka {rate.label}
            </option>
          ))}
        </select>
      </div>

      {/* Przełącznik „Tylko z ostrzeżeniami” */}
      {warningEntriesCount > 0 && (
        <div className="no-print flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOnlyWarnings((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              onlyWarnings
                ? 'border-amber-500 bg-amber-100 text-amber-950'
                : 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-100/70'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            Tylko z ostrzeżeniami ({warningEntriesCount})
          </button>
          <span className="text-xs text-slate-500 tabular-nums">
            Wyświetlono: {filteredEntries.length} z {entries.length}
          </span>
        </div>
      )}

      {/* WIDOK NOWOCZESNY */}
      {viewMode === 'modern' && (
        <div className="space-y-3">
          {/* Karty na telefonie */}
          <div className="space-y-3 md:hidden">
            {filteredEntries.map((entry) => {
              const total = getEntryTotalGrosze(entry);
              const isCancelled = entry.status === 'CANCELLED';
              const isJustEdited = lastEditedNotice?.entryId === entry.id;
              const entryIssues = issuesByEntryId.get(entry.id) ?? [];
              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-4 shadow-xs transition ${
                    isJustEdited
                      ? 'border-emerald-300 bg-emerald-50/70 ring-1 ring-emerald-200'
                      : isCancelled
                        ? 'border-slate-200 bg-slate-50 opacity-70'
                        : entryIssues.some((i) => i.severity === 'error')
                          ? 'border-rose-300 bg-white'
                          : entryIssues.length > 0
                            ? 'border-amber-300 bg-white'
                            : 'border-slate-200/80 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-slate-400 tabular-nums">
                          #{entry.lp}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {entry.documentNumber}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        Przychód (K_3): {entry.revenueDate}
                      </div>
                    </div>
                    <div
                      className={`text-base font-bold tabular-nums ${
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

                  <div className="mt-2.5 text-xs text-slate-700">
                    {entry.contractorName ||
                      (entry.documentType === 'INTERNAL_DOC'
                        ? 'Dowód wewnętrzny'
                        : '—')}
                    {entry.contractorTaxId && (
                      <span className="ml-1.5 text-slate-500 tabular-nums">
                        ({entry.contractorCountryCode ? `${entry.contractorCountryCode} ` : ''}
                        {entry.contractorTaxId})
                      </span>
                    )}
                  </div>

                  {entry.currency && (
                    <div className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-900 tabular-nums">
                      {formatGroszePln(entry.currency.foreignAmountCents, false)}{' '}
                      {entry.currency.code} × {String(entry.currency.nbpRate).replace('.', ',')} •{' '}
                      {entry.currency.nbpTableNumber}
                    </div>
                  )}

                  {entryIssues.length > 0 && (
                    <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      {entryIssues[0]?.message}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {DOCUMENT_TYPE_LABELS[entry.documentType].shortLabel}
                      </span>
                      {entry.ksefNumber && !isCancelled && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          KSeF
                        </span>
                      )}
                      {entry.lines.map((line, i) => (
                        <span
                          key={`${entry.id}-m-${i}`}
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            RYCZALT_RATE_MAP[line.rate].badgeClass
                          }`}
                        >
                          {RYCZALT_RATE_MAP[line.rate].label}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100/70"
                      >
                        <Edit3 className="h-3 w-3" /> Edytuj
                      </button>
                      <button
                        type="button"
                        onClick={() => void onToggleStatus(entry.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        {isCancelled ? (
                          <>
                            <RotateCcw className="h-3 w-3" /> Przywróć
                          </>
                        ) : (
                          <>
                            <Ban className="h-3 w-3" /> Anuluj
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabela na tablecie i komputerze */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Lp.</th>
                    <th className="px-4 py-3">Data (K_3)</th>
                    <th className="px-4 py-3">Nr dowodu (K_4)</th>
                    <th className="px-4 py-3">Kontrahent / NIP</th>
                    <th className="px-4 py-3">Stawki</th>
                    <th className="px-4 py-3 text-right">Kwota PLN</th>
                    <th className="px-4 py-3 text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((entry) => {
                    const total = getEntryTotalGrosze(entry);
                    const isCancelled = entry.status === 'CANCELLED';
                    const isJustEdited = lastEditedNotice?.entryId === entry.id;
                    const entryIssues = issuesByEntryId.get(entry.id) ?? [];
                    const hasError = entryIssues.some((i) => i.severity === 'error');
                    return (
                      <tr
                        key={entry.id}
                        className={
                          isJustEdited
                            ? 'bg-emerald-50/80 transition'
                            : isCancelled
                              ? 'bg-slate-50/70 opacity-60'
                              : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="px-4 py-3 font-medium text-slate-500 tabular-nums">
                          {entry.lp}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700 tabular-nums">
                          {entry.revenueDate}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {entry.documentNumber}
                            {entryIssues.length > 0 && (
                              <span
                                title={entryIssues.map((i) => i.message).join('\n')}
                                className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                  hasError
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                <AlertTriangle className="mr-0.5 h-3 w-3" />
                                {entryIssues.length}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-slate-500">
                              {DOCUMENT_TYPE_LABELS[entry.documentType].shortLabel}
                            </span>
                            {entry.ksefNumber && !isCancelled && (
                              <span
                                title={entry.ksefNumber}
                                className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700"
                              >
                                KSeF ✓
                              </span>
                            )}
                            {entry.currency && (
                              <span
                                title={`Kurs NBP z ${entry.currency.nbpRateDate} (${entry.currency.nbpTableNumber})`}
                                className="rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-800 tabular-nums"
                              >
                                {formatGroszePln(entry.currency.foreignAmountCents, false)}{' '}
                                {entry.currency.code} ×{' '}
                                {String(entry.currency.nbpRate).replace('.', ',')}
                              </span>
                            )}
                            {isCancelled && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 font-semibold text-slate-700">
                                Anulowano
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-800">
                            {entry.contractorName ||
                              (entry.documentType === 'INTERNAL_DOC'
                                ? 'Dowód wewnętrzny'
                                : '—')}
                          </div>
                          {entry.contractorTaxId && (
                            <div className="text-xs text-slate-500 tabular-nums">
                              {entry.contractorCountryCode ? `${entry.contractorCountryCode} ` : ''}
                              {entry.contractorTaxId}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {entry.lines.map((line, i) => (
                              <span
                                key={`${entry.id}-d-${i}`}
                                className={`rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                                  RYCZALT_RATE_MAP[line.rate].badgeClass
                                }`}
                              >
                                {RYCZALT_RATE_MAP[line.rate].label}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td
                          className={`whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums ${
                            isCancelled
                              ? 'line-through text-slate-400'
                              : total < 0
                                ? 'text-rose-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {formatGroszePln(total)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100/70"
                              title="Edytuj wpis"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Edytuj
                            </button>
                            <button
                              type="button"
                              onClick={() => void onToggleStatus(entry.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900"
                            >
                              {isCancelled ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" /> Przywróć
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3.5 w-3.5" /> Anuluj
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {filteredEntries.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">
              Brak wpisów spełniających wybrane filtry.
            </div>
          )}
        </div>
      )}

      {/* WIDOK URZĘDOWY (17 kolumn zgodnie z Dz.U. 2025 poz. 1294) */}
      {viewMode === 'official' && (
        <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-xs print:border-0 print:shadow-none print:rounded-none">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <strong className="text-slate-900">Ewidencja Przychodów — wzór 17-kolumnowy</strong>{' '}
            (Dz.U. 2025 poz. 1294) • {ledgerPeriod.label} • NIP: {settings.nip || '—'}
          </div>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="min-w-[1380px] w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F2942] text-white">
                  <th className="border border-slate-600 px-2 py-2 font-medium">1. Lp.</th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">2. Data wpisu</th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">
                    3. Data przychodu
                  </th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">4. Nr KSeF</th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">5. Nr dowodu</th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">
                    6. ID kontrahenta
                  </th>
                  {OFFICIAL_TABLE_RATES.map((rate, idx) => (
                    <th
                      key={rate}
                      className="border border-slate-600 px-2 py-2 text-right font-medium"
                    >
                      {idx + 7}. {RYCZALT_RATE_MAP[rate].label}
                    </th>
                  ))}
                  <th className="border border-slate-600 px-2 py-2 text-right font-semibold">
                    16. Ogółem
                  </th>
                  <th className="border border-slate-600 px-2 py-2 font-medium">17. Uwagi</th>
                  <th className="no-print border border-slate-600 px-2 py-2 text-center font-medium">
                    Akcja
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const isCancelled = entry.status === 'CANCELLED';
                  const rowByRate = new Map<RyczaltRate, number>();
                  for (const line of entry.lines) {
                    rowByRate.set(
                      line.rate,
                      (rowByRate.get(line.rate) ?? 0) + line.amountGrosze,
                    );
                  }
                  const total = getEntryTotalGrosze(entry);
                  const contractorId = entry.contractorTaxId
                    ? `${entry.contractorCountryCode ? `${entry.contractorCountryCode} ` : ''}${entry.contractorTaxId}`
                    : '';

                  return (
                    <tr
                      key={entry.id}
                      className={
                        lastEditedNotice?.entryId === entry.id
                          ? 'bg-emerald-50/80'
                          : isCancelled
                            ? 'bg-slate-100 text-slate-400 line-through'
                            : 'hover:bg-slate-50'
                      }
                    >
                      <td className="border border-slate-200 px-2 py-2 text-center tabular-nums">
                        {entry.lp}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 whitespace-nowrap tabular-nums">
                        {entry.entryDate}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 whitespace-nowrap tabular-nums">
                        {entry.revenueDate}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 font-mono text-[10px]">
                        {entry.ksefNumber ?? ''}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 whitespace-nowrap font-medium">
                        {entry.documentNumber}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 whitespace-nowrap tabular-nums">
                        {contractorId}
                      </td>
                      {OFFICIAL_TABLE_RATES.map((rate) => {
                        const val = rowByRate.get(rate);
                        return (
                          <td
                            key={rate}
                            className="border border-slate-200 px-2 py-2 text-right whitespace-nowrap tabular-nums"
                          >
                            {val !== undefined && val !== 0 ? formatGroszePln(val, false) : ''}
                          </td>
                        );
                      })}
                      <td className="border border-slate-200 px-2 py-2 text-right whitespace-nowrap font-bold tabular-nums">
                        {formatGroszePln(total, false)}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-slate-600">
                        {entry.notes ?? ''}
                      </td>
                      <td className="no-print border border-slate-200 px-2 py-2 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditEntry(entry)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100/70"
                          title="Edytuj wpis"
                        >
                          <Edit3 className="h-3 w-3" /> Edytuj
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td colSpan={6} className="border border-slate-300 px-2 py-2.5 text-right">
                    Razem aktywne (bez anulowanych):
                  </td>
                  {OFFICIAL_TABLE_RATES.map((rate) => (
                    <td
                      key={rate}
                      className="border border-slate-300 px-2 py-2.5 text-right whitespace-nowrap tabular-nums"
                    >
                      {columnTotals[rate] !== 0
                        ? formatGroszePln(columnTotals[rate], false)
                        : '0,00'}
                    </td>
                  ))}
                  <td className="border border-slate-300 px-2 py-2.5 text-right whitespace-nowrap text-[#0F2942] tabular-nums">
                    {formatGroszePln(totalFilteredGrosze, false)}
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-slate-500 font-normal">
                    PLN
                  </td>
                  <td className="no-print border border-slate-300 px-2 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
