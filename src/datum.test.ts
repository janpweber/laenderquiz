import { describe, expect, it } from 'vitest';
import { formatEntryDate } from './datum';

// Lokale Zeit, damit der Test in jeder Zeitzone gleich läuft
const now = new Date(2026, 10, 29, 18, 30);
const at = (...a: [number, number, number, number?, number?]) => new Date(...a).toISOString();

describe('Datum in Ergebnislisten', () => {
  it('heute und gestern mit Uhrzeit', () => {
    expect(formatEntryDate(at(2026, 10, 29, 18, 12), now)).toBe('heute 18:12');
    expect(formatEntryDate(at(2026, 10, 29, 0, 5), now)).toBe('heute 00:05');
    expect(formatEntryDate(at(2026, 10, 28, 21, 5), now)).toBe('gestern 21:05');
    expect(formatEntryDate(at(2026, 10, 28, 0, 0), now)).toBe('gestern 00:00');
  });

  it('ältere Einträge nur mit Tag und Monat', () => {
    expect(formatEntryDate(at(2026, 10, 27, 23, 59), now)).toBe('27.11.');
    expect(formatEntryDate(at(2026, 0, 3, 9, 0), now)).toBe('03.01.');
  });

  it('frühere Jahre mit zweistelligem Jahr', () => {
    expect(formatEntryDate(at(2025, 7, 3, 12, 0), now)).toBe('03.08.25');
  });

  it('gestern über den Jahreswechsel', () => {
    expect(formatEntryDate(at(2025, 11, 31, 22, 15), new Date(2026, 0, 1, 10, 0))).toBe('gestern 22:15');
  });

  it('kleine Uhrabweichung des Servers zählt als heute', () => {
    expect(formatEntryDate(at(2026, 10, 29, 18, 31), now)).toBe('heute 18:31');
  });

  it('ohne oder mit kaputtem Zeitstempel nichts', () => {
    expect(formatEntryDate(undefined, now)).toBe('');
    expect(formatEntryDate('quatsch', now)).toBe('');
  });
});
