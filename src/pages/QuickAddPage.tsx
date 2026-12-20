import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  FilePlus2,
  Lock,
  Plus,
  ReceiptText,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  DOCUMENT_TYPE_LABELS,
  RYCZALT_RATE_MAP,
  RYCZALT_RATES,
} from '../domain/dictionaries';
import { formatGroszePln, parsePlnToGrosze, sumGrosze } from '../domain/money';
import type {
  AppSettings,
  DocumentType,
  RevenueEntry,
  RyczaltRate,
} from '../domain/types';
import {
  isValidKsefNumber,
  looksLikePesel,
  mustOmitContractorAndKsef,
} from '../domain/validators';

interface QuickAddPageProps {
  settings: AppSettings;
  existingEntries: RevenueEntry[];
  onAddEntry: (
    entry: Omit<RevenueEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onSaved: () => void;
}

interface DraftLine {
  id: string;
  rate: RyczaltRate;
  amountText: string;
  description: string;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function QuickAddPage({
  settings,
  existingEntries,
  onAddEntry,
  onSaved,
}: QuickAddPageProps) {
  const defaultRate: RyczaltRate = settings.favoriteRates[0] ?? '5.5';
  const defaultDate = `${settings.taxYear}-02-01`;

  const [docType, setDocType] = useState<DocumentType>('INVOICE_KSEF');
  const [entryDate, setEntryDate] = useState(todayIso());
  const [revenueDate, setRevenueDate] = useState(defaultDate);
  const [documentNumber, setDocumentNumber] = useState('');
  const [ksefNumber, setKsefNumber] = useState('');
  const [contractorCountryCode, setContractorCountryCode] = useState('PL');
  const [contractorTaxId, setContractorTaxId] = useState('');
  const [contractorName, setContractorName] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentReceivedDate, setPaymentReceivedDate] = useState('');
  const [currencyCode, setCurrencyCode] = useState('EUR');
  const [foreignAmount, setForeignAmount] = useState('');
  const [nbpRateText, setNbpRateText] = useState('');
  const [showAllRates, setShowAllRates] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([
    { id: crypto.randomUUID(), rate: defaultRate, amountText: '', description: '' },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const availableTypes: DocumentType[] = [
    'INVOICE_KSEF',
    'INVOICE_NON_KSEF',
    'CORRECTION',
    'INTERNAL_DOC',
    ...(settings.modules.fiscalCashRegister ? (['FISCAL_REPORT'] as const) : []),
  ];

  const hideContractorAndKsef = mustOmitContractorAndKsef(docType);
  const peselDetected = !hideContractorAndKsef && looksLikePesel(contractorTaxId);
  const duplicateDetected =
    documentNumber.trim().length > 0 &&
    existingEntries.some(
      (e) =>
        e.status === 'ACTIVE' &&
        e.documentNumber.trim().toLowerCase() === documentNumber.trim().toLowerCase(),
    );
  const ksefInvalid =
    !hideContractorAndKsef &&
    ksefNumber.trim().length > 0 &&
    !isValidKsefNumber(ksefNumber);

  const visibleRates = showAllRates
    ? RYCZALT_RATES.map((r) => r.value)
    : settings.favoriteRates;

  const parsedLines = lines.map((line) => ({
    ...line,
    grosze: parsePlnToGrosze(line.amountText),
  }));

  const validGrosze = parsedLines
    .map((l) => l.grosze)
    .filter((g): g is number => g !== null);
  const previewTotalGrosze = sumGrosze(validGrosze);

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      { id: crypto.randomUUID(), rate: defaultRate, amountText: '', description: '' },
    ]);
    setShowAllRates(true);
  };

  const handleRemoveLine = (id: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!documentNumber.trim()) {
      setFormError('Wpisz numer dowodu (np. FV/06/2027).');
      return;
    }

    if (peselDetected) {
      setFormError(
        'W polu NIP wpisano 11 cyfr (wygląda na PESEL). Zostaw pole puste dla osoby prywatnej lub wpisz 10-cyfrowy NIP firmy.',
      );
      return;
    }

    if (ksefInvalid) {
      setFormError('Numer KSeF nie pasuje do oficjalnego wzoru Ministerstwa Finansów.');
      return;
    }

    const builtLines = [];
    for (const line of parsedLines) {
      if (line.grosze === null) {
        setFormError('Sprawdź format kwoty (np. 1250,50 lub -450,00 dla korekty).');
        return;
      }
      if (line.grosze === 0) {
        setFormError('Kwota pozycji nie może wynosić 0,00 zł (JPK_EWP zabrania wierszy zerowych).');
        return;
      }
      builtLines.push({
        rate: line.rate,
        amountGrosze: line.grosze,
        description: line.description.trim() || undefined,
      });
    }

