// Modus „Hauptstädte“: Rundenlogik ohne UI.
// Pro Frage sieht man ein Land und tippt auf der Karte einen von vier Punkten
// (Lage) und darunter einen von vier Namen. Je ein Punkt für Lage und Name.
import { clampLength, pickDistractors, shuffle, type Country, type Rng, type RoundLength } from './game';

// Stadt in den Koordinaten des Umriss-Bildes (0 bis 1000)
export interface City {
  name: string;
  // Name in der Landessprache, wenn er vom deutschen abweicht
  orig?: string;
  x: number;
  y: number;
}

export interface CapitalData {
  // Bei mehreren zählt jede als richtig (z. B. Bolivien: Sucre und La Paz)
  capitals: City[];
  // Größte Städte im gezeigten Umriss, größte zuerst
  cities: City[];
  // Freie Punkte im Umriss, falls die Städte nicht reichen
  spots: number[][];
  // Hauptstadt liegt außerhalb des gezeigten Umrisses: nur Namensfrage
  nameOnly?: boolean;
  // Erklärung für die Auflösung, z. B. bei mehreren Hauptstädten
  info?: string;
}

export type CapitalTable = Record<string, CapitalData>;

export interface CapitalQuestion {
  country: Country;
  // Die Hauptstadt, die in dieser Frage zur Wahl steht
  capital: City;
  // Alle Hauptstädte des Landes (für die Auflösung)
  capitals: City[];
  // Vier Punkte auf der Karte, von Westen nach Osten (1 bis 4). Leer: nur Namensfrage.
  points: City[];
  // Vier Namen (A bis D)
  names: City[];
  info?: string;
}

export interface CapitalAnswer {
  point: number | null;
  name: number;
}

export interface CapitalRound {
  questions: CapitalQuestion[];
  index: number;
  score: number;
  // Erreichbare Punkte der beantworteten Fragen
  possible: number;
  // Richtige Lagen und Namen, und wie viele Lage-Fragen es gab
  placeRight: number;
  placeAsked: number;
  nameRight: number;
  endless?: boolean;
  totalMs: number;
  answers: CapitalAnswer[];
}

export interface CapitalResult {
  round: CapitalRound;
  placeCorrect: boolean | null;
  nameCorrect: boolean;
  gained: number;
}

const OPTIONS = 4;
// Mindestabstand der Punkte im Umriss-Bild, damit sich die Kreise nicht berühren
export const MIN_DISTANCE = 170;
// Höchstens so viele große Städte des Landes unter den falschen Namen
const MAX_CITY_NAMES = 2;

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

// Länder, für die es Hauptstadt-Daten gibt
export function withCapitals(countries: Country[], table: CapitalTable): Country[] {
  return countries.filter((c) => table[c.code]?.capitals.length);
}

// Punkte: die Hauptstadt, dann die größten Städte mit Mindestabstand, sonst freie Punkte.
// Winzige Staaten und Länder ohne Platz für vier Punkte bekommen nur die Namensfrage.
function pickPoints(country: Country, data: CapitalData, capital: City, rng: Rng): City[] {
  if (country.tiny || data.nameOnly) return [];
  const otherCapitals = data.capitals.filter((c) => c !== capital);
  const points = [capital];
  const fits = (p: City) =>
    points.every((q) => distance(p, q) >= MIN_DISTANCE) && otherCapitals.every((q) => distance(p, q) >= MIN_DISTANCE);
  for (const city of data.cities) {
    if (points.length === OPTIONS) break;
    if (fits(city)) points.push(city);
  }
  for (const [x, y] of shuffle(data.spots, rng)) {
    if (points.length === OPTIONS) break;
    const spot = { name: '', x, y };
    if (fits(spot)) points.push(spot);
  }
  if (points.length < OPTIONS) return [];
  return points.sort((a, b) => a.x - b.x);
}

