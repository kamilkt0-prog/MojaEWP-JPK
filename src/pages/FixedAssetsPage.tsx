import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  FileDown,
  LayoutList,
  Plus,
  Table2,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { formatLocalDateIso, resolveAppNow } from '../domain/appClock';
import {
  ASSET_ACQUISITION_LABELS,
  ASSET_ACQUISITION_PLAIN_LABELS,
  ASSET_DISPOSAL_PLAIN_LABELS,
  ASSET_DISPOSAL_REASON_LABELS,
  ASSET_KIND_LABELS,
  COMMON_DEPRECIATION_PRESETS,
} from '../domain/dictionaries';
import { validateFixedAsset } from '../domain/jpkStValidators';
import {
  formatBpsPl,
  formatGroszePln,
  parsePercentToBps,
  parsePlnToGrosze,
  sumGrosze,
} from '../domain/money';
import { buildStPdfDocument } from '../domain/pdfDocuments';
import type {
  AppSettings,
  AssetAcquisitionCode,
  AssetDisposalReasonCode,
  AssetKind,
  AssetReclassification,
  FixedAssetEntry,
} from '../domain/types';
import { isValidKsefNumber } from '../domain/validators';
import { downloadPdfDocument } from '../utils/pdfDownload';

interface FixedAssetsPageProps {
  settings: AppSettings;
  assets: FixedAssetEntry[];
  onAdd: (
    asset: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onUpdate: (asset: FixedAssetEntry) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

interface AssetModalProps {
  initial?: FixedAssetEntry;
  defaultDate: string;
  onSave: (
    data: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
    existing?: FixedAssetEntry,
  ) => Promise<void>;
  onClose: () => void;
}

function AssetModal({ initial, defaultDate, onSave, onClose }: AssetModalProps) {
  const [assetKind, setAssetKind] = useState<AssetKind>(initial?.assetKind ?? 'ST');
  const [acquisitionDate, setAcquisitionDate] = useState(
    initial?.acquisitionDate ?? defaultDate,
  );
  const [acceptanceDate, setAcceptanceDate] = useState(
    initial?.acceptanceDate ?? defaultDate,
  );
  const [acceptanceDocNo, setAcceptanceDocNo] = useState(
    initial?.acceptanceDocumentNumber ?? '',
  );
  const [acquisitionType, setAcquisitionType] = useState<AssetAcquisitionCode>(
    initial?.acquisitionType ?? 'F',
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [kstSymbol, setKstSymbol] = useState(initial?.kstSymbol ?? '');
  const [rateText, setRateText] = useState(
    initial ? formatBpsPl(initial.depreciationRateBps, false) : '20,00',
  );
  const [initialValueText, setInitialValueText] = useState(
    initial ? formatGroszePln(initial.initialValueGrosze, false) : '',
  );
  const [updatedValueText, setUpdatedValueText] = useState(
    initial?.updatedInitialValueGrosze !== undefined
      ? formatGroszePln(initial.updatedInitialValueGrosze, false)
      : '',
  );
  const [isDisposed, setIsDisposed] = useState(Boolean(initial?.disposal));
  const [disposalDate, setDisposalDate] = useState(
    initial?.disposal?.date ?? defaultDate,
  );
  const [disposalReason, setDisposalReason] = useState<AssetDisposalReasonCode>(
    initial?.disposal?.reason ?? 'S',
  );
  const [disposalDocNo, setDisposalDocNo] = useState(
    initial?.disposal?.documentNumber ?? '',
  );
  const [ksefList, setKsefList] = useState<string[]>(
    initial?.disposal?.ksefNumbers.length ? [...initial.disposal.ksefNumbers] : [''],
  );
  const [reclassification, setReclassification] = useState<AssetReclassification>(
    initial?.reclassification ?? '2',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parsedBps = parsePercentToBps(rateText);
  const parsedInitial = parsePlnToGrosze(initialValueText);
  const parsedUpdated =
    updatedValueText.trim() === '' ? undefined : parsePlnToGrosze(updatedValueText);

  const dateOrderWarn =
    acquisitionDate && acceptanceDate && acquisitionDate > acceptanceDate;
  const disposalDateWarn =
    isDisposed && acceptanceDate && disposalDate && disposalDate < acceptanceDate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Podaj nazwę środka trwałego lub wartości niematerialnej i prawnej (F_7).');
      return;
    }
    if (parsedBps === null) {
      setError('Stawka amortyzacyjna (F_9) musi być liczbą od 0,00 do 100,00 (np. 20,00).');
      return;
    }
    if (parsedInitial === null || parsedInitial < 0) {
      setError('Wartość początkowa (F_10) musi być poprawną nieujemną kwotą w PLN.');
      return;
    }
    if (
      updatedValueText.trim() !== '' &&
      (parsedUpdated === undefined || parsedUpdated === null || parsedUpdated < 0)
    ) {
      setError('Zaktualizowana wartość początkowa (F_11) musi być nieujemną kwotą w PLN.');
      return;
    }

    let disposal: FixedAssetEntry['disposal'] | undefined;
    if (isDisposed) {
      if (!disposalDate || !disposalDocNo.trim()) {
        setError(
          'Wykreślenie wymaga podania kompletu danych: daty (F_12), przyczyny (F_13) oraz numeru dokumentu (F_14).',
        );
        return;
      }
      const cleanedKsef = ksefList.map((k) => k.trim()).filter(Boolean);
      for (const ksef of cleanedKsef) {
        if (!isValidKsefNumber(ksef)) {
          setError(`Nieprawidłowy numer KSeF w polu F_15: „${ksef}”.`);
          return;
        }
      }
      disposal = {
        date: disposalDate,
        reason: disposalReason,
        documentNumber: disposalDocNo.trim(),
        ksefNumbers: cleanedKsef,
      };
    }

    const payload: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'> = {
      assetKind,
      acquisitionDate,
      acceptanceDate,
      acceptanceDocumentNumber: acceptanceDocNo.trim() || undefined,
      acquisitionType,
      name: name.trim(),
      kstSymbol: kstSymbol.trim() || undefined,
      depreciationRateBps: parsedBps,
      initialValueGrosze: parsedInitial,
      updatedInitialValueGrosze: parsedUpdated === null ? undefined : parsedUpdated,
      disposal,
      reclassification,
    };

    const issues = validateFixedAsset({
      ...payload,
      id: initial?.id ?? 'preview',
      lp: initial?.lp ?? 1,
      createdAt: '',
      updatedAt: '',
    });
    const blockingError = issues.find((i) => i.severity === 'error');
    if (blockingError) {
      setError(blockingError.message);
      return;
    }

    setSaving(true);
    try {
      await onSave(payload, initial);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl safe-bottom"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {initial ? 'Edytuj składnik majątku' : 'Dodaj środek trwały lub WNiP'}
            </h2>
            <p className="text-xs text-slate-500">
              Pola F_1–F_16 zgodne ze strukturą JPK_ST(1) v1-2 (węzeł EWP).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij okno"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Ścisły wybór F_2 vs F_3 */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Typ składnika (wybór rozłączny F_2 albo F_3) *
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(['ST', 'WNIP'] as const).map((kind) => {
                const info = ASSET_KIND_LABELS[kind];
                const active = assetKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setAssetKind(kind)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-[#0F2942] bg-[#0F2942]/5 ring-1 ring-[#0F2942]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">{info.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{info.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {assetKind === 'ST'
                  ? 'Data nabycia / wytworzenia ST (F_2) *'
                  : 'Data nabycia WNiP (F_3) *'}
              </label>
              <input
                type="date"
                required
                value={acquisitionDate}
                onChange={(e) => setAcquisitionDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Data przyjęcia do używania (F_4) *
              </label>
              <input
                type="date"
                required
                value={acceptanceDate}
                onChange={(e) => setAcceptanceDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {dateOrderWarn && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Uwaga: data przyjęcia do używania (F_4) jest wcześniejsza niż data nabycia ({assetKind === 'ST' ? 'F_2' : 'F_3'}).
              </span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nazwa środka trwałego lub WNiP (F_7) *
            </label>
            <input
              type="text"
              required
              maxLength={256}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="np. Samochód dostawczy Renault Master"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Sposób nabycia (F_6) *
              </label>
              <select
                value={acquisitionType}
                onChange={(e) => setAcquisitionType(e.target.value as AssetAcquisitionCode)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
              >
                {Object.entries(ASSET_ACQUISITION_LABELS).map(([code, lbl]) => (
                  <option key={code} value={code}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nr dokumentu (F_5)
              </label>
              <input
                type="text"
                maxLength={256}
                value={acceptanceDocNo}
                onChange={(e) => setAcceptanceDocNo(e.target.value)}
                placeholder="np. OT/01/2027"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Symbol KŚT (F_8)
              </label>
              <input
                type="text"
                maxLength={256}
                value={kstSymbol}
                onChange={(e) => setKstSymbol(e.target.value)}
                placeholder="np. 742"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Stawka amortyzacji F_9 */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="block text-xs font-semibold text-slate-700">
              Stawka amortyzacyjna podstawowa % (F_9: 0,00 – 100,00) *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_DEPRECIATION_PRESETS.map((preset) => {
                const active = parsedBps === preset.bps;
                return (
                  <button
                    key={preset.bps}
                    type="button"
                    onClick={() => setRateText(formatBpsPl(preset.bps, false))}
                    title={preset.hint}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              inputMode="decimal"
              required
              value={rateText}
              onChange={(e) => setRateText(e.target.value)}
              placeholder="np. 20,00 albo 33,33"
              className="w-full max-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>

          {/* Wartości początkowe F_10 / F_11 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Wartość początkowa w PLN (F_10) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={initialValueText}
                onChange={(e) => setInitialValueText(e.target.value)}
                placeholder="np. 118500,00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Zaktualizowana wartość w PLN (F_11){' '}
                <span className="font-normal text-slate-400">(opcjonalnie)</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={updatedValueText}
                onChange={(e) => setUpdatedValueText(e.target.value)}
                placeholder="np. po ulepszeniu"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Niepodzielna grupa wykreślenia F_12–F_15 */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Składnik wykreślony z wykazu (F_12 – F_15)
                </div>
                <div className="text-xs text-slate-500">
                  Zaznacz tylko w razie sprzedaży, likwidacji, niedoboru lub kradzieży.
                </div>
              </div>
              <input
                type="checkbox"
                checked={isDisposed}
                onChange={(e) => setIsDisposed(e.target.checked)}
                className="h-5 w-5 rounded border-slate-300 accent-teal-700"
              />
            </label>

            {isDisposed && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Data wykreślenia (F_12) *
                    </label>
                    <input
                      type="date"
                      value={disposalDate}
                      onChange={(e) => setDisposalDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Przyczyna (F_13) *
                    </label>
                    <select
                      value={disposalReason}
                      onChange={(e) =>
                        setDisposalReason(e.target.value as AssetDisposalReasonCode)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                    >
                      {Object.entries(ASSET_DISPOSAL_REASON_LABELS).map(([code, lbl]) => (
                        <option key={code} value={code}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nr dokumentu (F_14) *
                    </label>
                    <input
                      type="text"
                      maxLength={256}
                      value={disposalDocNo}
                      onChange={(e) => setDisposalDocNo(e.target.value)}
                      placeholder="np. FV/ZBYCIE/01/2027"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                  </div>
                </div>

                {disposalDateWarn && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>Data wykreślenia (F_12) jest wcześniejsza niż data przyjęcia (F_4).</span>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">
                      Numery KSeF zbycia (opcjonalne, F_15)
                    </label>
                    <button
                      type="button"
                      onClick={() => setKsefList((prev) => [...prev, ''])}
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      + Dodaj kolejny KSeF
                    </button>
                  </div>
                  {ksefList.map((val, idx) => {
                    const invalid = val.trim().length > 0 && !isValidKsefNumber(val);
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            setKsefList((prev) =>
                              prev.map((item, i) => (i === idx ? e.target.value : item)),
                            )
                          }
                          placeholder="np. 5261040828-20270120-FEDCBA-654321-07"
                          className={`flex-1 rounded-xl border px-3 py-2 font-mono text-xs outline-none ${
                            invalid
                              ? 'border-rose-400 bg-rose-50/40'
                              : 'border-slate-200 focus:border-teal-600'
                          }`}
                        />
                        {ksefList.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setKsefList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Usuń numer KSeF"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* F_16 Reklasyfikacja */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-slate-800">
                Reklasyfikacja (F_16)
              </div>
              <div className="text-[11px] text-slate-500">
                Domyślnie „2 — NIE” zgodnie ze schematem JPK_ST(1).
              </div>
            </div>
            <select
              value={reclassification}
              onChange={(e) =>
                setReclassification(e.target.value as AssetReclassification)
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-teal-600"
            >
              <option value="2">2 — NIE</option>
              <option value="1">1 — TAK</option>
            </select>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/70"
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#0F2942] px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E] disabled:opacity-60"
          >
            {saving ? 'Zapisywanie…' : 'Zapisz w wykazie'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function FixedAssetsPage({
  settings,
  assets,
  onAdd,
  onUpdate,
  onDelete,
}: FixedAssetsPageProps) {
  const [viewMode, setViewMode] = useState<'modern' | 'official'>('modern');
  const [editing, setEditing] = useState<FixedAssetEntry | null | 'new'>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const sortedAssets = useMemo(
    () =>
      [...assets].sort(
        (a, b) => a.lp - b.lp || a.acceptanceDate.localeCompare(b.acceptanceDate),
      ),
    [assets],
  );
  const activeAssets = sortedAssets.filter((a) => !a.disposal);
  const disposedAssets = sortedAssets.filter((a) => Boolean(a.disposal));
  const totalActiveValueGrosze = sumGrosze(
    activeAssets.map((a) => a.updatedInitialValueGrosze ?? a.initialValueGrosze),
  );
  const totalInitialValueAllGrosze = sumGrosze(
    sortedAssets.map((a) => a.initialValueGrosze),
  );

  const handleSave = async (
    data: Omit<FixedAssetEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
    existing?: FixedAssetEntry,
  ) => {
    if (existing) {
      await onUpdate({ ...existing, ...data });
    } else {
      await onAdd(data);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const appNow = resolveAppNow(settings.clock);
      const currentYear = appNow.getFullYear();
      const built = buildStPdfDocument({
        settings,
        assets: sortedAssets,
        dateFrom: `${currentYear}-01-01`,
        dateTo: `${currentYear}-12-31`,
        generatedAt: appNow,
      });
      await downloadPdfDocument(built.docDefinition, built.fileName);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Nota prawna */}
      <div className="rounded-2xl border border-teal-200/80 bg-teal-50/70 p-4 text-xs text-teal-950">
        <div className="flex items-start gap-2.5">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
          <div>
            <strong>Zwolnienie z wysyłki, obowiązek prowadzenia:</strong> zgodnie z Dz.U. 2026 poz. 1697 ryczałtowcy nie muszą <em>wysyłać</em> pliku <strong>JPK_ST(1)</strong> za lata 2026–2028, ale wykaz środków trwałych i WNiP należy prowadzić na bieżąco. Aplikacja wspiera pełny eksport <strong>XML (węzeł EWP)</strong> oraz pobranie <strong>urzędowej tabeli PDF</strong>.
          </div>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Aktywne składniki
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {activeAssets.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            ST: {activeAssets.filter((a) => a.assetKind === 'ST').length} • WNiP:{' '}
            {activeAssets.filter((a) => a.assetKind === 'WNIP').length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Wartość aktywnego majątku
          </div>
          <div className="mt-2 text-2xl font-bold text-teal-800 tabular-nums">
            {formatGroszePln(totalActiveValueGrosze)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Z uwzględnieniem aktualizacji wartości
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Wykreślone (zbyte / zlikw.)
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-700 tabular-nums">
            {disposedAssets.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Łącznie pozycji w wykazie: {sortedAssets.length}
          </div>
        </div>
      </div>

      {/* Pasek narzędzi */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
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
            Tabela urzędowa
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] shadow-xs hover:bg-slate-50 disabled:opacity-60 sm:text-sm"
          >
            <FileDown className="h-4 w-4 text-teal-700" />
            {downloadingPdf ? 'Generuję PDF…' : 'Pobierz PDF (tabela)'}
          </button>
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#163B5E] sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Dodaj ST / WNiP
          </button>
        </div>
      </div>

      {/* WIDOK NOWOCZESNY */}
      {viewMode === 'modern' && (
        <div className="space-y-3">
          {/* Karty na telefonie */}
          <div className="space-y-3 md:hidden">
            {sortedAssets.map((asset) => {
              const disposed = Boolean(asset.disposal);
              return (
                <div
                  key={asset.id}
                  className={`rounded-2xl border p-4 shadow-xs ${
                    disposed
                      ? 'border-slate-200 bg-slate-50 opacity-75'
                      : 'border-slate-200/80 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-slate-400 tabular-nums">
                          #{asset.lp}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            asset.assetKind === 'ST'
                              ? 'bg-sky-50 text-sky-800'
                              : 'bg-purple-50 text-purple-800'
                          }`}
                        >
                          {asset.assetKind === 'ST' ? 'ST' : 'WNiP'}
                        </span>
                        {disposed && (
                          <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            Wykreślono
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-sm font-bold text-slate-900">
                        {asset.name}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-[#0F2942] tabular-nums">
                        {formatGroszePln(
                          asset.updatedInitialValueGrosze ?? asset.initialValueGrosze,
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatBpsPl(asset.depreciationRateBps)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 text-xs text-slate-500 tabular-nums">
                    Data przyjęcia: {asset.acceptanceDate}
                    {asset.kstSymbol ? ` • KŚT: ${asset.kstSymbol}` : ''}
                    {asset.disposal ? ` • Wykr.: ${asset.disposal.date}` : ''}
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(asset)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edytuj
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDelete(asset.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Usuń
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabela na desktopie */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Lp.</th>
                    <th className="px-4 py-3">Typ</th>
                    <th className="px-4 py-3">Nazwa składnika</th>
                    <th className="px-4 py-3">Data przyjęcia</th>
                    <th className="px-4 py-3 text-right">Stawka amortyzacyjna</th>
                    <th className="px-4 py-3 text-right">Wartość pocz. / zakt.</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Akcje</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedAssets.map((asset) => {
                    const disposed = Boolean(asset.disposal);
                    return (
                      <tr
                        key={asset.id}
                        className={disposed ? 'bg-slate-50/70 opacity-70' : 'hover:bg-slate-50/70'}
                      >
                        <td className="px-4 py-3 font-medium text-slate-500 tabular-nums">
                          {asset.lp}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                              asset.assetKind === 'ST'
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-purple-50 text-purple-800'
                            }`}
                          >
                            {asset.assetKind === 'ST' ? 'ST' : 'WNiP'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{asset.name}</div>
                          <div className="text-xs text-slate-500">
                            {asset.acceptanceDocumentNumber || 'Brak nr OT'}
                            {asset.kstSymbol ? ` • KŚT ${asset.kstSymbol}` : ''}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700 tabular-nums">
                          {asset.acceptanceDate}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-700 tabular-nums">
                          {formatBpsPl(asset.depreciationRateBps)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          <div className="font-bold text-slate-900">
                            {formatGroszePln(asset.initialValueGrosze)}
                          </div>
                          {asset.updatedInitialValueGrosze !== undefined && (
                            <div className="text-[11px] font-medium text-teal-700">
                              Zakt.: {formatGroszePln(asset.updatedInitialValueGrosze)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {disposed ? (
                            <span className="rounded-md bg-slate-200 px-2 py-0.5 font-semibold text-slate-700">
                              Wykreślono ({asset.disposal?.date})
                            </span>
                          ) : (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                              Aktywny
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditing(asset)}
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-white hover:text-slate-900"
                              title="Edytuj"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDelete(asset.id)}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              title="Usuń"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

          {sortedAssets.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">
              Wykaz środków trwałych i WNiP jest pusty (pusty wykaz `&lt;EWP /&gt;` jest poprawny w świetle XSD).
            </div>
          )}
        </div>
      )}

      {/* WIDOK URZĘDOWY */}
      {viewMode === 'official' && (
        <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            Urzędowy układ Wykazu Środków Trwałych oraz WNiP dla podmiotów prowadzących ewidencję przychodów. Przesuń tabelę w bok na mniejszym ekranie.
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[1280px] w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#0F2942] text-white">
                  <th className="border border-slate-600 px-2 py-2.5 text-center">Lp.</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-center">Data nabycia</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-center">Data przyjęcia do używania</th>
                  <th className="border border-slate-600 px-2 py-2.5">Nazwa i nr dokumentu stwierdzającego nabycie</th>
                  <th className="border border-slate-600 px-2 py-2.5">Nazwa środka trwałego lub wartości niematerialnej i prawnej</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-center">Symbol Klasyfikacji Środków Trwałych (KŚT)</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-right">Wartość początkowa</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-right">Stawka amortyzacyjna</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-right">Zaktualizowana wartość początkowa</th>
                  <th className="border border-slate-600 px-2 py-2.5 text-center">Data likwidacji/zbycia</th>
                  <th className="border border-slate-600 px-2 py-2.5">Przyczyna likwidacji/zbycia</th>
                </tr>
              </thead>
              <tbody>
                {sortedAssets.map((asset) => {
                  const acqLabel = ASSET_ACQUISITION_PLAIN_LABELS[asset.acquisitionType];
                  const ksefList = asset.disposal?.ksefNumbers.filter(Boolean) ?? [];
                  return (
                    <tr
                      key={asset.id}
                      className={asset.disposal ? 'bg-slate-50 text-slate-600' : 'hover:bg-slate-50'}
                    >
                      <td className="border border-slate-200 px-2 py-2 text-center tabular-nums">
                        {asset.lp}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center whitespace-nowrap tabular-nums">
                        <div>{asset.acquisitionDate}</div>
                        <div className="text-[10px] text-slate-500">
                          {asset.assetKind === 'ST' ? 'ST' : 'WNiP'}
                        </div>
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center whitespace-nowrap tabular-nums">
                        {asset.acceptanceDate}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-[11px]">
                        <div>{acqLabel}</div>
                        {asset.acceptanceDocumentNumber?.trim() && (
                          <div className="text-slate-500">{asset.acceptanceDocumentNumber.trim()}</div>
                        )}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 font-medium">
                        {asset.name}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center tabular-nums">
                        {asset.kstSymbol ?? '—'}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right font-semibold tabular-nums">
                        {formatGroszePln(asset.initialValueGrosze, false)}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right tabular-nums">
                        {formatBpsPl(asset.depreciationRateBps)}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-right tabular-nums">
                        {asset.updatedInitialValueGrosze !== undefined
                          ? formatGroszePln(asset.updatedInitialValueGrosze, false)
                          : '—'}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-center whitespace-nowrap tabular-nums">
                        {asset.disposal ? asset.disposal.date : '—'}
                      </td>
                      <td className="border border-slate-200 px-2 py-2 text-[11px]">
                        {asset.disposal ? (
                          <div className="space-y-0.5">
                            <div>{ASSET_DISPOSAL_PLAIN_LABELS[asset.disposal.reason]}</div>
                            <div className="text-slate-500">Dok.: {asset.disposal.documentNumber}</div>
                            {ksefList.length > 0 && (
                              <div className="font-mono text-[10px] text-slate-500">
                                KSeF: {ksefList.join(', ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
                {sortedAssets.length === 0 && (
                  <tr>
                    <td colSpan={11} className="border border-slate-200 px-4 py-8 text-center text-slate-500">
                      Brak składników majątku w wykazie.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold text-slate-900">
                  <td colSpan={6} className="border border-slate-300 px-2 py-2.5 text-right">
                    Razem wartość początkowa:
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-right tabular-nums">
                    {formatGroszePln(totalInitialValueAllGrosze, false)}
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-center font-normal text-slate-500">
                    —
                  </td>
                  <td className="border border-slate-300 px-2 py-2.5 text-right text-teal-800 tabular-nums">
                    {formatGroszePln(totalActiveValueGrosze, false)}
                  </td>
                  <td colSpan={2} className="border border-slate-300 px-2 py-2.5 text-center font-normal text-slate-500">
                    PLN • Aktywne: {activeAssets.length} / Wykreślone: {disposedAssets.length}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <AssetModal
          initial={editing === 'new' ? undefined : editing}
          defaultDate={formatLocalDateIso(resolveAppNow(settings.clock))}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
