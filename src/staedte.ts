// Lernspiel „Große Städte“ in Deutschland: Rundenlogik und Lernpäckchen ohne UI.
// Zwei Frageformen im Wechsel: markierte Stadt benennen (name) und eine genannte
// Stadt unter vier Punkten finden (finden). Je Frage ein Punkt.
import { shuffle, type Country, type Rng } from './game';
import type { CapitalData, CapitalTable } from './capitals';
import type { Store } from './practice';

// Stadt in den Koordinaten der Deutschlandkarte
export interface Stadt {
  name: string;
  state: string;
  population: number;
  x: number;
  y: number;
  capital?: boolean;
}

export interface Land {
  code: string;
  name: string;
  area: string;
  path: string;
  // Einwohner der Landeshauptstadt
  population: number;
  data: CapitalData;
}

export interface StaedteDaten {
  width: number;
  height: number;
  states: string[];
  // Größte zuerst
  cities: Stadt[];
  // Die 13 Flächenländer (die Stadtstaaten sind ihre eigene Hauptstadt)
  laender: Land[];
}

export const STUFEN = ['20', '40', 'alle', 'land'] as const;
export type Stufe = (typeof STUFEN)[number];
export const STUFEN_NAME: Record<Stufe, string> = { '20': '20 größte', '40': '40 größte', alle: 'Alle', land: 'Landeshauptstädte' };

export type StadtLaenge = 10 | 20 | 'alle';
export interface StadtSettings {
  stufe: Stufe;
  length: StadtLaenge;
}

export type Frageart = 'name' | 'finden';
export interface StadtFrage {
  art: Frageart;
  stadt: Stadt;
  // Vier Städte: beim Benennen gemischt, beim Finden von Westen nach Osten (1 bis 4)
  options: Stadt[];
}

export interface StadtRunde {
  questions: StadtFrage[];
  index: number;
  score: number;
  totalMs: number;
}

const OPTIONS = 4;
// Mindestabstand der nummerierten Punkte, damit sich die Kreise nicht berühren
export const PUNKT_ABSTAND = 110;
// Beim Benennen: nähere Städte lassen sich auf der Karte nicht unterscheiden (rund 40 km)
export const NAMEN_ABSTAND = 45;

const distance = (a: Stadt, b: Stadt) => Math.hypot(a.x - b.x, a.y - b.y);

export function staedteDerStufe(cities: Stadt[], stufe: Stufe): Stadt[] {
  return stufe === '20' ? cities.slice(0, 20) : stufe === '40' ? cities.slice(0, 40) : cities;
}

// Falsche Antworten: erst Städte aus `prefer` (Lernpäckchen), dann zwei aus der Umgebung,
// dann beliebige. Reicht `pool` wegen der Abstände nicht, hilft `fallback` aus.
function pickWrong(stadt: Stadt, art: Frageart, prefer: Stadt[], pool: Stadt[], fallback: Stadt[], rng: Rng): Stadt[] {
  const picked: Stadt[] = [];
  const fits = (c: Stadt) =>
    c.name !== stadt.name &&
    picked.every((p) => p.name !== c.name) &&
    (art === 'finden'
      ? [stadt, ...picked].every((p) => distance(p, c) >= PUNKT_ABSTAND)
      : distance(stadt, c) >= NAMEN_ABSTAND);
  const take = (list: Stadt[], max: number) => {
    for (const c of list) {
      if (picked.length >= max) return;
      if (fits(c)) picked.push(c);
    }
  };
  const near = [...pool].sort((a, b) => distance(a, stadt) - distance(b, stadt)).filter(fits).slice(0, 8);
  take(shuffle(prefer, rng), OPTIONS - 1);
  take(shuffle(near, rng), Math.max(picked.length, 2));
  take(shuffle(pool, rng), OPTIONS - 1);
  take(shuffle(fallback, rng), OPTIONS - 1);
  return picked;
}

export function stadtFrage(stadt: Stadt, art: Frageart, pool: Stadt[], all: Stadt[], rng: Rng = Math.random, prefer: Stadt[] = []): StadtFrage {
  const options = [stadt, ...pickWrong(stadt, art, prefer, pool, all, rng)];
  return { art, stadt, options: art === 'finden' ? options.sort((a, b) => a.x - b.x) : shuffle(options, rng) };
}

// Beide Frageformen im Wechsel, die erste ist zufällig
export function fragenImWechsel(selected: Stadt[], pool: Stadt[], all: Stadt[], rng: Rng = Math.random, prefer: Stadt[] = []): StadtFrage[] {
  const start = rng() < 0.5 ? 0 : 1;
  return selected.map((s, i) => stadtFrage(s, (i + start) % 2 ? 'finden' : 'name', pool, all, rng, prefer));
}

export function neueStadtRunde(all: Stadt[], settings: StadtSettings, rng: Rng = Math.random): StadtRunde {
  const pool = staedteDerStufe(all, settings.stufe);
  const length = settings.length === 'alle' ? pool.length : Math.min(settings.length, pool.length);
  return { questions: fragenImWechsel(shuffle(pool, rng).slice(0, length), pool, all, rng), index: 0, score: 0, totalMs: 0 };
}