// Namen: bis zu zwei große Städte des Landes, dann Hauptstädte aus der Nachbarschaft
// (Teilregion, Kontinent, Welt). Andere Hauptstädte desselben Landes nie als Falle.
function pickNames(country: Country, data: CapitalData, capital: City, pool: Country[], table: CapitalTable, rng: Rng): City[] {
  const taken = new Set(data.capitals.map((c) => c.name));
  const names = [capital];
  const add = (city: City | undefined) => {
    if (!city || names.length >= OPTIONS || taken.has(city.name) || city.name === country.name) return;
    taken.add(city.name);
    names.push(city);
  };
  const big = shuffle(data.cities.slice(0, 4), rng);
  const cityCount = Math.min(MAX_CITY_NAMES, big.length, Math.floor(rng() * (MAX_CITY_NAMES + 1)) || 1);
  big.slice(0, cityCount).forEach(add);
  for (const neighbour of pickDistractors(country, pool, rng, pool.length)) add(table[neighbour.code]?.capitals[0]);
  big.slice(cityCount).forEach(add);
  return shuffle(names, rng);
}

function makeQuestion(country: Country, pool: Country[], table: CapitalTable, rng: Rng): CapitalQuestion {
  const data = table[country.code];
  const capital = data.capitals[Math.floor(rng() * data.capitals.length)];
  return {
    country,
    capital,
    capitals: data.capitals,
    points: pickPoints(country, data, capital, rng),
    names: pickNames(country, data, capital, pool, table, rng),
    ...(data.info ? { info: data.info } : {}),
  };
}

function emptyRound(questions: CapitalQuestion[], endless = false): CapitalRound {
  return { questions, index: 0, score: 0, possible: 0, placeRight: 0, placeAsked: 0, nameRight: 0, endless, totalMs: 0, answers: [] };
}

export function createCapitalRound(
  countries: Country[],
  table: CapitalTable,
  settings: { length: RoundLength },
  rng: Rng = Math.random,
): CapitalRound {
  const pool = withCapitals(countries, table);
  const endless = settings.length === 'endlos';
  const length = endless ? pool.length : clampLength(settings.length as number, pool.length);
  const picked = shuffle(pool, rng).slice(0, length);
  return emptyRound(picked.map((c) => makeQuestion(c, pool, table, rng)), endless);
}

// Übungsrunde mit vorgegebenen Ländern, falsche Namen aus dem größeren Pool
export function createCapitalRoundFrom(selected: Country[], pool: Country[], table: CapitalTable, rng: Rng = Math.random): CapitalRound {
  const all = withCapitals(pool, table);
  return emptyRound(shuffle(withCapitals(selected, table), rng).map((c) => makeQuestion(c, all, table, rng)));
}

// Höchstpunktzahl einer Frage: 2, bei reiner Namensfrage 1
export const maxPoints = (q: CapitalQuestion) => (q.points.length ? 2 : 1);

// Richtig ist jede Hauptstadt des Landes (bei mehreren)
const isCapital = (q: CapitalQuestion, city: City | undefined) => !!city && q.capitals.some((c) => c.name === city.name);

export function answerCapital(round: CapitalRound, answer: CapitalAnswer, elapsedMs = 0): CapitalResult {
  const q = round.questions[round.index];
  if (!q) throw new Error('Runde ist bereits beendet');
  const asked = q.points.length > 0;
  const placeCorrect = asked ? answer.point !== null && isCapital(q, q.points[answer.point]) : null;
  const nameCorrect = isCapital(q, q.names[answer.name]);
  const gained = (placeCorrect ? 1 : 0) + (nameCorrect ? 1 : 0);
  return {
    placeCorrect,
    nameCorrect,
    gained,
    round: {
      ...round,
      index: round.index + 1,
      score: round.score + gained,
      possible: round.possible + maxPoints(q),
      placeRight: round.placeRight + (placeCorrect ? 1 : 0),
      placeAsked: round.placeAsked + (asked ? 1 : 0),
      nameRight: round.nameRight + (nameCorrect ? 1 : 0),
      totalMs: round.totalMs + Math.max(0, elapsedMs),
      answers: [...round.answers, answer],
    },
  };
}

export const capitalFinished = (round: CapitalRound) => round.index >= round.questions.length;

// Endlos: nach der aktuellen Frage beenden
export function endCapitalRound(round: CapitalRound): CapitalRound {
  return { ...round, questions: round.questions.slice(0, round.index) };
}

// Für die Fehlerliste beim Üben: ganz richtig nur, wenn Lage (falls gefragt) und Name stimmen
export const fullyCorrect = (r: Pick<CapitalResult, 'placeCorrect' | 'nameCorrect'>) => r.nameCorrect && r.placeCorrect !== false;
