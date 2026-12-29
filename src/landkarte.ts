// Lernspiele „Region“ und „Nachbarländer“: Rundenlogik ohne UI.
// Eine Runde geht durch alle Länder. Falsch beantwortete kommen am Ende nochmal,
// gewertet wird nur der erste Versuch.
import { pickDistractors, shuffle, type Country, type Difficulty, type Rng } from './game';

export type MapMode = 'name' | 'tippen';
export const MAP_CONTINENTS = ['Afrika', 'Asien', 'Europa', 'Nordamerika', 'Südamerika', 'Ozeanien'] as const;
export type MapContinent = (typeof MAP_CONTINENTS)[number];

// Deutsche Namen der Teilregionen (Schlüssel wie in countries.generated.json)
export const SUBREGION_NAMES: Record<string, string> = {
  'Northern Africa': 'Nordafrika',
  'Western Africa': 'Westafrika',
  'Middle Africa': 'Zentralafrika',
  'Eastern Africa': 'Ostafrika',
  'Southern Africa': 'Südliches Afrika',
  'Western Asia': 'Westasien',
  'Central Asia': 'Zentralasien',
  'Southern Asia': 'Südasien',
  'Eastern Asia': 'Ostasien',
  'South-Eastern Asia': 'Südostasien',
  'Northern Europe': 'Nordeuropa',
  'Western Europe': 'Westeuropa',
  'Central Europe': 'Mitteleuropa',
  'Eastern Europe': 'Osteuropa',
  'Southern Europe': 'Südeuropa',
  'Southeast Europe': 'Südosteuropa',
  'North America': 'Nördliches Amerika',
  'Central America': 'Mittelamerika',
  Caribbean: 'Karibik',
  'South America': 'Südamerika',
  'Australia and New Zealand': 'Australien und Neuseeland',
  Melanesia: 'Melanesien',
  Micronesia: 'Mikronesien',
  Polynesia: 'Polynesien',
};

export interface RegionSettings {
  mode: MapMode;
  continent: MapContinent;
  // Teilregion oder null für den ganzen Kontinent
  sub: string | null;
  difficulty: Difficulty;
}
export const REGION_SETTINGS_KEY = 'laenderquiz:einstellungen-region';

export interface NeighbourSettings {
  // Festes Land oder null für Zufall
  country: string | null;
  difficulty: Difficulty;
}
export const NEIGHBOUR_SETTINGS_KEY = 'laenderquiz:einstellungen-nachbarn';

export type NeighbourTable = Record<string, string[]>;

// Teilregionen mit weniger Ländern lohnen keine eigene Runde (sie stecken im ganzen Kontinent)
export const MIN_SUBREGION = 3;

const allowed = (difficulty: Difficulty) => (c: Country) => difficulty === 'schwer' || !c.tiny;

export function subregions(countries: Country[], continent: MapContinent, difficulty: Difficulty): string[] {
  const count = new Map<string, number>();
  for (const c of countries.filter(allowed(difficulty)))
    if (c.continent === continent && c.subregion) count.set(c.subregion, (count.get(c.subregion) ?? 0) + 1);
  // Bei nur einer Teilregion (Südamerika) wäre die Auswahl doppelt
  if (count.size < 2) return [];
  return Object.keys(SUBREGION_NAMES).filter((s) => (count.get(s) ?? 0) >= MIN_SUBREGION);
}

export function regionCountries(countries: Country[], s: Pick<RegionSettings, 'continent' | 'sub' | 'difficulty'>): Country[] {
  return countries.filter((c) => c.continent === s.continent && (!s.sub || c.subregion === s.sub) && allowed(s.difficulty)(c));
}

export const regionName = (s: Pick<RegionSettings, 'continent' | 'sub'>) => (s.sub ? SUBREGION_NAMES[s.sub] : s.continent);

// Gespeicherte Einstellungen prüfen, damit alte oder kaputte Werte nicht stören
export function normalizeRegion(value: unknown, countries: Country[]): RegionSettings {
  const v = (value ?? {}) as Partial<RegionSettings>;
  const continent = MAP_CONTINENTS.includes(v.continent as MapContinent) ? (v.continent as MapContinent) : 'Europa';
  const difficulty: Difficulty = v.difficulty === 'schwer' ? 'schwer' : 'normal';
  const sub = v.sub && subregions(countries, continent, difficulty).includes(v.sub) ? v.sub : null;
  return { mode: v.mode === 'tippen' ? 'tippen' : 'name', continent, sub, difficulty };
}