    setSaving(true);
    try {
      await onAddEntry({
        entryDate,
        revenueDate,
        documentNumber: documentNumber.trim(),
        documentType: docType,
        ksefNumber:
          !hideContractorAndKsef && ksefNumber.trim() ? ksefNumber.trim() : undefined,
        contractorCountryCode:
          !hideContractorAndKsef && contractorTaxId.trim()
            ? contractorCountryCode
            : undefined,
        contractorTaxId:
          !hideContractorAndKsef && contractorTaxId.trim()
            ? contractorTaxId.replace(/[\s-]/g, '').toUpperCase()
            : undefined,
        contractorName:
          !hideContractorAndKsef && contractorName.trim()
            ? contractorName.trim()
            : undefined,
        currency:
          settings.modules.foreignCurrencies && foreignAmount.trim() && nbpRateText.trim()
            ? {
                code: currencyCode,
                foreignAmountCents: parsePlnToGrosze(foreignAmount) ?? 0,
                nbpRate: Number(nbpRateText.replace(',', '.')) || 0,
                nbpTableNumber: 'Ręcznie (Etap 1)',
                nbpRateDate: revenueDate,
              }
            : undefined,
        lines: builtLines,
        notes: notes.trim() || undefined,
        paymentReceivedDate:
          settings.modules.kasowyPit && paymentReceivedDate
            ? paymentReceivedDate
            : undefined,
        status: 'ACTIVE',
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Zapowiedź importu XML KSeF (Etap 2) */}
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Import faktury XML z KSeF (FA(3)) — przeciągnij i upuść
            </div>
            <div className="text-xs text-slate-500">
              Pełny automatyczny odczyt pliku XML dodamy w Etapie 2. Poniżej działa już ręczny formularz.
            </div>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          Etap 2
        </span>
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6"
      >
        {/* Typ dokumentu */}
        <div>
          <label className="mb-2.5 block text-sm font-semibold text-slate-900">
            Rodzaj dokumentu
          </label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {availableTypes.map((type) => {
              const info = DOCUMENT_TYPE_LABELS[type];
              const active = docType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setDocType(type)}
                  className={`rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-[#0F2942] bg-[#0F2942] text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold sm:text-sm">{info.label}</div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {DOCUMENT_TYPE_LABELS[docType].description}
          </p>
        </div>

        {/* Daty i numer dowodu */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nr dowodu (K_4) *
            </label>
            <input
              type="text"
              required
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder={docType === 'INTERNAL_DOC' ? 'DW/02/2027' : 'FV/06/2027'}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Data przychodu (K_3) *
            </label>
            <input
              type="date"
              required
              value={revenueDate}
              onChange={(e) => setRevenueDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Data wpisu (K_2) *
            </label>
            <input
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
        </div>

        {/* Ostrzeżenie o duplikacie */}
        {duplicateDetected && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Uwaga — możliwy duplikat:</strong> w ewidencji istnieje już aktywny dokument o numerze <strong>{documentNumber.trim()}</strong>.
            </span>
          </div>
        )}

        {/* Opcjonalna data zapłaty (tylko gdy włączony Kasowy PIT) */}
        {settings.modules.kasowyPit && (
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4">
            <label className="mb-1 block text-xs font-semibold text-teal-900">
              Data otrzymania zapłaty (moduł Kasowy PIT)
            </label>
            <input
              type="date"
              value={paymentReceivedDate}
              onChange={(e) => setPaymentReceivedDate(e.target.value)}
              className="w-full max-w-xs rounded-xl border border-teal-200 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-teal-600"
            />
          </div>
        )}

        {/* Kontrahent i KSeF — automatycznie ukryte dla DW i Raportu z kasy */}
        {hideContractorAndKsef ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            <Lock className="h-4 w-4 shrink-0 text-slate-500" />
            <span>
              Dla dokumentu typu <strong>{DOCUMENT_TYPE_LABELS[docType].label}</strong> pola <strong>K_5 (KSeF)</strong>, <strong>K_6 (kraj)</strong> i <strong>K_7 (NIP)</strong> są automatycznie ukryte i pozostaną puste w pliku XML.
            </span>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <ReceiptText className="h-4 w-4" />
              Dane KSeF i kontrahenta
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Numer KSeF (K_5){' '}
                <span className="font-normal text-slate-400">
                  {docType === 'INVOICE_KSEF' ? '(wymagany dla KSeF)' : '(opcjonalnie)'}
                </span>
              </label>
              <input
                type="text"
                value={ksefNumber}
                onChange={(e) => setKsefNumber(e.target.value)}
                placeholder="np. 5261040828-20270201-A1B2C3-D4E5F6-01"
                className={`w-full rounded-xl border bg-white px-3 py-2.5 font-mono text-xs outline-none focus:ring-2 ${
                  ksefInvalid
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                    : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                }`}
              />
              {ksefInvalid && (
                <p className="mt-1 text-xs text-rose-600">
                  Format numeru KSeF nie odpowiada wzorowi Ministerstwa Finansów.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kraj (K_6)
                </label>
                <select
                  value={contractorCountryCode}
                  onChange={(e) => setContractorCountryCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  NIP kontrahenta (K_7){' '}
                  <span className="font-normal text-slate-400">
                    (puste dla osoby prywatnej)
                  </span>
                </label>
                <input
                  type="text"
                  value={contractorTaxId}
                  onChange={(e) => setContractorTaxId(e.target.value)}
                  placeholder="np. 7740001454 (nigdy PESEL!)"
                  className={`w-full rounded-xl border bg-white px-3 py-2.5 text-sm tabular-nums outline-none focus:ring-2 ${
                    peselDetected
                      ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                  }`}
                />
                {peselDetected && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    To wygląda na PESEL (11 cyfr). W JPK_EWP podajemy tylko NIP firmy!
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Nazwa kontrahenta{' '}
                <span className="font-normal text-slate-400">(tylko dla Ciebie, nie trafia do XML)</span>
              </label>
              <input
                type="text"
                value={contractorName}
                onChange={(e) => setContractorName(e.target.value)}
                placeholder="np. Bud-Instal Sp. z o.o."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>
          </div>
        )}

        {/* Opcjonalna sekcja walut obcych (tylko gdy włączona w Ustawieniach) */}
        {settings.modules.foreignCurrencies && (
          <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-sky-900">
              Waluta obca i kurs NBP (moduł opcjonalny)
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600"
              >
                <option value="EUR">EUR — Euro</option>
                <option value="USD">USD — Dolar USA</option>
                <option value="GBP">GBP — Funt brytyjski</option>
                <option value="CHF">CHF — Frank szwajcarski</option>
                <option value="CZK">CZK — Korona czeska</option>
              </select>
              <input
                type="text"
                value={foreignAmount}
                onChange={(e) => setForeignAmount(e.target.value)}
                placeholder="Kwota w walucie (np. 1000,00)"
                className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-sky-600"
              />
              <input
                type="text"
                value={nbpRateText}
                onChange={(e) => setNbpRateText(e.target.value)}
                placeholder="Kurs NBP (np. 4,2850)"
                className="rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm tabular-nums outline-none focus:border-sky-600"
              />
            </div>
            <p className="text-[11px] text-sky-800">
              Automatyczne pobieranie tabeli A NBP z dnia roboczego przed K_3 dodamy w kolejnym kroku. Kwotę w PLN poniżej wpisz w groszach.
            </p>
          </div>
        )}

        {/* Pozycje kwotowe i stawki */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-semibold text-slate-900">
              Kwota przychodu w PLN i stawka ryczałtu
            </label>
            <button
              type="button"
              onClick={() => setShowAllRates((v) => !v)}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              {showAllRates ? 'Pokaż tylko ulubione stawki' : 'Inna stawka (pokaż wszystkie 9)'}
            </button>
          </div>

          {lines.map((line, idx) => (
            <div
              key={line.id}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {visibleRates.map((rate) => {
                    const active = line.rate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((item) =>
                              item.id === line.id ? { ...item, rate } : item,
                            ),
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                          active
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {active && <Check className="h-3 w-3" />}
                        {RYCZALT_RATE_MAP[rate].label}
                      </button>
                    );
                  })}
                </div>
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveLine(line.id)}
                    aria-label="Usuń pozycję"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Kwota PLN {idx + 1} (K_8) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={line.amountText}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.id === line.id
                            ? { ...item, amountText: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder={docType === 'CORRECTION' ? 'np. -450,00' : 'np. 1250,00'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Opis roboczy (opcjonalnie)
                  </label>
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((item) =>
                          item.id === line.id
                            ? { ...item, description: e.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="np. Usługi budowlane"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleAddLine}
              className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-teal-400 bg-teal-50/50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Rozbij fakturę na kolejną stawkę
            </button>
            <div className="text-sm font-semibold text-slate-800 tabular-nums">
              Razem:{' '}
              <span className="text-[#0F2942]">
                {formatGroszePln(previewTotalGrosze)}
              </span>
            </div>
          </div>
        </div>

        {/* Uwagi */}
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Uwagi (K_10) <span className="font-normal text-slate-400">(opcjonalnie, max 256 znaków)</span>
          </label>
          <input
            type="text"
            maxLength={256}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dodatkowe informacje do ewidencji…"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
          />
        </div>

        {formError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {formError}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onSaved}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={saving || peselDetected || ksefInvalid}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E] disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            {saving ? 'Zapisywanie…' : 'Zapisz w ewidencji'}
          </button>
        </div>
      </form>
    </div>
  );
}
