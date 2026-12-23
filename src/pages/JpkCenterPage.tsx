import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileDown,
  ShieldAlert,
  Trash2,
  Truck,
  UploadCloud,
  Vault,
  Wrench,
} from 'lucide-react';
import { resolveAppNow } from '../domain/appClock';
import { base64ToBytes, bytesToBase64, computeSha256Hex } from '../domain/backupCrypto';
import { RYCZALT_RATE_MAP, RYCZALT_RATES } from '../domain/dictionaries';
import { generateJpkStXml } from '../domain/jpkStXmlGenerator';
import { generateJpkEwpXml } from '../domain/jpkXmlGenerator';
import {
  calculateRyczaltTaxGrosze,
  formatGroszePln,
  sumGrosze,
} from '../domain/money';
import {
  buildEwpPdfDocument,
  buildStPdfDocument,
  getAvailableTaxYears,
  resolveDefaultTaxYear,
} from '../domain/pdfDocuments';
import type {
  AppSettings,
  FixedAssetEntry,
  JpkCelZlozenia,
  RevenueEntry,
  UpoRecord,
  ValidationIssue,
} from '../domain/types';
import { downloadPdfDocument } from '../utils/pdfDownload';

interface JpkCenterPageProps {
  settings: AppSettings;
  entries: RevenueEntry[];
  fixedAssets: FixedAssetEntry[];
  ewpIssues: ValidationIssue[];
  stIssues: ValidationIssue[];
  upoRecords: UpoRecord[];
  onSaveUpo: (record: Omit<UpoRecord, 'id' | 'uploadedAt'>) => Promise<void>;
  onDeleteUpo: (id: string) => Promise<void>;
  onFixRevenueEntry: (entryId: string) => void;
  onFixFixedAsset: () => void;
  onFixSettings: () => void;
}

function getJpkFileName(
  type: 'JPK_EWP' | 'JPK_ST',
  taxYear: number,
  cel: JpkCelZlozenia,
  dateFrom: string,
  dateTo: string,
): string {
  if (cel === '1') return `${type}_${taxYear}.xml`;
  if (cel === '2') return `${type}_${taxYear}_korekta.xml`;
  return `${type}_${dateFrom}_${dateTo}_na_zadanie.xml`;
}