// Reihenfolge der Tabelle: im Uhrzeigersinn ab 12 Uhr
export function neighboursOf(code: string, countries: Country[], table: NeighbourTable, difficulty: Difficulty): Country[] {
  const byCode = new Map(countries.map((c) => [c.code, c]));
  return (table[code] ?? []).map((c) => byCode.get(c)).filter((c): c is Country => !!c && allowed(difficulty)(c));
}

// Länder, die man im Nachbarländer-Spiel wählen kann (mindestens ein Nachbar), nach Namen
export function centers(countries: Country[], table: NeighbourTable, difficulty: Difficulty): Country[] {
  return countries
    .filter((c) => allowed(difficulty)(c) && neighboursOf(c.code, countries, table, difficulty).length > 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export function normalizeNeighbours(value: unknown, countries: Country[], table: NeighbourTable): NeighbourSettings {
  const v = (value ?? {}) as Partial<NeighbourSettings>;
  const difficulty: Difficulty = v.difficulty === 'schwer' ? 'schwer' : 'normal';
  const country = centers(countries, table, difficulty).some((c) => c.code === v.country) ? v.country! : null;
  return { country, difficulty };
}

// Zufälliges Land mit mindestens zwei Nachbarn, möglichst eins, das in dieser Sitzung noch nicht dran war
export function randomCenter(countries: Country[], table: NeighbourTable, difficulty: Difficulty, seen: string[], rng: Rng = Math.random): Country {
  const all = centers(countries, table, difficulty).filter((c) => neighboursOf(c.code, countries, table, difficulty).length > 1);
  const fresh = all.filter((c) => !seen.includes(c.code));
  const from = fresh.length ? fresh : all;
  return from[Math.floor(rng() * from.length)];
}

export interface MapRound {
  // Alle Länder der Runde
  countries: Country[];
  // Noch offene Fragen, die erste ist die aktuelle
  queue: string[];
  // Länder, deren erster Versuch vorbei ist
  tried: string[];
  // Beim ersten Versuch falsch
  missed: string[];
  // Beim ersten Versuch richtig
  score: number;
  // Schon richtig benannt (auch erst im späteren Versuch)
  done: string[];
  totalMs: number;
}

// Mit rng gemischt (Region), ohne in der gegebenen Reihenfolge (Nachbarländer im Uhrzeigersinn)
export function createMapRound(countries: Country[], rng?: Rng): MapRound {
  const order = rng ? shuffle(countries, rng) : countries;
  return { countries, queue: order.map((c) => c.code), tried: [], missed: [], score: 0, done: [], totalMs: 0 };
}

export function currentCountry(round: MapRound): Country | undefined {
  return round.countries.find((c) => c.code === round.queue[0]);
}
export const mapFinished = (round: MapRound) => round.queue.length === 0;
// Aktuelle Frage ist eine Wiederholung nach einem Fehler
export const isRepeat = (round: MapRound) => round.tried.includes(round.queue[0]);

export interface MapResult {
  round: MapRound;
  correct: boolean;
  first: boolean;
}

export function answerMap(round: MapRound, code: string, elapsedMs = 0): MapResult {
  const target = round.queue[0];
  if (!target) throw new Error('Runde ist bereits beendet');
  const correct = code === target;
  const first = !isRepeat(round);
  const rest = round.queue.slice(1);
  return {
    correct,
    first,
    round: {
      ...round,
      queue: correct ? rest : [...rest, target],
      tried: first ? [...round.tried, target] : round.tried,
      missed: first && !correct ? [...round.missed, target] : round.missed,
      score: round.score + (correct && first ? 1 : 0),
      done: correct ? [...round.done, target] : round.done,
      totalMs: round.totalMs + Math.max(0, elapsedMs),
    },
  };
}

// Vier Namen. Schon benannte Länder stehen auf der Karte und wären als falsche Antwort geschenkt,
// darum kommen sie nicht vor; zuerst Länder aus der Umgebung, dann vom selben Kontinent.
export function mapOptions(target: Country, pool: Country[], exclude: string[], rng: Rng = Math.random): Country[] {
  const usable = pool.filter((c) => c.code === target.code || !exclude.includes(c.code));
  return shuffle([target, ...pickDistractors(target, usable, rng)], rng);
}
