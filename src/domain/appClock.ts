import type { AppClockSettings } from './types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatLocalTimeHm(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatLocalDateTimeInput(date: Date): string {
  return `${formatLocalDateIso(date)}T${formatLocalTimeHm(date)}`;
}

export function formatPolishDateTime(date: Date): string {
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}, ${formatLocalTimeHm(date)}`;
}

/**
 * Parsuje lokalną datę i godzinę w formacie "YYYY-MM-DDTHH:mm"
 * z pełną walidacją kalendarzową (odrzuca np. 2027-02-31 lub 25:00).
 */
export function parseLocalDateTimeInput(raw: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (year < 1900 || year > 2050) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;

  const candidate = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day ||
    candidate.getHours() !== hour ||
    candidate.getMinutes() !== minute
  ) {
    return null;
  }

  return candidate;
}

/**
 * Zwraca bieżącą datę i godzinę aplikacji:
 * - w trybie 'MANUAL' (gdy ustawiono poprawną datę): wybraną datę i godzinę,
 * - w trybie 'AUTO' lub przy niepoprawnej wartości ręcznej: czas urządzenia.
 */
export function resolveAppNow(
  clock?: AppClockSettings,
  deviceNow: Date = new Date(),
): Date {
  if (clock?.mode === 'MANUAL' && clock.manualDateTime) {
    const parsed = parseLocalDateTimeInput(clock.manualDateTime);
    if (parsed) return parsed;
  }
  return deviceNow;
}