export function uebungsRunde(selected: Stadt[], all: Stadt[], rng: Rng = Math.random): StadtRunde {
  return { questions: fragenImWechsel(shuffle(selected, rng), all, all, rng), index: 0, score: 0, totalMs: 0 };
}

export function beantworte(round: StadtRunde, option: number, elapsedMs = 0): { round: StadtRunde; correct: boolean } {
  const q = round.questions[round.index];
  if (!q) throw new Error('Runde ist bereits beendet');
  const correct = q.options[option]?.name === q.stadt.name;
  return {
    correct,
    round: { ...round, index: round.index + 1, score: round.score + (correct ? 1 : 0), totalMs: round.totalMs + Math.max(0, elapsedMs) },
  };
}

// ---------------------------------------------------------------------------
// Anzeige
// ---------------------------------------------------------------------------

// Auf zwei Stellen gerundet: „rund 620.000 Einwohner“, „rund 3,7 Millionen Einwohner“
export function einwohnerText(n: number): string {
  const mio = Math.round(n / 100_000) / 10;
  if (mio >= 1) return `rund ${String(mio).replace('.', ',')} ${mio === 1 ? 'Million' : 'Millionen'} Einwohner`;
  const step = n >= 100_000 ? 10_000 : 1_000;
  return `rund ${String(Math.round(n / step) * step).replace(/\B(?=(\d{3})+$)/g, '.')} Einwohner`;
}

export function stadtInfo(s: Stadt): string {
  const where =
    s.name === 'Berlin'
      ? 'Bundeshauptstadt und eigenes Bundesland'
      : s.name === s.state
        ? 'eigenes Bundesland'
        : s.capital
          ? hauptstadtVon(s.state)
          : s.state;
  return `${where} · ${einwohnerText(s.population)}`;
}

export const hauptstadtVon = (land: string) => `Landeshauptstadt ${land === 'Saarland' ? 'des Saarlands' : `von ${land}`}`;

// ---------------------------------------------------------------------------
// Landeshauptstädte: dieselbe Rundenlogik wie im Modus „Hauptstädte“
// ---------------------------------------------------------------------------

export const alsLaender = (laender: Land[]): Country[] =>
  laender.map((l) => ({ code: l.code, name: l.name, path: l.path, continent: 'Deutschland', subregion: l.area }));

export const landTabelle = (laender: Land[]): CapitalTable =>
  Object.fromEntries(
    laender.map((l) => [l.code, { ...l.data, info: `${l.data.capitals[0].name} · ${hauptstadtVon(l.name)} · ${einwohnerText(l.population)}` }]),
  );

// ---------------------------------------------------------------------------
// Lernen in Fünferpäckchen
// ---------------------------------------------------------------------------

export const PAECKCHEN = 5;

export function paeckchen<T>(items: T[], size = PAECKCHEN): T[][] {
  const packs: T[][] = [];
  for (let i = 0; i < items.length; i += size) packs.push(items.slice(i, i + size));
  return packs;
}

// Abfrage eines Päckchens: Falsches kommt am Ende nochmal, bis alles saß.
// Als gewusst zählt nur der erste Versuch.
export interface Abfrage<T> {
  queue: T[];
  known: T[];
  missed: T[];
}

export const neueAbfrage = <T>(items: T[]): Abfrage<T> => ({ queue: [...items], known: [], missed: [] });

export function abgefragt<T>(a: Abfrage<T>, correct: boolean): Abfrage<T> {
  const [current, ...rest] = a.queue;
  if (current === undefined) return a;
  const first = !a.missed.includes(current);
  if (correct) return { ...a, queue: rest, known: first ? [...a.known, current] : a.known };
  return { ...a, queue: [...rest, current], missed: first ? [...a.missed, current] : a.missed };
}

const LERN_KEY = 'laenderquiz:lernen-staedte';

export function ladeGewusst(store: Store | undefined): Record<string, boolean> {
  try {
    const raw = JSON.parse(store?.getItem(LERN_KEY) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'))
      : {};
  } catch {
    return {};
  }
}

// Ergebnis eines Päckchens merken (true: beim ersten Versuch gewusst)
export function merkeGewusst(store: Store | undefined, result: Record<string, boolean>): void {
  try {
    store?.setItem(LERN_KEY, JSON.stringify({ ...ladeGewusst(store), ...result }));
  } catch {
    // ohne Speicher gibt es eben keinen Lernstand
  }
}

// ---------------------------------------------------------------------------
// Einstellungen
// ---------------------------------------------------------------------------

const SETTINGS_KEY = 'laenderquiz:einstellungen-staedte';

export function pruefeSettings(value: unknown): StadtSettings {
  const v = (value ?? {}) as Partial<StadtSettings>;
  return {
    stufe: STUFEN.includes(v.stufe as Stufe) ? (v.stufe as Stufe) : '20',
    length: v.length === 20 || v.length === 'alle' ? v.length : 10,
  };
}

export function ladeSettings(store: Store | undefined): StadtSettings {
  try {
    return pruefeSettings(JSON.parse(store?.getItem(SETTINGS_KEY) ?? 'null'));
  } catch {
    return pruefeSettings(null);
  }
}

export function speichereSettings(store: Store | undefined, s: StadtSettings): void {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ohne Speicher gelten die Einstellungen nur bis zum Neuladen
  }
}
