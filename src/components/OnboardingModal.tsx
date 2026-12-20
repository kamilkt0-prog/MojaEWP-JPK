import { useEffect, useMemo, useState } from 'react';
import { Building2, Check, Search, Sparkles, User, X } from 'lucide-react';
import { getTaxOfficeName, RYCZALT_RATES, TAX_OFFICES } from '../domain/dictionaries';
import type { AppSettings, RyczaltRate } from '../domain/types';
import { isValidPolishNip } from '../domain/validators';

interface OnboardingModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => Promise<void>;
  onClose: () => void;
}

export function OnboardingModal({ settings, onSave, onClose }: OnboardingModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [officeQuery, setOfficeQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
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
        if (prev.favoriteRates.length === 1) return prev; // zostawiamy min. 1 stawkę
        return {
          ...prev,
          favoriteRates: prev.favoriteRates.filter((r) => r !== rate),
        };
      }
      return { ...prev, favoriteRates: [...prev.favoriteRates, rate] };
    });
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onSave({ ...draft, onboardingCompleted: true });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl safe-bottom">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Dopasuj aplikację do swojej firmy
              </h2>
              <p className="text-xs text-slate-500">
                Wszystko możesz zmienić później jednym kliknięciem w Ustawieniach.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij kreator"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* 1. Forma firmy */}
          <div>
            <div className="mb-2.5 text-sm font-semibold text-slate-800">
              1. Forma działalności
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                  <div className="text-sm font-semibold text-slate-900">JDG (osoba fizyczna)</div>
                  <div className="text-xs text-slate-500">XML: OsobaFizyczna (prefiksy etd:)</div>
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
                  <div className="text-sm font-semibold text-slate-900">Spółka cywilna / jawna</div>
                  <div className="text-xs text-slate-500">XML: OsobaNiefizyczna (przestrzeń tns)</div>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Profil firmy (węzeł Podmiot1 w XML) */}
          <div>
            <div className="mb-1 text-sm font-semibold text-slate-800">
              2. Profil firmy (węzeł Podmiot1 w XML)
            </div>
            <p className="mb-3 text-xs text-slate-500">
              Uzupełnij dane podatnika potrzebne do ewidencji i generowania plików JPK.
            </p>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className={draft.entityType === 'OSOBA_NIEFIZYCZNA' ? 'sm:col-span-2' : ''}>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  NIP podatnika (10 cyfr bez kresek)
                </label>
                <input
                  type="text"
                  value={draft.nip}
                  onChange={(e) =>
                    setDraft({ ...draft, nip: e.target.value.replace(/[\s-]/g, '') })
                  }
                  placeholder="np. 5261040828"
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
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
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
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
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
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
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
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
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
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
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
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15"
                />
              </div>
            </div>

            {/* Wyszukiwarka kodu urzędu skarbowego */}
            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800">
                  Urząd skarbowy właściwy dla PIT (KodUrzedu)
                </label>
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0F2942] ring-1 ring-slate-200 tabular-nums">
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
                {filteredOffices.length === 0 ? (
                  <option value={draft.taxOfficeCode}>
                    Brak dopasowań — obecny: {draft.taxOfficeCode} — {getTaxOfficeName(draft.taxOfficeCode)}
                  </option>
                ) : (
                  filteredOffices.map((office) => (
                    <option key={office.code} value={office.code}>
                      {office.code} — {office.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* 3. Częstotliwość */}
          <div>
            <div className="mb-2.5 text-sm font-semibold text-slate-800">
              3. Jak często płacisz ryczałt?
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'MONTHLY', label: 'Miesięcznie', desc: 'Do 20. dnia miesiąca' },
                  { id: 'QUARTERLY', label: 'Kwartalnie', desc: 'Do 20. dnia po kwartale' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft({ ...draft, settlementFrequency: opt.id })}
                  className={`rounded-xl border p-3 text-left transition ${
                    draft.settlementFrequency === opt.id
                      ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{opt.label}</div>
                  <div className="text-xs text-slate-500">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Ulubione stawki */}
          <div>
            <div className="mb-1 text-sm font-semibold text-slate-800">
              4. Twoje główne stawki ryczałtu
            </div>
            <p className="mb-2.5 text-xs text-slate-500">
              Wybrane stawki będą widoczne na wierzchu przy dodawaniu przychodu. Pozostałe ukryjemy pod ręką.
            </p>
            <div className="flex flex-wrap gap-2">
              {RYCZALT_RATES.map((rate) => {
                const active = draft.favoriteRates.includes(rate.value);
                return (
                  <button
                    key={rate.value}
                    type="button"
                    onClick={() => toggleRate(rate.value)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold tabular-nums transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                    {rate.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Moduły opcjonalne */}
          <div>
            <div className="mb-2.5 text-sm font-semibold text-slate-800">
              5. Dodatkowe funkcje (włącz tylko jeśli potrzebujesz)
            </div>
            <div className="space-y-2">
              {(
                [
                  {
                    key: 'fiscalCashRegister',
                    title: 'Kasa fiskalna',
                    desc: 'Pokazuje kafelek „Raport z kasy” i blokuje pola K_5–K_7.',
                  },
                  {
                    key: 'foreignCurrencies',
                    title: 'Waluty obce i kursy NBP',
                    desc: 'Dodaje pole waluty obcej i metadane kursu NBP przed datą K_3.',
                  },
                  {
                    key: 'kasowyPit',
                    title: 'Kasowy PIT',
                    desc: 'Dodaje znacznik <Kasowy_PIT>1</Kasowy_PIT> w XML i datę zapłaty.',
                  },
                ] as const
              ).map((mod) => (
                <label
                  key={mod.key}
                  className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">{mod.title}</div>
                    <div className="text-xs text-slate-500">{mod.desc}</div>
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
                    className="h-5 w-5 rounded border-slate-300 accent-teal-700"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/70"
          >
            Anuluj
          </button>
          <button
            type="button"
            onClick={() => void handleFinish()}
            disabled={saving}
            className="rounded-xl bg-[#0F2942] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#163B5E] disabled:opacity-60"
          >
            {saving ? 'Zapisywanie…' : 'Zapisz ustawienia'}
          </button>
        </div>
      </div>
    </div>
  );
}
