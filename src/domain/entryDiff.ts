import { DOCUMENT_TYPE_LABELS, RYCZALT_RATE_MAP } from './dictionaries';
import { formatGroszePln, getEntryTotalGrosze } from './money';
import type { RevenueEntry, RevenueLine } from './types';

function formatLinesSignature(lines: readonly RevenueLine[]): string {
  return lines
    .map(
      (line) =>
        `${RYCZALT_RATE_MAP[line.rate]?.label ?? line.rate}: ${formatGroszePln(line.amountGrosze)}`,
    )
    .join(' + ');
}

function linesEqual(a: readonly RevenueLine[], b: readonly RevenueLine[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const la = a[i];
    const lb = b[i];
    if (!la || !lb) return false;
    if (
      la.rate !== lb.rate ||
      la.amountGrosze !== lb.amountGrosze ||
      (la.description?.trim() ?? '') !== (lb.description?.trim() ?? '')
    ) {
      return false;
    }
  }
  return true;
}

function formatCurrencySummary(entry: RevenueEntry): string {
  if (!entry.currency) return '(brak)';
  return `${formatGroszePln(entry.currency.foreignAmountCents, false)} ${entry.currency.code} × ${String(entry.currency.nbpRate).replace('.', ',')} (${entry.currency.nbpTableNumber}, ${entry.currency.nbpRateDate})`;
}

/**
 * Porównuje dwie wersje wpisu RevenueEntry i zwraca czytelną listę zmian po polsku
 * („przed → po”) do podglądu na żywo w trybie edycji oraz zapisu w Audit Log.
 * Wszystkie porównania i formatowania kwot bazują wyłącznie na liczbach całkowitych w groszach.
 */
export function describeRevenueEntryChanges(
  before: RevenueEntry,
  after: RevenueEntry,
): string[] {
  const changes: string[] = [];

  if (before.lp !== after.lp) {
    changes.push(`Lp. (K_1): ${before.lp} → ${after.lp}`);
  }

  if (before.documentType !== after.documentType) {
    changes.push(
      `Rodzaj dokumentu: ${DOCUMENT_TYPE_LABELS[before.documentType].label} → ${DOCUMENT_TYPE_LABELS[after.documentType].label}`,
    );
  }

  const docBefore = before.documentNumber.trim();
  const docAfter = after.documentNumber.trim();
  if (docBefore !== docAfter) {
    changes.push(`Nr dowodu (K_4): „${docBefore}” → „${docAfter}”`);
  }

  if (before.revenueDate !== after.revenueDate) {
    changes.push(`Data przychodu (K_3): ${before.revenueDate} → ${after.revenueDate}`);
  }

  if (before.entryDate !== after.entryDate) {
    changes.push(`Data wpisu (K_2): ${before.entryDate} → ${after.entryDate}`);
  }

  const ksefBefore = before.ksefNumber?.trim() || '';
  const ksefAfter = after.ksefNumber?.trim() || '';
  if (ksefBefore !== ksefAfter) {
    changes.push(
      `Numer KSeF (K_5): ${ksefBefore || '(brak)'} → ${ksefAfter || '(brak)'}`,
    );
  }

  const countryBefore = before.contractorCountryCode?.trim().toUpperCase() || '';
  const countryAfter = after.contractorCountryCode?.trim().toUpperCase() || '';
  if (countryBefore !== countryAfter) {
    changes.push(
      `Kraj (K_6): ${countryBefore || '(brak)'} → ${countryAfter || '(brak)'}`,
    );
  }

  const nipBefore = before.contractorTaxId?.trim() || '';
  const nipAfter = after.contractorTaxId?.trim() || '';
  if (nipBefore !== nipAfter) {
    changes.push(
      `NIP kontrahenta (K_7): ${nipBefore || '(brak)'} → ${nipAfter || '(brak)'}`,
    );
  }

  const nameBefore = before.contractorName?.trim() || '';
  const nameAfter = after.contractorName?.trim() || '';
  if (nameBefore !== nameAfter) {
    changes.push(
      `Kontrahent: ${nameBefore || '(brak)'} → ${nameAfter || '(brak)'}`,
    );
  }

  const totalBefore = getEntryTotalGrosze(before);
  const totalAfter = getEntryTotalGrosze(after);
  if (totalBefore !== totalAfter) {
    changes.push(
      `Kwota łącznie: ${formatGroszePln(totalBefore)} → ${formatGroszePln(totalAfter)}`,
    );
  }

  if (!linesEqual(before.lines, after.lines)) {
    const rateOrAmountChanged =
      before.lines.length !== after.lines.length ||
      before.lines.some((line, idx) => {
        const other = after.lines[idx];
        return !other || line.rate !== other.rate || line.amountGrosze !== other.amountGrosze;
      });
    if (rateOrAmountChanged) {
      changes.push(
        `Pozycje / stawki: ${formatLinesSignature(before.lines)} → ${formatLinesSignature(after.lines)}`,
      );
    } else {
      changes.push('Zaktualizowano opis roboczy pozycji');
    }
  }

  const notesBefore = before.notes?.trim() || '';
  const notesAfter = after.notes?.trim() || '';
  if (notesBefore !== notesAfter) {
    changes.push(
      `Uwagi (K_10): ${notesBefore ? `„${notesBefore}”` : '(brak)'} → ${notesAfter ? `„${notesAfter}”` : '(brak)'}`,
    );
  }

  const currBefore = formatCurrencySummary(before);
  const currAfter = formatCurrencySummary(after);
  if (currBefore !== currAfter) {
    changes.push(`Waluta / kurs NBP: ${currBefore} → ${currAfter}`);
  }

  const payBefore = before.paymentReceivedDate?.trim() || '';
  const payAfter = after.paymentReceivedDate?.trim() || '';
  if (payBefore !== payAfter) {
    changes.push(
      `Data zapłaty (Kasowy PIT): ${payBefore || '(brak)'} → ${payAfter || '(brak)'}`,
    );
  }

  if (before.status !== after.status) {
    changes.push(
      `Status: ${before.status === 'ACTIVE' ? 'Aktywny' : 'Anulowany'} → ${after.status === 'ACTIVE' ? 'Aktywny' : 'Anulowany'}`,
    );
  }

  return changes;
}
