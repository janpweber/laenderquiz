// Zeitpunkt eines Eintrags in Ergebnislisten: heute und gestern mit Uhrzeit,
// ältere Einträge nur mit Tag und Monat, aus früheren Jahren mit zweistelligem Jahr.
// Gerechnet wird in der Zeitzone des Geräts.
const pad = (n: number) => String(n).padStart(2, '0');

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function formatEntryDate(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = dayStart(now);
  const day = dayStart(d);
  if (day >= today) return `heute ${time}`; // auch leicht vorgehende Server-Uhren
  const yesterday = dayStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  if (day === yesterday) return `gestern ${time}`;
  const date = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
  return d.getFullYear() === now.getFullYear() ? date : `${date}${pad(d.getFullYear() % 100)}`;
}