function extractUpoReferenceFromXml(xmlText: string): string | undefined {
  const match =
    /<(?:[\w-]+:)?NumerReferencyjny>([^<]+)<\/(?:[\w-]+:)?NumerReferencyjny>/i.exec(
      xmlText,
    );
  return match?.[1]?.trim() || undefined;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

function formatPolishTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const CEL_LABELS: Record<JpkCelZlozenia, string> = {
  '1': 'Złożenie roczne (1)',
  '2': 'Korekta roczna (2)',
  '0': 'Na żądanie US (0)',
};

export function JpkCenterPage({
  settings,
  entries,
  fixedAssets,
  ewpIssues,
  stIssues,
  upoRecords,
  onSaveUpo,
  onDeleteUpo,
  onFixRevenueEntry,
  onFixFixedAsset,
  onFixSettings,
}: JpkCenterPageProps) {
  const appYear = resolveAppNow(settings.clock).getFullYear();
  const availableYears = useMemo(
    () => getAvailableTaxYears(entries, appYear, true),
    [entries, appYear],
  );
  const [selectedTaxYear, setSelectedTaxYear] = useState<number>(() =>
    resolveDefaultTaxYear(entries, appYear),
  );
  const [activeTab, setActiveTab] = useState<'ewp' | 'st'>('ewp');
  const [celZlozenia, setCelZlozenia] = useState<JpkCelZlozenia>('1');
  const [dateFrom, setDateFrom] = useState(() => {
    const yr = resolveDefaultTaxYear(entries, appYear);
    return `${yr}-01-01`;
  });
  const [dateTo, setDateTo] = useState(() => {
    const yr = resolveDefaultTaxYear(entries, appYear);
    return `${yr}-12-31`;
  });
  const [showXmlPreview, setShowXmlPreview] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copiedPit28, setCopiedPit28] = useState(false);
  const [xmlSha256, setXmlSha256] = useState<string>('');

  // Stan Sejfu UPO
  const upoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [upoDragOver, setUpoDragOver] = useState(false);
  const [pendingUpo, setPendingUpo] = useState<{
    fileName: string;
    mimeType: string;
    base64: string;
    sizeBytes: number;
    referenceNumber: string;
    notes: string;
  } | null>(null);
  const [upoNotice, setUpoNotice] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [savingUpo, setSavingUpo] = useState(false);

  const ewpResult = useMemo(
    () =>
      generateJpkEwpXml({
        settings,
        entries,
        dateFrom,
        dateTo,
        celZlozenia,
        generatedAt: resolveAppNow(settings.clock),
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
        generatedAt: resolveAppNow(settings.clock),
      }),
    [settings, fixedAssets, dateFrom, dateTo, celZlozenia],
  );

  const currentJpkType = activeTab === 'ewp' ? 'JPK_EWP' : 'JPK_ST';
  const currentXml =
    activeTab === 'ewp'
      ? ewpResult.ok
        ? ewpResult.xml
        : null
      : stResult.ok
        ? stResult.xml
        : null;
  const effectiveTaxYear = Number(dateFrom.slice(0, 4)) || selectedTaxYear;
  const currentFileName = getJpkFileName(
    currentJpkType,
    effectiveTaxYear,
    celZlozenia,
    dateFrom,
    dateTo,
  );

  useEffect(() => {
    let cancelled = false;
    if (!currentXml) {
      setXmlSha256('');
      return;
    }
    void computeSha256Hex(currentXml)
      .then((hash) => {
        if (!cancelled) setXmlSha256(hash);
      })
      .catch(() => {
        if (!cancelled) setXmlSha256('');
      });
    return () => {
      cancelled = true;
    };
  }, [currentXml]);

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

  const pit28Rows = useMemo(() => {
    if (!ewpResult.ok) return [];
    return RYCZALT_RATES.filter(
      (r) => ewpResult.rateBreakdownGrosze[r.value] !== 0,
    ).map((rate) => {
      const revenueGrosze = ewpResult.rateBreakdownGrosze[rate.value];
      const estimatedTaxGrosze = calculateRyczaltTaxGrosze(revenueGrosze, rate.value);
      return { rate, revenueGrosze, estimatedTaxGrosze };
    });
  }, [ewpResult]);

  const pit28TotalTaxGrosze = sumGrosze(pit28Rows.map((r) => r.estimatedTaxGrosze));

  const visibleUpoRecords = useMemo(
    () => upoRecords.filter((rec) => rec.jpkType === currentJpkType),
    [upoRecords, currentJpkType],
  );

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
          generatedAt: resolveAppNow(settings.clock),
        });
        await downloadPdfDocument(built.docDefinition, built.fileName);
      } else {
        const built = buildStPdfDocument({
          settings,
          assets: fixedAssets,
          dateFrom,
          dateTo,
          generatedAt: resolveAppNow(settings.clock),
        });
        await downloadPdfDocument(built.docDefinition, built.fileName);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopyPit28 = async () => {
    if (!ewpResult.ok) return;
    const lines = [
      `Zestawienie przychodów pod PIT-28 (${dateFrom} — ${dateTo})`,
      ...pit28Rows.map(
        (r) =>
          `Stawka ${r.rate.label}: przychód ${formatGroszePln(r.revenueGrosze)} (szac. ryczałt przed odliczeniami: ${formatGroszePln(r.estimatedTaxGrosze)})`,
      ),
      `RAZEM: ${formatGroszePln(ewpResult.totalRevenueGrosze)} (szac. ryczałt: ${formatGroszePln(pit28TotalTaxGrosze)})`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPit28(true);
      window.setTimeout(() => setCopiedPit28(false), 2500);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  };

  const handleSelectUpoFile = async (file: File | undefined) => {
    if (!file) return;
    setUpoNotice(null);
    if (file.size > 15 * 1024 * 1024) {
      setUpoNotice({
        kind: 'error',
        message: 'Plik UPO przekracza maksymalny rozmiar 15 MB.',
      });
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const base64 = bytesToBase64(new Uint8Array(buf));
      let referenceNumber = '';
      if (file.name.toLowerCase().endsWith('.xml') || file.type.includes('xml')) {
        const text = new TextDecoder().decode(buf);
        referenceNumber = extractUpoReferenceFromXml(text) ?? '';
      }

      setPendingUpo({
        fileName: file.name,
        mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/xml'),
        base64,
        sizeBytes: file.size,
        referenceNumber,
        notes: '',
      });
    } catch {
      setUpoNotice({
        kind: 'error',
        message: 'Nie udało się wczytać wybranego pliku UPO.',
      });
    }
  };

  const handleSaveUpo = async () => {
    if (!pendingUpo) return;
    setSavingUpo(true);
    setUpoNotice(null);
    try {
      await onSaveUpo({
        jpkType: currentJpkType,
        taxYear: effectiveTaxYear,
        celZlozenia,
        dateFrom,
        dateTo,
        xmlFileName: currentFileName,
        xmlSha256: xmlSha256 || 'brak-aktualnego-xml',
        upoFileName: pendingUpo.fileName,
        upoMimeType: pendingUpo.mimeType,
        upoContentBase64: pendingUpo.base64,
        upoSizeBytes: pendingUpo.sizeBytes,
        referenceNumber: pendingUpo.referenceNumber.trim() || undefined,
        notes: pendingUpo.notes.trim() || undefined,
      });
      setUpoNotice({
        kind: 'ok',
        message: `Zapisano potwierdzenie UPO „${pendingUpo.fileName}” w Sejfie i Dzienniku zmian.`,
      });
      setPendingUpo(null);
    } catch {
      setUpoNotice({
        kind: 'error',
        message: 'Nie udało się zapisać pliku UPO w lokalnej bazie.',
      });
    } finally {
      setSavingUpo(false);
    }
  };

  const handleDownloadSavedUpo = (record: UpoRecord) => {
    const bytes = base64ToBytes(record.upoContentBase64);
    const blob = new Blob([bytes], { type: record.upoMimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = record.upoFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderIssueAction = (issue: ValidationIssue) => {
    if (issue.entryId && activeTab === 'ewp') {
      return (
        <button
          type="button"
          onClick={() => onFixRevenueEntry(issue.entryId!)}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-current/25 bg-white px-2.5 py-1 text-[11px] font-semibold shadow-xs transition hover:bg-slate-50"
        >
          <Wrench className="h-3 w-3" />
          Napraw wpis
        </button>
      );
    }
    if (issue.entryId && activeTab === 'st') {
      return (
        <button
          type="button"
          onClick={onFixFixedAsset}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-current/25 bg-white px-2.5 py-1 text-[11px] font-semibold shadow-xs transition hover:bg-slate-50"
        >
          <Wrench className="h-3 w-3" />
          Napraw w wykazie ST
        </button>
      );
    }
    if (issue.field && issue.field !== 'dateRange' && issue.field !== 'celZlozenia') {
      return (
        <button
          type="button"
          onClick={onFixSettings}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-current/25 bg-white px-2.5 py-1 text-[11px] font-semibold shadow-xs transition hover:bg-slate-50"
        >
          <Wrench className="h-3 w-3" />
          Napraw w Ustawieniach
        </button>
      );
    }
    return null;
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
            setPendingUpo(null);
            setUpoNotice(null);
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
            setPendingUpo(null);
            setUpoNotice(null);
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
              onClick={() => {
                setCelZlozenia(opt.id);
                if (opt.id === '1' || opt.id === '2') {
                  setDateFrom(`${selectedTaxYear}-01-01`);
                  setDateTo(`${selectedTaxYear}-12-31`);
                }
              }}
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

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Rok podatkowy
            </label>
            <select
              value={selectedTaxYear}
              onChange={(e) => {
                const yr = Number(e.target.value);
                setSelectedTaxYear(yr);
                setDateFrom(`${yr}-01-01`);
                setDateTo(`${yr}-12-31`);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Rok {yr}
                </option>
              ))}
            </select>
          </div>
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

      {/* Krok 2: Audyt przedwysyłkowy z przyciskiem „Napraw wpis” */}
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
                className="flex flex-col items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 sm:flex-row sm:items-center"
              >
                <span>
                  <strong>Błąd blokujący:</strong> {err.message}
                </span>
                {renderIssueAction(err)}
              </div>
            ))}
            {activeWarnings.map((warn, i) => (
              <div
                key={`warn-${i}`}
                className="flex flex-col items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center"
              >
                <span>
                  <strong>Ostrzeżenie:</strong> {warn.message}
                </span>
                {renderIssueAction(warn)}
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
                onClick={() => downloadXmlFile(ewpResult.xml, currentFileName)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
              >
                <Download className="h-4 w-4" />
                Pobierz {currentFileName}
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

          {xmlSha256 && (
            <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">SHA-256 pliku XML:</span>{' '}
              <code className="break-all font-mono text-[10px] text-slate-800">
                {xmlSha256}
              </code>
            </div>
          )}

          {/* Zestawienie pod PIT-28 */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Zestawienie przychodów wg stawek (gotowe do PIT-28)
            </h3>
            <button
              type="button"
              onClick={() => void handleCopyPit28()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedPit28 ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Skopiowano!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Kopiuj zestawienie PIT-28
                </>
              )}
            </button>
          </div>

          <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">Stawka ryczałtu (K_9)</th>
                  <th className="px-4 py-2.5 text-right">Suma przychodu (PLN)</th>
                  <th className="px-4 py-2.5 text-right">Szac. ryczałt (przed odlicz.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pit28Rows.map((row) => (
                  <tr key={row.rate.value}>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                          RYCZALT_RATE_MAP[row.rate.value].badgeClass
                        }`}
                      >
                        {row.rate.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                      {formatGroszePln(row.revenueGrosze)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                      {formatGroszePln(row.estimatedTaxGrosze)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-2.5 text-left">RAZEM</td>
                  <td className="px-4 py-2.5 text-right text-[#0F2942] tabular-nums">
                    {formatGroszePln(ewpResult.totalRevenueGrosze)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-teal-800 tabular-nums">
                    {formatGroszePln(pit28TotalTaxGrosze)}
                  </td>
                </tr>
              </tfoot>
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
                onClick={() => downloadXmlFile(stResult.xml, currentFileName)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
              >
                <Download className="h-4 w-4" />
                Pobierz {currentFileName}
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

          {xmlSha256 && (
            <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-700">SHA-256 pliku XML:</span>{' '}
              <code className="break-all font-mono text-[10px] text-slate-800">
                {xmlSha256}
              </code>
            </div>
          )}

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

      {/* Krok 4: Sejf UPO (archiwum potwierdzeń z urzędu) */}
      <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0F2942]">
              <Vault className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                4. Sejf UPO ({currentJpkType})
              </h2>
              <p className="text-xs text-slate-500">
                Zapisz pobrany z Klient JPK WEB plik UPO (.xml lub .pdf). Zostanie trwale powiązany ze skrótem SHA-256 i uwzględniony w kopii zapasowej JSON.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
            Zarchiwizowane: {visibleUpoRecords.length}
          </span>
        </div>

        {/* Strefa przeciągnij i upuść dla pliku UPO */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => upoFileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              upoFileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setUpoDragOver(true);
          }}
          onDragLeave={() => setUpoDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setUpoDragOver(false);
            void handleSelectUpoFile(e.dataTransfer.files[0]);
          }}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition ${
            upoDragOver
              ? 'border-teal-600 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/50 hover:border-teal-500'
          }`}
        >
          <input
            ref={upoFileInputRef}
            type="file"
            accept=".xml,.pdf,application/xml,text/xml,application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleSelectUpoFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <UploadCloud className="mx-auto h-6 w-6 text-teal-700" />
          <div className="mt-1.5 text-sm font-semibold text-slate-800">
            Przeciągnij plik UPO (.xml lub .pdf) lub kliknij, aby dodać
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Powiążemy go z plikiem <strong>{currentFileName}</strong> ({CEL_LABELS[celZlozenia]}, {dateFrom} — {dateTo}).
          </div>
        </div>

        {/* Formularz zatwierdzenia przed zapisem do Sejfu */}
        {pendingUpo && (
          <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-xs">
            <div className="font-semibold text-teal-950">
              Wybrany plik: {pendingUpo.fileName} ({formatFileSize(pendingUpo.sizeBytes)})
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Numer referencyjny UPO (opcjonalnie)
                </label>
                <input
                  type="text"
                  value={pendingUpo.referenceNumber}
                  onChange={(e) =>
                    setPendingUpo({ ...pendingUpo, referenceNumber: e.target.value })
                  }
                  placeholder="Odczytany z XML lub wpisz ręcznie"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Notatka (opcjonalnie)
                </label>
                <input
                  type="text"
                  value={pendingUpo.notes}
                  onChange={(e) =>
                    setPendingUpo({ ...pendingUpo, notes: e.target.value })
                  }
                  placeholder="np. Wysłane przez Profil Zaufany"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingUpo}
                onClick={() => void handleSaveUpo()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#163B5E] disabled:opacity-60"
              >
                <Vault className="h-3.5 w-3.5" />
                {savingUpo ? 'Zapisywanie…' : 'Zapisz UPO w Sejfie'}
              </button>
              <button
                type="button"
                onClick={() => setPendingUpo(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
              >
                Anuluj
              </button>
            </div>
          </div>
        )}

        {upoNotice && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
              upoNotice.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {upoNotice.kind === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{upoNotice.message}</span>
          </div>
        )}

        {/* Lista zarchiwizowanych UPO */}
        {visibleUpoRecords.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            Brak zapisanych potwierdzeń UPO dla {currentJpkType}. Po wysłaniu pliku przez Klient JPK WEB wrzuć tutaj pobrane UPO.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {visibleUpoRecords.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-2.5 bg-white p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                      <CheckCircle2 className="h-3 w-3" />
                      Wysłano i zarchiwizowano
                    </span>
                    <span className="font-semibold text-slate-900">
                      {rec.upoFileName}
                    </span>
                    <span className="text-slate-400">
                      ({formatFileSize(rec.upoSizeBytes)})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    Plik: <strong>{rec.xmlFileName}</strong> • {CEL_LABELS[rec.celZlozenia]} • Okres: {rec.dateFrom} — {rec.dateTo}
                  </div>
                  {rec.referenceNumber && (
                    <div className="font-mono text-[10px] text-slate-500">
                      Nr ref.: {rec.referenceNumber}
                    </div>
                  )}
                  <div className="font-mono text-[10px] text-slate-400">
                    XML SHA-256: {rec.xmlSha256.slice(0, 24)}… • Zapisano: {formatPolishTimestamp(rec.uploadedAt)}
                  </div>
                  {rec.notes && (
                    <div className="text-[11px] italic text-slate-500">{rec.notes}</div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadSavedUpo(rec)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2942] hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Pobierz UPO
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteUpo(rec.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                    title="Usuń z Sejfu"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
