import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  FileDown,
  LayoutList,
  RotateCcw,
  Search,
  Table2,
} from 'lucide-react';
import {
  DOCUMENT_TYPE_LABELS,
  OFFICIAL_TABLE_RATES,
  RYCZALT_RATE_MAP,
  RYCZALT_RATES,
} from '../domain/dictionaries';
import { formatGroszePln, getEntryTotalGrosze, sumGrosze } from '../domain/money';
import { buildEwpPdfDocument } from '../domain/pdfDocuments';
import type {
  AppSettings,
  DocumentType,
  RevenueEntry,
  RyczaltRate,
} from '../domain/types';
import { downloadPdfDocument } from '../utils/pdfDownload';

interface LedgerPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  onToggleStatus: (id: string) => Promise<void>;
}

export function LedgerPage({ settings, entries, onToggleStatus }: LedgerPageProps) {
  const [viewMode, setViewMode] = useState<'modern' | 'official'>('modern');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [search, setSearch] = useState('');
  const [rateFilter, setRateFilter] = useState<RyczaltRate | 'ALL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'ALL'>('ALL');

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...entries]
      .sort((a, b) => a.lp - b.lp || a.revenueDate.localeCompare(b.revenueDate))
      .filter((entry) => {
        if (typeFilter !== 'ALL' && entry.documentType !== typeFilter) return false;
        if (rateFilter !== 'ALL' && !entry.lines.some((l) => l.rate === rateFilter)) {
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
  }, [entries, search, rateFilter, typeFilter]);

  const activeFiltered = filteredEntries.filter((e) => e.status === 'ACTIVE');
  const totalFilteredGrosze = sumGrosze(activeFiltered.map(getEntryTotalGrosze));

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

  return (
    <div className="space-y-4">
      {/* Pasek narzędzi i przełącznik widoku */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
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

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm font-medium text-slate-600 tabular-nums">
            Suma aktywnych:{' '}
            <span className="font-bold text-slate-900">
              {formatGroszePln(totalFilteredGrosze)}
            </span>
          </div>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={async () => {
              setDownloadingPdf(true);
              try {
                const built = buildEwpPdfDocument({
                  settings,
                  entries: filteredEntries,
                  dateFrom: `${settings.taxYear}-01-01`,
                  dateTo: `${settings.taxYear}-12-31`,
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
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="relative">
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
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as DocumentType | 'ALL')}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
        >
          <option value="ALL">Wszystkie typy dokumentów</option>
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
          <option value="ALL">Wszystkie stawki ryczałtu</option>
          {RYCZALT_RATES.map((rate) => (
            <option key={rate.value} value={rate.value}>
              Stawka {rate.label}
            </option>
          ))}
        </select>
      </div>

      {/* WIDOK NOWOCZESNY */}
      {viewMode === 'modern' && (
        <div className="space-y-3">
          {/* Karty na telefonie */}
          <div className="space-y-3 md:hidden">
            {filteredEntries.map((entry) => {
              const total = getEntryTotalGrosze(entry);
              const isCancelled = entry.status === 'CANCELLED';
              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-4 shadow-xs ${
                    isCancelled
                      ? 'border-slate-200 bg-slate-50 opacity-70'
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
                    <th className="px-4 py-3 text-right">Akcja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEntries.map((entry) => {
                    const total = getEntryTotalGrosze(entry);
                    const isCancelled = entry.status === 'CANCELLED';
                    return (
                      <tr
                        key={entry.id}
                        className={isCancelled ? 'bg-slate-50/70 opacity-60' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-4 py-3 font-medium text-slate-500 tabular-nums">
                          {entry.lp}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700 tabular-nums">
                          {entry.revenueDate}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {entry.documentNumber}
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
        <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            Urzędowy układ <strong>17 kolumn</strong> (rozporządzenie Dz.U. 2025 poz. 1294). Na mniejszym ekranie przesuń tabelę w bok.
          </div>
          <div className="overflow-x-auto">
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
                        isCancelled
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
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
