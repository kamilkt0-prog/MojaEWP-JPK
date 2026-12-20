import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCheck2,
  ShieldAlert,
  Vault,
} from 'lucide-react';
import { RYCZALT_RATE_MAP, RYCZALT_RATES } from '../domain/dictionaries';
import { generateJpkEwpXml } from '../domain/jpkXmlGenerator';
import { formatGroszePln } from '../domain/money';
import type {
  AppSettings,
  JpkCelZlozenia,
  RevenueEntry,
  ValidationIssue,
} from '../domain/types';

interface JpkCenterPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  issues: ValidationIssue[];
}

export function JpkCenterPage({ settings, entries, issues }: JpkCenterPageProps) {
  const [celZlozenia, setCelZlozenia] = useState<JpkCelZlozenia>('1');
  const [dateFrom, setDateFrom] = useState(`${settings.taxYear}-01-01`);
  const [dateTo, setDateTo] = useState(`${settings.taxYear}-12-31`);
  const [showXmlPreview, setShowXmlPreview] = useState(false);

  const result = useMemo(
    () =>
      generateJpkEwpXml({
        settings,
        entries,
        dateFrom,
        dateTo,
        celZlozenia,
      }),
    [settings, entries, dateFrom, dateTo, celZlozenia],
  );

  const warnings = issues.filter((i) => i.severity === 'warning');
  const errors = result.ok ? [] : result.errors;

  const handleDownloadXml = () => {
    if (!result.ok) return;
    const blob = new Blob([result.xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `JPK_EWP_${settings.taxYear}_cel${celZlozenia}.xml`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Krok 1: Zakres i cel złożenia */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">
          1. Wybierz cel złożenia i zakres dat
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {(
            [
              {
                id: '1',
                title: 'Roczna wysyłka (Cel = 1)',
                desc: 'Pierwsze złożenie za rok podatkowy',
              },
              {
                id: '2',
                title: 'Korekta roczna (Cel = 2)',
                desc: 'Poprawka wcześniej wysłanego pliku',
              },
              {
                id: '0',
                title: 'Na żądanie US (Cel = 0)',
                desc: 'Dowolny okres podczas kontroli',
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCelZlozenia(opt.id)}
              className={`rounded-xl border p-3.5 text-left transition ${
                celZlozenia === opt.id
                  ? 'border-[#0F2942] bg-[#0F2942]/5 ring-1 ring-[#0F2942]'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900">{opt.title}</div>
              <div className="mt-0.5 text-xs text-slate-500">{opt.desc}</div>
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Data początkowa (DataOd)
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Data końcowa (DataDo)
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>
        </div>
      </section>

      {/* Krok 2: Audyt przedwysyłkowy */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-2.5">
          {errors.length > 0 ? (
            <ShieldAlert className="h-5 w-5 text-rose-600" />
          ) : warnings.length > 0 ? (
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          )}
          <h2 className="text-base font-semibold text-slate-900">
            2. Audyt przedwysyłkowy (zgodność ze schematem XSD)
          </h2>
        </div>

        {errors.length === 0 && warnings.length === 0 ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
            Wszystkie dane firmy i aktywne wpisy w wybranym okresie spełniają wymogi techniczne schematu <strong>JPK_EWP(4) v1-0</strong>.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {errors.map((err, i) => (
              <div
                key={`err-${i}`}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                <strong>Błąd blokujący:</strong> {err.message}
              </div>
            ))}
            {warnings.map((warn, i) => (
              <div
                key={`warn-${i}`}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
              >
                <strong>Ostrzeżenie:</strong> {warn.message}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Krok 3: Sumy kontrolne i pobranie XML */}
      {result.ok && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <FileCheck2 className="h-5 w-5 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">
                3. Podsumowanie XML (EWPCtrl) i zestawienie pod PIT-28
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDownloadXml}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
            >
              <Download className="h-4 w-4" />
              Pobierz JPK_EWP_{settings.taxYear}.xml
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Liczba węzłów EWPWiersz
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {result.rowCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Faktury wielostawkowe rozwinięte wg zasad MF
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                SumaPrzychodow (EWPCtrl)
              </div>
              <div className="mt-1 text-2xl font-bold text-teal-800 tabular-nums">
                {formatGroszePln(result.totalRevenueGrosze)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                XML: {result.totalRevenueFormatted}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Wysyłka urzędowa
              </div>
              <a
                href="https://e-mikrofirma.mf.gov.pl/jpk-client"
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F2942] underline underline-offset-2 hover:text-teal-700"
              >
                Klient JPK WEB (MF)
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Podpis: Profil Zaufany lub dane autoryzujące
              </div>
            </div>
          </div>

          {/* Zestawienie wg stawek */}
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">Stawka ryczałtu (K_9)</th>
                  <th className="px-4 py-2.5 text-right">Suma przychodu (PLN)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {RYCZALT_RATES.filter((r) => result.rateBreakdownGrosze[r.value] !== 0).map(
                  (rate) => (
                    <tr key={rate.value}>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                            RYCZALT_RATE_MAP[rate.value].badgeClass
                          }`}
                        >
                          {rate.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatGroszePln(result.rateBreakdownGrosze[rate.value])}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

          {/* Rozwijany podgląd XML */}
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowXmlPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#0F2942]"
            >
              {showXmlPreview ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {showXmlPreview ? 'Ukryj podgląd pliku XML' : 'Pokaż podgląd wygenerowanego XML'}
            </button>
            {showXmlPreview && (
              <pre className="mt-2.5 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                {result.xml}
              </pre>
            )}
          </div>
        </section>
      )}

      {/* Krok 4: Zapowiedź Sejfu UPO */}
      <section className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0F2942]">
            <Vault className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              4. Sejf UPO (archiwum potwierdzeń z urzędu)
            </div>
            <div className="text-xs text-slate-500">
              W Etapie 3 dodamy tu zapisywanie plików UPO z sumą kontrolną SHA-256 powiązaną z wysłanym XML.
            </div>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          Etap 3
        </span>
      </section>
    </div>
  );
}
