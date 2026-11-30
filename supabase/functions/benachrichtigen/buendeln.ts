// Reine Logik für den Push-Versand, ohne Abhängigkeiten (auch in den Vitest-Tests genutzt).

export interface Neuigkeit {
  id: number;
  created_at: string;
  spieler: string;
  art: string;
  challenge_id: string | null;
  modus: string | null;
  titel: string;
  text: string;
}

export interface Nachricht {
  title: string;
  body: string;
  /** Relativ zur App, z. B. „./?c=abcd1234&rangliste“ */
  url: string;
}

/** Höchstens eine Push-Nachricht pro Stunde und Gerät; was dazwischen passiert, kommt gesammelt. */
export const PAUSE_MS = 60 * 60 * 1000;

export function darfSenden(zuletztGesendet: string | null, jetzt: number): boolean {
  return !zuletztGesendet || jetzt - new Date(zuletztGesendet).getTime() >= PAUSE_MS;
}

export function ziel(n: Pick<Neuigkeit, 'challenge_id' | 'modus'>): string {
  if (n.challenge_id) return `./?c=${n.challenge_id}&rangliste`;
  if (n.modus) return `./?bestenliste=${encodeURIComponent(n.modus)}`;
  return './?neuigkeiten';
}

const MAX_ZEILEN = 3;

/** Fasst die offenen Neuigkeiten eines Geräts zu einer Nachricht zusammen (älteste zuerst übergeben). */
export function buendeln(liste: Neuigkeit[]): Nachricht {
  if (liste.length === 0) throw new Error('keine Neuigkeiten');
  const neueste = [...liste].reverse();
  if (liste.length === 1) return { title: liste[0].titel, body: liste[0].text, url: ziel(liste[0]) };
  const titel = new Set(liste.map((n) => n.titel));
  const rest = liste.length - MAX_ZEILEN;
  const mehr = rest > 0 ? [rest === 1 ? 'und 1 weitere Neuigkeit' : `und ${rest} weitere Neuigkeiten`] : [];
  if (titel.size === 1) {
    return {
      title: `${liste[0].titel} · ${liste.length} Neuigkeiten`,
      body: [...neueste.slice(0, MAX_ZEILEN).map((n) => n.text), ...mehr].join('\n'),
      url: ziel(liste[0]),
    };
  }
  return {
    title: `Länderquiz · ${liste.length} Neuigkeiten`,
    body: [...neueste.slice(0, MAX_ZEILEN).map((n) => `${n.titel}: ${n.text}`), ...mehr].join('\n'),
    url: './?neuigkeiten',
  };
}
