import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  FilePlus2,
  Info,
  Loader2,
  Lock,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  DOCUMENT_TYPE_LABELS,
  RYCZALT_RATE_MAP,
  RYCZALT_RATES,
} from '../domain/dictionaries';
import { describeRevenueEntryChanges } from '../domain/entryDiff';
import { parseKsefInvoiceXml } from '../domain/ksefInvoiceParser';
import {
  formatGroszePln,
  formatGroszeXml,
  getEntryTotalGrosze,
  parsePlnToGrosze,
  sumGrosze,
} from '../domain/money';
import {
  convertForeignToPlnGrosze,
  fetchNbpMidRateBeforeDate,
  getPreviousPolishBusinessDay,
  parseNbpRateScaled,
} from '../domain/nbp';
import type {
  AppSettings,
  DocumentType,
  RevenueEntry,
  RyczaltRate,
} from '../domain/types';
import {
  isValidDateString,
  isValidKsefNumber,
  isValidPolishNip,
  looksLikePesel,
  MAX_NATURAL_JPK,
  mustOmitContractorAndKsef,
} from '../domain/validators';

interface QuickAddPageProps {
  settings: AppSettings;
  existingEntries: RevenueEntry[];
  editingEntry?: RevenueEntry | null;
  onAddEntry: (
    entry: Omit<RevenueEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onUpdateEntry?: (entry: RevenueEntry) => Promise<void>;
  onSaved: () => void;
  onCancel?: () => void;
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
  editingEntry,
  onAddEntry,
  onUpdateEntry,
  onSaved,
  onCancel,
}: QuickAddPageProps) {
  const defaultRate: RyczaltRate = settings.favoriteRates[0] ?? '5.5';
  const defaultDate = `${settings.taxYear}-02-01`;
  const isEditing = Boolean(editingEntry);

  const [lpText, setLpText] = useState(editingEntry ? String(editingEntry.lp) : '');
  const [entryStatus, setEntryStatus] = useState<'ACTIVE' | 'CANCELLED'>(
    editingEntry?.status ?? 'ACTIVE',
  );
  const [docType, setDocType] = useState<DocumentType>(
    editingEntry?.documentType ?? 'INVOICE_KSEF',
  );
  const [entryDate, setEntryDate] = useState(editingEntry?.entryDate ?? todayIso());
  const [revenueDate, setRevenueDate] = useState(
    editingEntry?.revenueDate ?? defaultDate,
  );
  const [documentNumber, setDocumentNumber] = useState(
    editingEntry?.documentNumber ?? '',
  );
  const [ksefNumber, setKsefNumber] = useState(editingEntry?.ksefNumber ?? '');
  const [contractorCountryCode, setContractorCountryCode] = useState(
    editingEntry?.contractorCountryCode ?? 'PL',
  );
  const [contractorTaxId, setContractorTaxId] = useState(
    editingEntry?.contractorTaxId ?? '',
  );
  const [contractorName, setContractorName] = useState(
    editingEntry?.contractorName ?? '',
  );
  const [notes, setNotes] = useState(editingEntry?.notes ?? '');
  const [paymentReceivedDate, setPaymentReceivedDate] = useState(
    editingEntry?.paymentReceivedDate ?? '',
  );
  const [currencyCode, setCurrencyCode] = useState(
    editingEntry?.currency?.code ?? 'EUR',
  );
  const [foreignAmount, setForeignAmount] = useState(
    editingEntry?.currency
      ? formatGroszePln(editingEntry.currency.foreignAmountCents, false)
      : '',
  );
  const [nbpRateText, setNbpRateText] = useState(
    editingEntry?.currency
      ? String(editingEntry.currency.nbpRate).replace('.', ',')
      : '',
  );
  const [nbpTableNumber, setNbpTableNumber] = useState(
    editingEntry?.currency?.nbpTableNumber ?? '',
  );
  const [nbpRateDate, setNbpRateDate] = useState(
    editingEntry?.currency?.nbpRateDate ?? '',
  );
  const [nbpLoading, setNbpLoading] = useState(false);
  const [nbpStatus, setNbpStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [showAllRates, setShowAllRates] = useState(() =>
    editingEntry
      ? editingEntry.lines.some((l) => !settings.favoriteRates.includes(l.rate))
      : false,
  );
  const [lines, setLines] = useState<DraftLine[]>(() =>
    editingEntry
      ? editingEntry.lines.map((l) => ({
          id: crypto.randomUUID(),
          rate: l.rate,
          amountText: formatGroszePln(l.amountGrosze, false),
          description: l.description ?? '',
        }))
      : [{ id: crypto.randomUUID(), rate: defaultRate, amountText: '', description: '' }],
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Import faktury XML z KSeF (FA(2) / FA(3)) — przeciągnij i upuść
  const ksefFileInputRef = useRef<HTMLInputElement | null>(null);
  const [ksefDragOver, setKsefDragOver] = useState(false);
  const [ksefImportNotice, setKsefImportNotice] = useState<{
    kind: 'ok' | 'error';
    message: string;
    warnings?: string[];
  } | null>(null);
  const [forceShowCurrency, setForceShowCurrency] = useState(false);

  const handleImportKsefFile = async (file: File | undefined) => {
    if (!file) return;
    setKsefImportNotice(null);
    setFormError(null);

    try {
      const text = await file.text();
      const parsed = parseKsefInvoiceXml(text, file.name);
      if (!parsed.ok) {
        setKsefImportNotice({ kind: 'error', message: parsed.error });
        return;
      }

      const d = parsed.data;
      setDocType(d.documentType);
      setDocumentNumber(d.documentNumber);
      setRevenueDate(d.revenueDate);
      setEntryDate(todayIso());
      if (d.ksefNumber) setKsefNumber(d.ksefNumber);
      if (d.contractorCountryCode) setContractorCountryCode(d.contractorCountryCode);
      setContractorTaxId(d.contractorTaxId ?? '');
      setContractorName(d.contractorName ?? '');

      if (d.currencyCode !== 'PLN') {
        setForceShowCurrency(true);
        setCurrencyCode(d.currencyCode);
        setForeignAmount(formatGroszeXml(d.netAmountGrosze).replace('.', ','));
        setNbpRateText('');
        setNbpTableNumber('');
        setNbpRateDate('');
      } else {
        setLines((prev) => {
          const first = prev[0] ?? {
            id: crypto.randomUUID(),
            rate: defaultRate,
            amountText: '',
            description: '',
          };
          return [
            {
              ...first,
              amountText: formatGroszeXml(d.netAmountGrosze).replace('.', ','),
              description: d.descriptionHint ?? first.description,
            },
          ];
        });
      }

      const amountSummary =
        d.currencyCode === 'PLN'
          ? formatGroszePln(d.netAmountGrosze)
          : `${formatGroszePln(d.netAmountGrosze, false)} ${d.currencyCode}`;

      setKsefImportNotice({
        kind: 'ok',
        message: `Wczytano fakturę KSeF ${d.documentNumber} (${amountSummary}) — wybierz tylko stawkę ryczałtu i zapisz.`,
        warnings: d.warnings,
      });
    } catch {
      setKsefImportNotice({
        kind: 'error',
        message: 'Nie udało się odczytać wybranego pliku XML.',
      });
    }
  };

  const resetFormToEntry = useCallback(
    (entry: RevenueEntry | null | undefined) => {
      if (entry) {
        setLpText(String(entry.lp));
        setEntryStatus(entry.status);
        setDocType(entry.documentType);
        setEntryDate(entry.entryDate);
        setRevenueDate(entry.revenueDate);
        setDocumentNumber(entry.documentNumber);
        setKsefNumber(entry.ksefNumber ?? '');
        setContractorCountryCode(entry.contractorCountryCode ?? 'PL');
        setContractorTaxId(entry.contractorTaxId ?? '');
        setContractorName(entry.contractorName ?? '');
        setNotes(entry.notes ?? '');
        setPaymentReceivedDate(entry.paymentReceivedDate ?? '');
        setCurrencyCode(entry.currency?.code ?? 'EUR');
        setForeignAmount(
          entry.currency
            ? formatGroszePln(entry.currency.foreignAmountCents, false)
            : '',
        );
        setNbpRateText(
          entry.currency ? String(entry.currency.nbpRate).replace('.', ',') : '',
        );
        setNbpTableNumber(entry.currency?.nbpTableNumber ?? '');
        setNbpRateDate(entry.currency?.nbpRateDate ?? '');
        setLines(
          entry.lines.map((l) => ({
            id: crypto.randomUUID(),
            rate: l.rate,
            amountText: formatGroszePln(l.amountGrosze, false),
            description: l.description ?? '',
          })),
        );
        setShowAllRates(
          entry.lines.some((l) => !settings.favoriteRates.includes(l.rate)),
        );
      } else {
        setLpText('');
        setEntryStatus('ACTIVE');
        setDocType('INVOICE_KSEF');
        setEntryDate(todayIso());
        setRevenueDate(`${settings.taxYear}-02-01`);
        setDocumentNumber('');
        setKsefNumber('');
        setContractorCountryCode('PL');
        setContractorTaxId('');
        setContractorName('');
        setNotes('');
        setPaymentReceivedDate('');
        setCurrencyCode('EUR');
        setForeignAmount('');
        setNbpRateText('');
        setNbpTableNumber('');
        setNbpRateDate('');
        setLines([
          {
            id: crypto.randomUUID(),
            rate: settings.favoriteRates[0] ?? '5.5',
            amountText: '',
            description: '',
          },
        ]);
        setShowAllRates(false);
      }
      setNbpStatus(null);
      setFormError(null);
    },
    [settings.favoriteRates, settings.taxYear],
  );

  // Synchronizacja formularza po przełączeniu wpisu do edycji lub na nowy wpis
  useEffect(() => {
    resetFormToEntry(editingEntry);
    if (editingEntry) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEntry?.id, editingEntry?.updatedAt]);

  // Zawsze pokazuj zapisany już rodzaj dokumentu, nawet jeśli moduł kasy został później wyłączony
  const baseTypes: DocumentType[] = [
    'INVOICE_KSEF',
    'INVOICE_NON_KSEF',
    'CORRECTION',
    'INTERNAL_DOC',
    ...(settings.modules.fiscalCashRegister ? (['FISCAL_REPORT'] as const) : []),
  ];
  const availableTypes: DocumentType[] =
    editingEntry && !baseTypes.includes(editingEntry.documentType)
      ? [...baseTypes, editingEntry.documentType]
      : baseTypes;

  const showCurrencySection =
    settings.modules.foreignCurrencies ||
    Boolean(editingEntry?.currency) ||
    forceShowCurrency;
  const showPaymentDateSection =
    settings.modules.kasowyPit || Boolean(editingEntry?.paymentReceivedDate);

  const hideContractorAndKsef = mustOmitContractorAndKsef(docType);
  const peselDetected = !hideContractorAndKsef && looksLikePesel(contractorTaxId);
  const polishNipWarning =
    !hideContractorAndKsef &&
    !peselDetected &&
    contractorCountryCode === 'PL' &&
    contractorTaxId.trim().length > 0 &&
    !isValidPolishNip(contractorTaxId);

  const parsedLp = isEditing ? Number(lpText) : null;
  const lpInvalid =
    isEditing &&
    (!/^\d+$/.test(lpText.trim()) ||
      parsedLp === null ||
      !Number.isSafeInteger(parsedLp) ||
      parsedLp <= 0 ||
      parsedLp > MAX_NATURAL_JPK);
  const lpDuplicateWarning =
    isEditing &&
    !lpInvalid &&
    parsedLp !== null &&
    existingEntries.some((e) => e.id !== editingEntry?.id && e.lp === parsedLp);

  const duplicateDetected =
    documentNumber.trim().length > 0 &&
    existingEntries.some(
      (e) =>
        e.id !== editingEntry?.id &&
        e.status === 'ACTIVE' &&
        e.documentNumber.trim().toLowerCase() === documentNumber.trim().toLowerCase(),
    );
  const ksefInvalid =
    !hideContractorAndKsef &&
    ksefNumber.trim().length > 0 &&
    !isValidKsefNumber(ksefNumber);
  const advanceInvoiceDetected = /zalicz|fzl/i.test(`${documentNumber} ${notes}`);
  const receiptInvoiceReminder =
    settings.modules.fiscalCashRegister &&
    (docType === 'INVOICE_KSEF' || docType === 'INVOICE_NON_KSEF');

  const previousBusinessDay = isValidDateString(revenueDate)
    ? getPreviousPolishBusinessDay(revenueDate)
    : null;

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

  // Podgląd różnic na żywo w trybie edycji (przed → po)
  const pendingChanges = useMemo(() => {
    if (!editingEntry) return [];

    let candidateCurrency: RevenueEntry['currency'] | undefined = editingEntry.currency;
    if (showCurrencySection) {
      if (foreignAmount.trim() && nbpRateText.trim()) {
        const foreignCents = parsePlnToGrosze(foreignAmount);
        const parsedRate = parseNbpRateScaled(nbpRateText);
        if (foreignCents !== null && parsedRate) {
          candidateCurrency = {
            code: currencyCode,
            foreignAmountCents: foreignCents,
            nbpRate: parsedRate.normalizedNumber,
            nbpTableNumber: nbpTableNumber.trim() || 'Ręcznie (offline)',
            nbpRateDate: nbpRateDate || previousBusinessDay || revenueDate,
          };
        }
      } else if (!foreignAmount.trim() && !nbpRateText.trim()) {
        candidateCurrency = undefined;
      }
    }

    const candidateLines = lines.map((line, idx) => {
      const g = parsePlnToGrosze(line.amountText);
      const fallback = editingEntry.lines[idx]?.amountGrosze ?? 0;
      return {
        rate: line.rate,
        amountGrosze: g !== null ? g : fallback,
        description: line.description.trim() || undefined,
      };
    });

    const candidateEntry: RevenueEntry = {
      ...editingEntry,
      lp:
        !lpInvalid && parsedLp !== null ? parsedLp : editingEntry.lp,
      status: entryStatus,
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
      currency: candidateCurrency,
      lines: candidateLines,
      notes: notes.trim() || undefined,
      paymentReceivedDate:
        showPaymentDateSection && paymentReceivedDate
          ? paymentReceivedDate
          : undefined,
    };

    return describeRevenueEntryChanges(editingEntry, candidateEntry);
  }, [
    editingEntry,
    showCurrencySection,
    showPaymentDateSection,
    foreignAmount,
    nbpRateText,
    currencyCode,
    nbpTableNumber,
    nbpRateDate,
    previousBusinessDay,
    revenueDate,
    lines,
    lpInvalid,
    parsedLp,
    entryStatus,
    entryDate,
    documentNumber,
    docType,
    hideContractorAndKsef,
    ksefNumber,
    contractorTaxId,
    contractorCountryCode,
    contractorName,
    notes,
    paymentReceivedDate,
  ]);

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

  const applyForeignConversion = (rateStr: string, tableInfo?: string) => {
    const foreignCents = parsePlnToGrosze(foreignAmount);
    if (foreignCents === null) {
      setNbpStatus({
        kind: 'error',
        message: 'Wpisz poprawną kwotę w walucie obcej (np. 1000,00), aby przeliczyć na PLN.',
      });
      return;
    }
    const convertedGrosze = convertForeignToPlnGrosze(foreignCents, rateStr);
    if (convertedGrosze === null) {
      setNbpStatus({
        kind: 'error',
        message: 'Sprawdź format kursu NBP (np. 4,2855).',
      });
      return;
    }
    const plnText = formatGroszeXml(convertedGrosze).replace('.', ',');
    setLines((prev) =>
      prev.map((item, idx) => (idx === 0 ? { ...item, amountText: plnText } : item)),
    );
    setNbpStatus({
      kind: 'ok',
      message: `Przeliczono ${formatGroszePln(foreignCents, false)} ${currencyCode} × ${rateStr} = ${formatGroszePln(convertedGrosze)}${tableInfo ? ` (${tableInfo})` : ''}.`,
    });
  };

  const handleFetchNbpRate = async () => {
    setNbpLoading(true);
    setNbpStatus(null);
    try {
      const res = await fetchNbpMidRateBeforeDate(currencyCode, revenueDate);
      if (!res.ok) {
        setNbpStatus({ kind: 'error', message: res.error });
        return;
      }
      setNbpRateText(res.rateText);
      setNbpTableNumber(res.tableNumber);
      setNbpRateDate(res.effectiveDate);

      if (foreignAmount.trim()) {
        applyForeignConversion(
          res.rateText,
          `tabela ${res.tableNumber} z ${res.effectiveDate}`,
        );
      } else {
        setNbpStatus({
          kind: 'ok',
          message: `Pobrano kurs ${res.code}: ${res.rateText} zł (tabela ${res.tableNumber} z dnia ${res.effectiveDate}). Wpisz kwotę w ${res.code} i kliknij „Przelicz na PLN”.`,
        });
      }
    } finally {
      setNbpLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (lpInvalid) {
      setFormError(`Numer porządkowy Lp. (K_1) musi być liczbą naturalną od 1 do ${MAX_NATURAL_JPK}.`);
      return;
    }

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
        setFormError(
          'Kwota pozycji nie może wynosić 0,00 zł (JPK_EWP zabrania wierszy zerowych).',
        );
        return;
      }
      builtLines.push({
        rate: line.rate,
        amountGrosze: line.grosze,
        description: line.description.trim() || undefined,
      });
    }

    let currencyMeta: RevenueEntry['currency'] | undefined;
    if (showCurrencySection && foreignAmount.trim() && nbpRateText.trim()) {
      const foreignCents = parsePlnToGrosze(foreignAmount);
      const parsedRate = parseNbpRateScaled(nbpRateText);
      if (foreignCents === null || !parsedRate) {
        setFormError(
          'Sprawdź kwotę w walucie obcej oraz kurs NBP (np. 1000,00 oraz 4,2855).',
        );
        return;
      }
      currencyMeta = {
        code: currencyCode,
        foreignAmountCents: foreignCents,
        nbpRate: parsedRate.normalizedNumber,
        nbpTableNumber: nbpTableNumber.trim() || 'Ręcznie (offline)',
        nbpRateDate: nbpRateDate || previousBusinessDay || revenueDate,
      };
    }

    const payload: Omit<RevenueEntry, 'id' | 'lp' | 'createdAt' | 'updatedAt'> = {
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
      currency: currencyMeta,
      lines: builtLines,
      notes: notes.trim() || undefined,
      paymentReceivedDate:
        showPaymentDateSection && paymentReceivedDate
          ? paymentReceivedDate
          : undefined,
      status: isEditing ? entryStatus : 'ACTIVE',
    };

    setSaving(true);
    try {
      if (editingEntry && onUpdateEntry) {
        await onUpdateEntry({
          ...editingEntry,
          ...payload,
          lp: parsedLp ?? editingEntry.lp,
        });
      } else {
        await onAddEntry(payload);
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Nagłówek trybu edycji lub dodawania */}
      <div
        className={`rounded-2xl border px-5 py-4 shadow-xs ${
          editingEntry
            ? 'border-teal-300 bg-teal-50/70'
            : 'border-slate-200/80 bg-white'
        }`}
      >
        {editingEntry ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onCancel ?? onSaved}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-xs font-semibold text-teal-900 hover:bg-teal-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Wróć do Ewidencji
              </button>
              <button
                type="button"
                disabled={pendingChanges.length === 0}
                onClick={() => resetFormToEntry(editingEntry)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Cofnij zmiany
              </button>
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">
                Edycja konkretnego wpisu w ewidencji
              </h2>
              <p className="mt-0.5 text-xs text-slate-700 tabular-nums">
                Lp. <strong>{editingEntry.lp}</strong> •{' '}
                <strong>{editingEntry.documentNumber}</strong> •{' '}
                {editingEntry.revenueDate} •{' '}
                <strong>{formatGroszePln(getEntryTotalGrosze(editingEntry))}</strong>
              </p>
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Nowy wpis w Ewidencji Przychodów
            </h2>
            <p className="text-xs text-slate-500">
              Aktywne strażniki podatkowe sprawdzają dane na bieżąco przed zapisem w lokalnej bazie IndexedDB.
            </p>
          </div>
        )}
      </div>

      {/* Strefa importu faktury XML z KSeF (FA(2)/FA(3)) — w trybie nowego wpisu */}
      {!editingEntry && (
        <div className="space-y-2">
          <div
            role="button"
            tabIndex={0}
            onClick={() => ksefFileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                ksefFileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setKsefDragOver(true);
            }}
            onDragLeave={() => setKsefDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setKsefDragOver(false);
              void handleImportKsefFile(e.dataTransfer.files[0]);
            }}
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-4 transition ${
              ksefDragOver
                ? 'border-teal-600 bg-teal-50/80'
                : 'border-slate-300 bg-white/90 hover:border-teal-500 hover:bg-teal-50/30'
            }`}
          >
            <input
              ref={ksefFileInputRef}
              type="file"
              accept=".xml,text/xml,application/xml"
              className="hidden"
              onChange={(e) => {
                void handleImportKsefFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Importuj fakturę XML z KSeF (FA(3) / FA(2))
                  </div>
                  <div className="text-xs text-slate-500">
                    Przeciągnij i upuść plik .xml lub kliknij — program sam wypełni numer, datę, NIP, KSeF i kwotę.
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">
                Wybierz plik XML
              </span>
            </div>
          </div>

          {ksefImportNotice && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                ksefImportNotice.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <div className="flex items-start gap-2 font-semibold">
                {ksefImportNotice.kind === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{ksefImportNotice.message}</span>
              </div>
              {ksefImportNotice.warnings && ksefImportNotice.warnings.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-6 text-[11px] text-amber-900">
                  {ksefImportNotice.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6"
      >
        {/* Pola identyfikacyjne dostępne w trybie edycji (Lp. i Status) */}
        {editingEntry && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Liczba porządkowa — Lp. (K_1) *
              </label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={lpText}
                onChange={(e) => setLpText(e.target.value)}
                className={`w-full rounded-xl border bg-white px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:ring-2 ${
                  lpInvalid
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : lpDuplicateWarning
                      ? 'border-amber-400 focus:ring-amber-500/20'
                      : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                }`}
              />
              {lpInvalid && (
                <p className="mt-1 text-xs text-rose-600">
                  Lp. musi być liczbą całkowitą większą od 0.
                </p>
              )}
              {lpDuplicateWarning && (
                <p className="mt-1 text-xs text-amber-800">
                  Uwaga: inny wpis ma już numer Lp. {parsedLp}.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Status wpisu
              </label>
              <div className="inline-flex w-full rounded-xl bg-white p-1 ring-1 ring-slate-200">
                <button
                  type="button"
                  onClick={() => setEntryStatus('ACTIVE')}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    entryStatus === 'ACTIVE'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Aktywny
                </button>
                <button
                  type="button"
                  onClick={() => setEntryStatus('CANCELLED')}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    entryStatus === 'CANCELLED'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Anulowany
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {entryStatus === 'CANCELLED'
                  ? 'Wpis anulowany jest pomijany w plikach XML oraz sumach PDF.'
                  : 'Wpis jest uwzględniany w ewidencji, podatku i eksporcie XML/PDF.'}
              </p>
            </div>
          </div>
        )}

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

        {/* Przypomnienie o fakturze do paragonu */}
        {receiptInvoiceReminder && (
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
            <span>
              <strong>Masz włączoną kasę fiskalną:</strong> jeśli ta faktura została wystawiona do paragonu ujętego już w raporcie z kasy, nie wpisuj jej drugi raz (zakaz podwójnego ujęcia przychodu).
            </span>
          </div>
        )}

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

        {/* Strażnik: faktura zaliczkowa */}
        {advanceInvoiceDetected && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Przypomnienie o zaliczkach:</strong> faktura zaliczkowa nie tworzy przychodu na ryczałcie. Przychód wykazujesz dopiero na podstawie faktury końcowej (w pełnej kwocie zamówienia).
            </span>
          </div>
        )}

        {/* Opcjonalna data zapłaty (gdy włączony Kasowy PIT lub wpis już ma datę zapłaty) */}
        {showPaymentDateSection && (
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
                      : polishNipWarning
                        ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-500/20'
                        : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                  }`}
                />
                {peselDetected && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    To wygląda na PESEL (11 cyfr). W JPK_EWP podajemy tylko NIP firmy!
                  </p>
                )}
                {polishNipWarning && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    Polski NIP nie przechodzi sprawdzania sumy kontrolnej (możesz sprawdzić cyfry).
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

        {/* Opcjonalna sekcja walut obcych z automatycznym pobieraniem kursu NBP */}
        {showCurrencySection && (
          <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-sky-900">
                Waluta obca i kurs średni NBP (Tabela A)
              </div>
              {previousBusinessDay && (
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-sky-900 ring-1 ring-sky-200 tabular-nums">
                  Ostatni dzień roboczy przed K_3: <strong>{previousBusinessDay}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={currencyCode}
                onChange={(e) => {
                  setCurrencyCode(e.target.value);
                  setNbpTableNumber('');
                  setNbpRateDate('');
                  setNbpStatus(null);
                }}
                className="rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-600"
              >
                <option value="EUR">EUR — Euro</option>
                <option value="USD">USD — Dolar USA</option>
                <option value="GBP">GBP — Funt brytyjski</option>
                <option value="CHF">CHF — Frank szwajcarski</option>
                <option value="CZK">CZK — Korona czeska</option>
              </select>
              <input
                type="text"
                inputMode="decimal"
                value={foreignAmount}
                onChange={(e) => setForeignAmount(e.target.value)}
                placeholder="Kwota w walucie (np. 1000,00)"
                className="rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm tabular-nums outline-none focus:border-sky-600"
              />
              <input
                type="text"
                inputMode="decimal"
                value={nbpRateText}
                onChange={(e) => {
                  setNbpRateText(e.target.value);
                  setNbpTableNumber('');
                  setNbpRateDate('');
                }}
                placeholder="Kurs NBP (np. 4,2855)"
                className="rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm tabular-nums outline-none focus:border-sky-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={nbpLoading || !isValidDateString(revenueDate)}
                onClick={() => void handleFetchNbpRate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-800 disabled:opacity-60"
              >
                {nbpLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {nbpLoading ? 'Pobieram z NBP…' : 'Pobierz kurs NBP'}
              </button>
              <button
                type="button"
                disabled={!foreignAmount.trim() || !nbpRateText.trim()}
                onClick={() =>
                  applyForeignConversion(
                    nbpRateText,
                    nbpTableNumber ? `tabela ${nbpTableNumber} z ${nbpRateDate}` : 'kurs ręczny',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-white px-3.5 py-2 text-xs font-semibold text-sky-900 hover:bg-sky-50 disabled:opacity-50"
              >
                <Calculator className="h-3.5 w-3.5" />
                Przelicz na PLN
              </button>
              {nbpTableNumber && (
                <span className="text-[11px] text-sky-800 tabular-nums">
                  Zapisano tabelę: <strong>{nbpTableNumber}</strong> ({nbpRateDate})
                </span>
              )}
            </div>

            {nbpStatus && (
              <div
                className={`flex items-start gap-2 rounded-lg p-2.5 text-xs ${
                  nbpStatus.kind === 'ok'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {nbpStatus.kind === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                )}
                <span>{nbpStatus.message}</span>
              </div>
            )}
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
            Uwagi (K_10){' '}
            <span className="font-normal text-slate-400">(opcjonalnie, max 256 znaków)</span>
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

        {/* Podgląd zmian na żywo (wyłącznie w trybie edycji) */}
        {editingEntry && (
          <div
            className={`rounded-xl border p-4 text-xs ${
              pendingChanges.length > 0
                ? 'border-teal-200 bg-teal-50/60 text-teal-950'
                : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            <div className="font-semibold">
              {pendingChanges.length > 0
                ? `Zmiany do zapisania (${pendingChanges.length}):`
                : 'Nie wprowadzono jeszcze żadnych zmian — zmień wybrane pola powyżej.'}
            </div>
            {pendingChanges.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-4 tabular-nums">
                {pendingChanges.map((change, idx) => (
                  <li key={idx}>{change}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {formError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {formError}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel ?? onSaved}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={
              saving ||
              peselDetected ||
              ksefInvalid ||
              lpInvalid ||
              (isEditing && pendingChanges.length === 0)
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F2942] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E] disabled:opacity-50"
          >
            <FilePlus2 className="h-4 w-4" />
            {saving
              ? 'Zapisywanie…'
              : isEditing
                ? 'Zapisz zmiany'
                : 'Zapisz w ewidencji'}
          </button>
        </div>
      </form>
    </div>
  );
}
