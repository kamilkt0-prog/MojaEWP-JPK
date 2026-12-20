import { useState } from 'react';
import { Building2, Check, Sparkles, User, X } from 'lucide-react';
import { RYCZALT_RATES } from '../domain/dictionaries';
import type { AppSettings, RyczaltRate } from '../domain/types';

interface OnboardingModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => Promise<void>;
  onClose: () => void;
}

export function OnboardingModal({ settings, onSave, onClose }: OnboardingModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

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
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl safe-bottom">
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
                  <div className="text-xs text-slate-500">XML: OsobaFizyczna</div>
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
                  <div className="text-xs text-slate-500">XML: OsobaNiefizyczna</div>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Częstotliwość */}
          <div>
            <div className="mb-2.5 text-sm font-semibold text-slate-800">
              2. Jak często płacisz ryczałt?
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

          {/* 3. Ulubione stawki */}
          <div>
            <div className="mb-1 text-sm font-semibold text-slate-800">
              3. Twoje główne stawki ryczałtu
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

          {/* 4. Moduły opcjonalne */}
          <div>
            <div className="mb-2.5 text-sm font-semibold text-slate-800">
              4. Dodatkowe funkcje (włącz tylko jeśli potrzebujesz)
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
