import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Download,
  History,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  parseAndValidateBackupJson,
  serializeBackupJson,
} from '../domain/backup';
import { getTaxOfficeName, RYCZALT_RATES, TAX_OFFICES } from '../domain/dictionaries';
import {
  calculateHealthDeduction50Grosze,
  formatGroszePln,
  parsePlnToGrosze,
  sumGrosze,
} from '../domain/money';
import type {
  AppSettings,
  AuditAction,
  AuditLogEntry,
  BackupPayload,
  RyczaltRate,
} from '../domain/types';
import { isValidPolishNip } from '../domain/validators';

interface SettingsPageProps {
  settings: AppSettings;
  auditLogs: AuditLogEntry[];
  onSave: (next: AppSettings) => Promise<void>;
  onOpenOnboarding: () => void;
  onResetDemo: () => Promise<void>;
  onClearEntries: () => Promise<void>;
  onExportBackup: () => Promise<BackupPayload>;
  onImportBackup: (payload: BackupPayload) => Promise<void>;
}

const AUDIT_ACTION_META: Record<AuditAction, { label: string; className: string }> = {
  CREATE: { label: 'Dodano', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  UPDATE: { label: 'Edycja', className: 'bg-sky-50 text-sky-800 border-sky-200' },
  CANCEL: { label: 'Anulowano', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  RESTORE: { label: 'Przywrócono', className: 'bg-teal-50 text-teal-800 border-teal-200' },
  DELETE: { label: 'Usunięto', className: 'bg-rose-50 text-rose-800 border-rose-200' },
  BACKUP_EXPORT: { label: 'Eksport JSON', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  BACKUP_IMPORT: { label: 'Import JSON', className: 'bg-purple-50 text-purple-800 border-purple-200' },
  RESET_DEMO: { label: 'Dane demo', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  CLEAR: { label: 'Wyczyszczono', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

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

function downloadJsonFile(content: string, fileName: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SettingsPage({
  settings,
  auditLogs,
  onSave,
  onOpenOnboarding,
  onResetDemo,
  onClearEntries,
  onExportBackup,
  onImportBackup,
}: SettingsPageProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [socialText, setSocialText] = useState(() =>
    settings.zus.socialMonthlyGrosze > 0
      ? formatGroszePln(settings.zus.socialMonthlyGrosze, false)
      : '',
  );
  const [healthText, setHealthText] = useState(() =>
    settings.zus.healthMonthlyGrosze > 0
      ? formatGroszePln(settings.zus.healthMonthlyGrosze, false)
      : '',
  );
  const [zusError, setZusError] = useState<string | null>(null);
  const [officeQuery, setOfficeQuery] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Stan kopii zapasowej i Dziennika zmian
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [showAllAudit, setShowAllAudit] = useState(false);

  useEffect(() => {
    setDraft(settings);
    setSocialText(
      settings.zus.socialMonthlyGrosze > 0
        ? formatGroszePln(settings.zus.socialMonthlyGrosze, false)
        : '',
    );
    setHealthText(
      settings.zus.healthMonthlyGrosze > 0
        ? formatGroszePln(settings.zus.healthMonthlyGrosze, false)
        : '',
    );
  }, [settings]);

  const filteredOffices = useMemo(() => {
    const q = officeQuery.trim().toLowerCase();
    if (!q) return TAX_OFFICES;
    return TAX_OFFICES.filter(
      (o) => o.code.includes(q) || o.name.toLowerCase().includes(q),
    );
  }, [officeQuery]);

  const nipValid = isValidPolishNip(draft.nip);

  const toggleRate = (rate: RyczaltRate) => {
    setDraft((prev) => {
      const exists = prev.favoriteRates.includes(rate);
      if (exists) {
        if (prev.favoriteRates.length === 1) return prev;
        return {
          ...prev,
          favoriteRates: prev.favoriteRates.filter((r) => r !== rate),
        };
      }
      return { ...prev, favoriteRates: [...prev.favoriteRates, rate] };
    });
  };

  const parsedSocialGrosze = socialText.trim() === '' ? 0 : parsePlnToGrosze(socialText);
  const parsedHealthGrosze = healthText.trim() === '' ? 0 : parsePlnToGrosze(healthText);
  const socialValid = parsedSocialGrosze !== null && parsedSocialGrosze >= 0;
  const healthValid = parsedHealthGrosze !== null && parsedHealthGrosze >= 0;
  const previewSocialGrosze = socialValid ? parsedSocialGrosze : 0;
  const previewHealth50Grosze = healthValid
    ? calculateHealthDeduction50Grosze(parsedHealthGrosze)
    : 0;
  const previewMonthlyDeductionGrosze = sumGrosze([
    previewSocialGrosze,
    previewHealth50Grosze,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialValid || !healthValid) {
      setZusError(
        'Sprawdź kwoty składek ZUS (np. 1600,32 albo 461,66). Wartości nie mogą być ujemne.',
      );
      return;
    }
    setZusError(null);
    await onSave({
      ...draft,
      zus: {
        ...draft.zus,
        socialMonthlyGrosze: previewSocialGrosze,
        healthMonthlyGrosze: healthValid ? parsedHealthGrosze : 0,
      },
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleExportClick = async () => {
    setBackupNotice(null);
    try {
      const payload = await onExportBackup();
      const json = serializeBackupJson(payload);
      const datePart = payload.exportedAt.slice(0, 10);
      const fileName = `MojaEWP_JPK_kopia_${datePart}.json`;
      downloadJsonFile(json, fileName);
      setBackupNotice({
        kind: 'ok',
        message: `Pobrano kopię zapasową ${fileName} (${payload.entries.length} przychodów, ${payload.fixedAssets.length} składników ST/WNiP).`,
      });
    } catch {
      setBackupNotice({
        kind: 'error',
        message: 'Nie udało się wyeksportować kopii zapasowej.',
      });
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupNotice(null);
    setPendingImport(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = parseAndValidateBackupJson(rawText);
      if (!parsed.ok) {
        setBackupNotice({ kind: 'error', message: parsed.error });
        return;
      }
      setPendingImport(parsed.data);
    } catch {
      setBackupNotice({
        kind: 'error',
        message: 'Nie udało się odczytać wybranego pliku.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    try {
      await onImportBackup(pendingImport);
      setBackupNotice({
        kind: 'ok',
        message: `Odtworzono kopię zapasową: ${pendingImport.entries.length} przychodów i ${pendingImport.fixedAssets.length} składników ST/WNiP.`,
      });
      setPendingImport(null);
    } catch {
      setBackupNotice({
        kind: 'error',
        message: 'Wystąpił błąd podczas zapisywania odtworzonej kopii w lokalnej bazie.',
      });
    }
  };

  const visibleAuditLogs = showAllAudit ? auditLogs : auditLogs.slice(0, 15);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
        {/* Typ firmy i dane podatnika */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Profil firmy (węzeł Podmiot1 w XML)
              </h2>
              <p className="text-xs text-slate-500">
                Aplikacja jest uniwersalna — działa zarówno dla JDG, jak i spółek cywilnych/jawnych.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              Uruchom kreator
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, entityType: 'OSOBA_FIZYCZNA' })}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                draft.entityType === 'OSOBA_FIZYCZNA'
                  ? 'border-[#0F2942] bg-[#0F2942]/5 ring-1 ring-[#0F2942]'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <User className="h-5 w-5 text-[#0F2942]" />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  JDG (osoba fizyczna)
                </div>
                <div className="text-xs text-slate-500">Prefiksy etd: w XML</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, entityType: 'OSOBA_NIEFIZYCZNA' })}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                draft.entityType === 'OSOBA_NIEFIZYCZNA'
                  ? 'border-[#0F2942] bg-[#0F2942]/5 ring-1 ring-[#0F2942]'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <Building2 className="h-5 w-5 text-[#0F2942]" />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Spółka cywilna / jawna
                </div>
                <div className="text-xs text-slate-500">Elementy w przestrzeni tns</div>
              </div>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                NIP podatnika (10 cyfr bez kresek)
              </label>
              <input
                type="text"
                value={draft.nip}
                onChange={(e) =>
                  setDraft({ ...draft, nip: e.target.value.replace(/[\s-]/g, '') })
                }
                className={`w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums outline-none focus:ring-2 ${
                  draft.nip && !nipValid
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                }`}
              />
              {draft.nip && !nipValid && (
                <p className="mt-1 text-xs text-rose-600">
                  Niepoprawna suma kontrolna NIP.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Częstotliwość rozliczania ryczałtu
              </label>
              <select
                value={draft.settlementFrequency}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    settlementFrequency: e.target.value as AppSettings['settlementFrequency'],
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600"
              >
                <option value="MONTHLY">Miesięcznie (do 20. dnia miesiąca)</option>
                <option value="QUARTERLY">Kwartalnie (do 20. dnia po kwartale)</option>
              </select>
            </div>

            {draft.entityType === 'OSOBA_FIZYCZNA' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pierwsze imię
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={draft.firstName}
                    onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nazwisko
                  </label>
                  <input
                    type="text"
                    maxLength={81}
                    value={draft.lastName}
                    onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Data urodzenia
                  </label>
                  <input
                    type="date"
                    value={draft.birthDate}
                    onChange={(e) => setDraft({ ...draft, birthDate: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pełna nazwa podmiotu (spółki)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                E-mail (opcjonalnie)
              </label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Telefon (opcjonalnie, max 16 znaków)
              </label>
              <input
                type="tel"
                maxLength={16}
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {/* Wyszukiwarka kodu urzędu skarbowego */}
          <div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                Urząd skarbowy właściwy dla PIT (KodUrzedu)
              </label>
              <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-[#0F2942] ring-1 ring-slate-200 tabular-nums">
                Wybrano: {draft.taxOfficeCode} — {getTaxOfficeName(draft.taxOfficeCode)}
              </span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={officeQuery}
                onChange={(e) => setOfficeQuery(e.target.value)}
                placeholder="Szukaj po mieście lub kodzie (np. Kraków, 1435)…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <select
              value={draft.taxOfficeCode}
              onChange={(e) => setDraft({ ...draft, taxOfficeCode: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
            >
              {filteredOffices.map((office) => (
                <option key={office.code} value={office.code}>
                  {office.code} — {office.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Ulubione stawki */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Ulubione stawki ryczałtu
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Wybrane stawki będą domyślnie widoczne na wierzchu w ekranie „Szybki wpis”. Pozostałe pozostają dostępne pod przyciskiem „Inna stawka”.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {RYCZALT_RATES.map((rate) => {
              const active = draft.favoriteRates.includes(rate.value);
              return (
                <button
                  key={rate.value}
                  type="button"
                  onClick={() => toggleRate(rate.value)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <div>
                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                      {rate.label}
                    </div>
                    <div className="text-[11px] leading-snug text-slate-500">
                      {rate.shortDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Składki ZUS do kalkulatora ryczałtu */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Składki ZUS do kalkulatora ryczałtu
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Po włączeniu i wpisaniu kwot kafelek „Szacowany ryczałt” na Pulpicie automatycznie pokaże podatek po odliczeniu składek.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={draft.zus.enabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    zus: { ...draft.zus, enabled: e.target.checked },
                  })
                }
                className="h-4 w-4 rounded border-slate-300 accent-teal-700"
              />
              Uwzględniaj ZUS na Pulpicie
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Miesięczne składki ZUS społeczne (zł)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={socialText}
                onChange={(e) => {
                  setSocialText(e.target.value);
                  setZusError(null);
                }}
                placeholder="np. 1600,32"
                className={`w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums outline-none focus:ring-2 ${
                  !socialValid
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                }`}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Odliczamy <strong>100%</strong> od przychodu (emerytalna, rentowa, wypadkowa i ew. chorobowa — bez Funduszu Pracy).
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Miesięczna składka zdrowotna (zł)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={healthText}
                onChange={(e) => {
                  setHealthText(e.target.value);
                  setZusError(null);
                }}
                placeholder="np. 498,35"
                className={`w-full rounded-xl border px-3 py-2.5 text-sm tabular-nums outline-none focus:ring-2 ${
                  !healthValid
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-teal-600 focus:ring-teal-600/15'
                }`}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Wpisz pełną kwotę płaconą do ZUS — aplikacja sama odliczy ustawowe <strong>50%</strong>.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-teal-100 bg-teal-50/70 px-4 py-3 text-xs text-teal-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Miesięczne odliczenie od przychodu:{' '}
                <strong className="tabular-nums">
                  {formatGroszePln(previewMonthlyDeductionGrosze)}
                </strong>{' '}
                <span className="text-teal-800 tabular-nums">
                  (społeczne: {formatGroszePln(previewSocialGrosze)} + 50% zdrowotnej:{' '}
                  {formatGroszePln(previewHealth50Grosze)})
                </span>
              </span>
              {draft.settlementFrequency === 'QUARTERLY' && (
                <span className="font-semibold text-teal-900 tabular-nums">
                  Kwartalnie (×3): {formatGroszePln(previewMonthlyDeductionGrosze * 3)}
                </span>
              )}
            </div>
          </div>

          {zusError && (
            <p className="mt-2.5 text-xs font-semibold text-rose-600">{zusError}</p>
          )}
        </section>

        {/* Moduły opcjonalne */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Moduły opcjonalne (dla innych przedsiębiorców)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Domyślnie wyłączone, żeby Twój widok był prosty i przejrzysty. Włącz je w dowolnym momencie.
          </p>

          <div className="mt-4 space-y-2.5">
            {(
              [
                {
                  key: 'fiscalCashRegister',
                  title: 'Kasa fiskalna',
                  desc: 'Pokazuje kafelek „Raport z kasy” w Szybkim wpisie, blokuje pola K_5–K_7 i ostrzega przed fakturą do paragonu.',
                },
                {
                  key: 'foreignCurrencies',
                  title: 'Waluty obce i kursy NBP',
                  desc: 'Odblokowuje wybór waluty obcej oraz automatyczne pobieranie kursu średniego NBP z ostatniego dnia roboczego przed K_3.',
                },
                {
                  key: 'kasowyPit',
                  title: 'Kasowy PIT (metoda kasowa)',
                  desc: 'Dodaje znacznik <Kasowy_PIT>1</Kasowy_PIT> do pliku XML JPK_EWP(4) oraz pole daty otrzymania zapłaty.',
                },
              ] as const
            ).map((mod) => (
              <label
                key={mod.key}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 transition hover:bg-slate-50"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{mod.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{mod.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.modules[mod.key]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      modules: { ...draft.modules, [mod.key]: e.target.checked },
                    })
                  }
                  className="h-5 w-5 shrink-0 rounded border-slate-300 accent-teal-700"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Zapis ustawień */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Ustawienia zostały zapisane lokalnie!
              </span>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E]"
          >
            <Save className="h-4 w-4" />
            Zapisz ustawienia
          </button>
        </div>
      </form>

      {/* Kopia zapasowa JSON — poza formularzem ustawień */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Kopia zapasowa (plik JSON) i dane lokalne
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Jednym kliknięciem zapiszesz całą ewidencję przychodów, wykaz ST/WNiP, ustawienia i dziennik zmian do pliku na dysku. W kolejnym etapie dodamy szyfrowanie hasłem AES-256 i opcjonalne połączenie z Dyskiem Google.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void handleFileSelected(e)}
          className="hidden"
        />

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportClick()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#163B5E] sm:text-sm"
          >
            <Download className="h-4 w-4 text-teal-300" />
            Eksportuj kopię zapasową (JSON)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 sm:text-sm"
          >
            <Upload className="h-4 w-4 text-teal-700" />
            Importuj kopię zapasową (JSON)
          </button>
          <button
            type="button"
            onClick={() => void onResetDemo()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Przywróć przykładowe wpisy
          </button>
          <button
            type="button"
            onClick={() => void onClearEntries()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Wyczyść wszystkie wpisy
          </button>
        </div>

        {/* Podgląd przed odtworzeniem kopii */}
        {pendingImport && (
          <div className="mt-4 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold">
                  Potwierdź odtworzenie kopii zapasowej (sprawdzono poprawność Zod)
                </div>
                <p className="mt-1">
                  Kopia z dnia <strong>{formatPolishTimestamp(pendingImport.exportedAt)}</strong> zawiera:{' '}
                  <strong>{pendingImport.entries.length}</strong> wpisów przychodów,{' '}
                  <strong>{pendingImport.fixedAssets.length}</strong> składników ST/WNiP oraz{' '}
                  <strong>{pendingImport.auditLogs.length}</strong> zdarzeń w dzienniku zmian. Odtworzenie zastąpi obecny stan bazy.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmImport()}
                className="rounded-xl bg-[#0F2942] px-4 py-2 font-semibold text-white hover:bg-[#163B5E]"
              >
                Zatwierdź i przywróć
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="rounded-xl border border-amber-300 bg-white px-4 py-2 font-semibold text-amber-900 hover:bg-amber-100/60"
              >
                Anuluj
              </button>
            </div>
          </div>
        )}

        {backupNotice && (
          <div
            className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${
              backupNotice.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {backupNotice.kind === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{backupNotice.message}</span>
          </div>
        )}
      </section>

      {/* Niezmienny Dziennik Zmian (Audit Log) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#0F2942]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Dziennik zmian (Audit Log)
              </h2>
              <p className="text-xs text-slate-500">
                Niezmienna historia wszystkich operacji w bazie (wymóg rzetelności ewidencji).
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
            Zdarzeń: {auditLogs.length}
          </span>
        </div>

        {visibleAuditLogs.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
            Brak zapisanych zdarzeń w dzienniku zmian.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80">
            {visibleAuditLogs.map((log) => {
              const meta = AUDIT_ACTION_META[log.action];
              return (
                <div
                  key={log.id}
                  className="flex flex-col gap-1.5 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-semibold text-slate-900">{log.summary}</span>
                    </div>
                    {log.details && (
                      <div className="text-[11px] text-slate-500">{log.details}</div>
                    )}
                  </div>
                  <div className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                    {formatPolishTimestamp(log.timestamp)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {auditLogs.length > 15 && (
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllAudit((v) => !v)}
              className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {showAllAudit
                ? 'Pokaż ostatnie 15 zdarzeń'
                : `Pokaż całą historię (${auditLogs.length})`}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
