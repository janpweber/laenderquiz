import { describe, expect, it } from 'vitest';
import countries from './countries.generated.json';
import table from './capitals.generated.json';
import {
  MIN_DISTANCE,
  answerCapital,
  capitalFinished,
  createCapitalRound,
  createCapitalRoundFrom,
  endCapitalRound,
  fullyCorrect,
  maxPoints,
  type CapitalQuestion,
  type CapitalTable,
} from './capitals';
import { filterCountries, type Country } from './game';
import { CAPITAL_KEY, loadHistory, recordAnswer, type Store } from './practice';

const all = countries as Country[];
const data = table as CapitalTable;
const byCode = (code: string) => all.find((c) => c.code === code)!;

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

// Viele Fragen über alle Länder, damit Randfälle drankommen
function manyQuestions(): CapitalQuestion[] {
  return [1, 2, 3].flatMap((seed) => createCapitalRound(all, data, { length: 'endlos' }, seeded(seed)).questions);
}
const capitalIndex = (q: CapitalQuestion) => q.names.findIndex((n) => n.name === q.capital.name);
const pointIndex = (q: CapitalQuestion) => q.points.findIndex((p) => p.name === q.capital.name);

describe('Hauptstadt-Daten', () => {
  it('kennt für alle 193 Länder mindestens eine Hauptstadt mit Namen', () => {
    expect(Object.keys(data)).toHaveLength(193);
    for (const c of all) {
      expect(data[c.code]?.capitals.length, c.name).toBeGreaterThan(0);
      for (const cap of data[c.code].capitals) expect(cap.name, c.name).toBeTruthy();
    }
  });

  it('hat die bekannten Hauptstädte auf Deutsch', () => {
    const name = (code: string) => data[code].capitals.map((c) => c.name);
    expect(name('DEU')).toEqual(['Berlin']);
    expect(name('RUS')).toEqual(['Moskau']);
    expect(name('CHN')).toEqual(['Peking']);
    expect(name('KAZ')).toEqual(['Astana']);
    expect(name('BOL')).toEqual(['Sucre', 'La Paz']);
    expect(name('ZAF')).toEqual(['Pretoria', 'Kapstadt', 'Bloemfontein']);
    expect(data.POL.capitals[0].orig).toBe('Warszawa');
    expect(data.DEU.capitals[0].orig).toBeUndefined();
  });

  it('erklärt Länder mit mehreren Hauptstädten', () => {
    for (const [code, d] of Object.entries(data)) if (d.capitals.length > 1) expect(d.info, code).toBeTruthy();
  });

  it('legt die Hauptstädte großer Länder in den Umriss-Bereich', () => {
    for (const c of all.filter((c) => !c.tiny && !data[c.code].nameOnly)) {
      for (const cap of data[c.code].capitals) {
        expect(cap.x, c.name).toBeGreaterThanOrEqual(0);
        expect(cap.x, c.name).toBeLessThanOrEqual(1000);
        expect(cap.y, c.name).toBeGreaterThanOrEqual(0);
        expect(cap.y, c.name).toBeLessThanOrEqual(1000);
      }
    }
  });
});

describe('Hauptstadt-Fragen', () => {
  const questions = manyQuestions();

  it('bietet vier verschiedene Namen mit genau einer Hauptstadt des Landes', () => {
    for (const q of questions) {
      expect(q.names, q.country.name).toHaveLength(4);
      expect(new Set(q.names.map((n) => n.name)).size, q.country.name).toBe(4);
      const capitals = q.names.filter((n) => q.capitals.some((c) => c.name === n.name));
      expect(capitals.map((c) => c.name), q.country.name).toEqual([q.capital.name]);
    }
  });

  it('zeigt vier Punkte mit Abstand, einer davon die Hauptstadt, von Westen nach Osten', () => {
    for (const q of questions.filter((q) => q.points.length)) {
      expect(q.points, q.country.name).toHaveLength(4);
      expect(pointIndex(q), q.country.name).toBeGreaterThanOrEqual(0);
      expect(q.points.filter((p) => q.capitals.some((c) => c.name === p.name)), q.country.name).toHaveLength(1);
      const xs = q.points.map((p) => p.x);
      expect(xs, q.country.name).toEqual([...xs].sort((a, b) => a - b));
      for (const a of q.points)
        for (const b of q.points) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y), q.country.name).toBeGreaterThanOrEqual(MIN_DISTANCE);
    }
  });

  it('fragt bei winzigen Staaten nur nach dem Namen', () => {
    for (const q of questions.filter((q) => q.country.tiny)) expect(q.points, q.country.name).toEqual([]);
    expect(questions.filter((q) => !q.country.tiny && q.points.length === 0).length).toBeLessThan(questions.length / 20);
  });

  it('nimmt große Städte des Landes als Falle, höchstens zwei', () => {
    const turkey = createCapitalRoundFrom([byCode('TUR')], all, data, seeded(4)).questions[0];
    const cities = new Set(data.TUR.cities.map((c) => c.name));
    const own = turkey.names.filter((n) => cities.has(n.name)).length;
    expect(own).toBeGreaterThanOrEqual(1);
    expect(own).toBeLessThanOrEqual(2);
  });

  it('stellt bei mehreren Hauptstädten nur eine zur Wahl', () => {
    for (let seed = 1; seed < 20; seed++) {
      const q = createCapitalRoundFrom([byCode('BOL')], all, data, seeded(seed)).questions[0];
      const offered = q.names.map((n) => n.name).filter((n) => n === 'Sucre' || n === 'La Paz');
      expect(offered).toEqual([q.capital.name]);
      expect(q.points.filter((p) => p.name === 'Sucre' || p.name === 'La Paz')).toHaveLength(1);
      expect(q.info).toContain('zwei Hauptstädte');
    }
  });

  it('beachtet Kontinent und Schwierigkeit', () => {
    const europe = filterCountries(all, { continent: 'Europa', difficulty: 'normal' });
    const round = createCapitalRound(europe, data, { length: 'endlos' }, seeded(5));
    expect(round.questions).toHaveLength(europe.length);
    expect(round.questions.every((q) => q.country.continent === 'Europa' && !q.country.tiny)).toBe(true);
    expect(createCapitalRound(europe, data, { length: 10 }, seeded(5)).questions).toHaveLength(10);
  });
});

