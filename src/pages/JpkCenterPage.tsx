import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCheck2,
  FileDown,
  ShieldAlert,
  Truck,
  Vault,
} from 'lucide-react';
import { RYCZALT_RATE_MAP, RYCZALT_RATES } from '../domain/dictionaries';
import { generateJpkStXml } from '../domain/jpkStXmlGenerator';
import { generateJpkEwpXml } from '../domain/jpkXmlGenerator';
import { formatGroszePln } from '../domain/money';
import { buildEwpPdfDocument, buildStPdfDocument } from '../domain/pdfDocuments';
import type {
  AppSettings,
  FixedAssetEntry,
  JpkCelZlozenia,
  RevenueEntry,
  ValidationIssue,
} from '../domain/types';
import { downloadPdfDocument } from '../utils/pdfDownload';

interface JpkCenterPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  fixedAssets: FixedAssetEntry[];
  ewpIssues: ValidationIssue[];
  stIssues: ValidationIssue[];
}

export function JpkCenterPage({
  settings,
  entries,
  fixedAssets,
  ewpIssues,
  stIssues,
}: JpkCenterPageProps) {
  const [activeTab, setActiveTab] = useState<'ewp' | 'st'>('ewp');
  const [celZlozenia, setCelZlozenia] = useState<JpkCelZlozenia>('1');
  const [dateFrom, setDateFrom] = useState(`${settings.taxYear}-01-01`);
  const [dateTo, setDateTo] = useState(`${settings.taxYear}-12-31`);
  const [showXmlPreview, setShowXmlPreview] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const ewpResult = useMemo(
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

  const stResult = useMemo(
    () =>
      generateJpkStXml({
        settings,
        assets: fixedAssets,
        dateFrom,
        dateTo,
        celZlozenia,
      }),
    [settings, fixedAssets, dateFrom, dateTo, celZlozenia],
  );

  const activeWarnings =
    activeTab === 'ewp'
      ? ewpIssues.filter((i) => i.severity === 'warning')
      : stIssues.filter((i) => i.severity === 'warning');
  const activeErrors =
    activeTab === 'ewp'
      ? ewpResult.ok
        ? []
        : ewpResult.errors
      : stResult.ok
        ? []
        : stResult.errors;

  const downloadXmlFile = (xml: string, filename: string) => {
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      if (activeTab === 'ewp') {
        const built = buildEwpPdfDocument({
          settings,
          entries,
          dateFrom,
          dateTo,
        });
        await downloadPdfDocument(built.docDefinition, built.fileName);
      } else {
        const built = buildStPdfDocument({
          settings,
          assets: fixedAssets,
          dateFrom,
          dateTo,
        });
        await downloadPdfDocument(built.docDefinition, built.fileName);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Przełącznik modułu JPK_EWP(4) vs JPK_ST(1) */}
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-xs sm:flex-row">
        <button
          type="button"
          onClick={() => {
            setActiveTab('ewp');
            setShowXmlPreview(false);
          }}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'ewp'
              ? 'bg-[#0F2942] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <FileCheck2 className="h-4 w-4" />
          JPK_EWP(4) — Ewidencja Przychodów
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('st');
            setShowXmlPreview(false);
          }}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'st'
              ? 'bg-[#0F2942] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Truck className="h-4 w-4" />
          JPK_ST(1) — Wykaz ST i WNiP (EWP)
        </button>
      </div>

      {/* Nota dla JPK_ST(1) */}
      {activeTab === 'st' && (
        <div className="rounded-2xl border border-teal-200/80 bg-teal-50/70 p-4 text-xs text-teal-950">
          <strong>Informacja prawna:</strong> zgodnie z rozporządzeniem z 10.12.2026 r. (Dz.U. 2026 poz. 1697) ryczałtowcy są zwolnieni z wysyłki <strong>JPK_ST(1)</strong> za lata 2026–2028. Eksport XML (węzeł <strong>EWP</strong>, <code>ZnacznikST = 1</code>, bez <code>PKPIR</code>) oraz tabela PDF są gotowe na żądanie US lub od 2029 r.
        </div>
      )}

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
          {activeErrors.length > 0 ? (
            <ShieldAlert className="h-5 w-5 text-rose-600" />
          ) : activeWarnings.length > 0 ? (
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          )}
          <h2 className="text-base font-semibold text-slate-900">
            2. Audyt przedwysyłkowy ({activeTab === 'ewp' ? 'JPK_EWP(4) v1-0' : 'JPK_ST(1) v1-2'})
          </h2>
        </div>

        {activeErrors.length === 0 && activeWarnings.length === 0 ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
            Wszystkie dane firmy oraz pozycje spełniają wymogi techniczne schematu{' '}
            <strong>{activeTab === 'ewp' ? 'JPK_EWP(4) v1-0' : 'JPK_ST(1) v1-2 (węzeł EWP)'}</strong>.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {activeErrors.map((err, i) => (
              <div
                key={`err-${i}`}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                <strong>Błąd blokujący:</strong> {err.message}
              </div>
            ))}
            {activeWarnings.map((warn, i) => (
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

      {/* Krok 3: Podsumowanie i pobieranie XML + PDF */}
      {activeTab === 'ewp' && ewpResult.ok && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <FileCheck2 className="h-5 w-5 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">
                3. Podsumowanie XML (EWPCtrl), tabela PDF i PIT-28
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2942] shadow-xs hover:bg-slate-50 disabled:opacity-60"
              >
                <FileDown className="h-4 w-4 text-teal-700" />
                {downloadingPdf ? 'Generuję PDF…' : 'Pobierz PDF (17 kol.)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadXmlFile(
                    ewpResult.xml,
                    `JPK_EWP_${settings.taxYear}_cel${celZlozenia}.xml`,
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
              >
                <Download className="h-4 w-4" />
                Pobierz XML
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Liczba węzłów EWPWiersz
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {ewpResult.rowCount}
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
                {formatGroszePln(ewpResult.totalRevenueGrosze)}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                XML: {ewpResult.totalRevenueFormatted}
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

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">Stawka ryczałtu (K_9)</th>
                  <th className="px-4 py-2.5 text-right">Suma przychodu (PLN)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {RYCZALT_RATES.filter((r) => ewpResult.rateBreakdownGrosze[r.value] !== 0).map(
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
                        {formatGroszePln(ewpResult.rateBreakdownGrosze[rate.value])}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>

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
              {showXmlPreview ? 'Ukryj podgląd XML' : 'Pokaż podgląd wygenerowanego XML'}
            </button>
            {showXmlPreview && (
              <pre className="mt-2.5 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                {ewpResult.xml}
              </pre>
            )}
          </div>
        </section>
      )}

      {activeTab === 'st' && stResult.ok && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Truck className="h-5 w-5 text-teal-700" />
              <h2 className="text-base font-semibold text-slate-900">
                3. Podsumowanie Wykazu ST i WNiP oraz pobranie XML / PDF
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={() => void handleDownloadPdf()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2942] shadow-xs hover:bg-slate-50 disabled:opacity-60"
              >
                <FileDown className="h-4 w-4 text-teal-700" />
                {downloadingPdf ? 'Generuję PDF…' : 'Pobierz PDF (ST/WNiP)'}
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadXmlFile(
                    stResult.xml,
                    `JPK_ST_${settings.taxYear}_cel${celZlozenia}.xml`,
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
              >
                <Download className="h-4 w-4" />
                Pobierz XML
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Liczba pozycji (węzeł EWP)
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {stResult.rowCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Aktywne: {stResult.activeCount} • Wykreślone: {stResult.disposedCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Wartość początkowa aktywnych (F_10)
              </div>
              <div className="mt-1 text-2xl font-bold text-teal-800 tabular-nums">
                {formatGroszePln(stResult.totalActiveInitialValueGrosze)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                Z ulepszeniami (F_11): {formatGroszePln(stResult.totalEffectiveActiveValueGrosze)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <div className="text-xs font-medium text-slate-500">
                Zgodność schematu
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">
                JPK_ST (1) • wersja 1-2
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                ZnacznikST = 1 • bez PKPIR i EWPCtrl
              </div>
            </div>
          </div>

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
              {showXmlPreview
                ? 'Ukryj podgląd XML JPK_ST(1)'
                : 'Pokaż podgląd wygenerowanego XML JPK_ST(1)'}
            </button>
            {showXmlPreview && (
              <pre className="mt-2.5 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
                {stResult.xml}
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