describe('Hauptstadt-Wertung', () => {
  const round = createCapitalRound([byCode('TUR'), byCode('MLT'), byCode('BOL')], data, { length: 3 }, seeded(7));

  it('gibt je einen Punkt für Lage und Name', () => {
    const q = round.questions.find((q) => q.points.length)!;
    const start = { ...round, index: round.questions.indexOf(q) };
    const wrongName = (capitalIndex(q) + 1) % 4;
    const wrongPoint = (pointIndex(q) + 1) % 4;
    const both = answerCapital(start, { point: pointIndex(q), name: capitalIndex(q) });
    expect([both.placeCorrect, both.nameCorrect, both.gained]).toEqual([true, true, 2]);
    expect(fullyCorrect(both)).toBe(true);
    const place = answerCapital(start, { point: pointIndex(q), name: wrongName });
    expect([place.placeCorrect, place.nameCorrect, place.gained]).toEqual([true, false, 1]);
    expect(fullyCorrect(place)).toBe(false);
    const name = answerCapital(start, { point: wrongPoint, name: capitalIndex(q) });
    expect([name.placeCorrect, name.nameCorrect, name.gained]).toEqual([false, true, 1]);
    expect(fullyCorrect(name)).toBe(false);
    expect(name.round.possible).toBe(2);
  });

  it('zählt bei winzigen Staaten höchstens einen Punkt', () => {
    const q = round.questions.find((q) => q.country.code === 'MLT')!;
    expect(maxPoints(q)).toBe(1);
    const result = answerCapital({ ...round, index: round.questions.indexOf(q) }, { point: null, name: capitalIndex(q) });
    expect([result.placeCorrect, result.nameCorrect, result.gained, result.round.possible]).toEqual([null, true, 1, 1]);
    expect(fullyCorrect(result)).toBe(true);
    expect(result.round.placeAsked).toBe(0);
  });

  it('wertet jede Hauptstadt als richtig, auch die zweite', () => {
    const q = createCapitalRoundFrom([byCode('BOL')], all, data, seeded(3)).questions[0];
    const other = q.capitals.find((c) => c.name !== q.capital.name)!;
    // Die andere Hauptstadt steht nicht zur Wahl, aber ein Punkt dort zählt (falls die Daten ihn liefern)
    const fake = { ...q, points: q.points.map((p, i) => (i === pointIndex(q) ? other : p)) };
    const r = answerCapital({ ...createCapitalRoundFrom([byCode('BOL')], all, data, seeded(3)), questions: [fake] }, { point: pointIndex(q), name: capitalIndex(q) });
    expect(r.placeCorrect).toBe(true);
  });

  it('endet nach der letzten Frage und lässt sich im Endlosmodus beenden', () => {
    let r = round;
    for (const q of round.questions) r = answerCapital(r, { point: q.points.length ? 0 : null, name: 0 }).round;
    expect(capitalFinished(r)).toBe(true);
    expect(r.answers).toHaveLength(3);
    const endless = createCapitalRound(all, data, { length: 'endlos' }, seeded(8));
    const one = answerCapital(endless, { point: null, name: 0 }).round;
    expect(endCapitalRound(one).questions).toHaveLength(1);
    expect(() => answerCapital(r, { point: null, name: 0 })).toThrow();
  });
});

describe('Hauptstadt-Verlauf', () => {
  it('ist getrennt vom Verlauf des Länderquiz', () => {
    const data = new Map<string, string>();
    const store: Store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
    recordAnswer(store, 'DEU', false, CAPITAL_KEY);
    recordAnswer(store, 'FRA', true);
    expect(loadHistory(store, CAPITAL_KEY)).toEqual([{ code: 'DEU', correct: false }]);
    expect(loadHistory(store)).toEqual([{ code: 'FRA', correct: true }]);
  });
});
