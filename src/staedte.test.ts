import { describe, expect, it } from 'vitest';
import raw from './staedte.generated.json';
import { answerCapital, createCapitalRound, maxPoints } from './capitals';
import {
  NAMEN_ABSTAND,
  PUNKT_ABSTAND,
  abgefragt,
  alsLaender,
  beantworte,
  einwohnerText,
  ladeGewusst,
  landTabelle,
  merkeGewusst,
  neueAbfrage,
  neueStadtRunde,
  paeckchen,
  pruefeSettings,
  staedteDerStufe,
  stadtInfo,
  uebungsRunde,
  type StaedteDaten,
  type Stadt,
} from './staedte';

const daten = raw as unknown as StaedteDaten;
const city = (n: string) => daten.cities.find((c) => c.name === n)!;
const dist = (a: Stadt, b: Stadt) => Math.hypot(a.x - b.x, a.y - b.y);
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('Städtedaten', () => {
  it('79 Großstädte, größte zuerst, 16 Bundesländer, 13 Flächenländer', () => {
    expect(daten.cities).toHaveLength(79);
    expect(daten.cities.every((c, i, a) => c.population >= 100_000 && (!i || a[i - 1].population >= c.population))).toBe(true);
    expect(new Set(daten.cities.map((c) => c.name)).size).toBe(79);
    expect(daten.states).toHaveLength(16);
    expect(daten.laender).toHaveLength(13);
  });
  it('liegt plausibel: Kiel im Norden, München im Süden, Aachen im Westen, Dresden im Osten', () => {
    const ys = [...daten.cities].sort((a, b) => a.y - b.y);
    expect(ys[0].name).toBe('Kiel');
    expect(city('München').y).toBeGreaterThan(city('Nürnberg').y);
    expect([...daten.cities].sort((a, b) => a.x - b.x)[0].name).toBe('Aachen');
    expect([...daten.cities].sort((a, b) => b.x - a.x)[0].name).toBe('Dresden');
  });
});

describe('Runde', () => {
  it('Stufen', () => {
    expect(staedteDerStufe(daten.cities, '20')).toHaveLength(20);
    expect(staedteDerStufe(daten.cities, '40')).toHaveLength(40);
    expect(staedteDerStufe(daten.cities, 'alle')).toHaveLength(79);
  });
  it('immer vier verschiedene Antworten mit Abstand, Frageformen im Wechsel', () => {
    for (const stufe of ['20', '40', 'alle'] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        const { questions } = neueStadtRunde(daten.cities, { stufe, length: 'alle' }, seeded(seed));
        questions.forEach((q, i) => {
          expect(new Set(q.options.map((o) => o.name)).size, q.stadt.name).toBe(4);
          expect(q.options).toContain(q.stadt);
          if (i) expect(q.art).not.toBe(questions[i - 1].art);
          const others = q.options.filter((o) => o !== q.stadt);
          if (q.art === 'name') others.forEach((o) => expect(dist(o, q.stadt)).toBeGreaterThanOrEqual(NAMEN_ABSTAND));
          else
            q.options.forEach((a, j) => q.options.slice(j + 1).forEach((b) => expect(dist(a, b)).toBeGreaterThanOrEqual(PUNKT_ABSTAND)));
        });
      }
    }
  });
  it('zählt richtige Antworten', () => {
    let round = uebungsRunde([city('Leipzig'), city('Essen')], daten.cities, seeded(3));
    const right = round.questions[0].options.indexOf(round.questions[0].stadt);
    ({ round } = beantworte(round, right, 100));
    const wrong = round.questions[1].options.findIndex((o) => o !== round.questions[1].stadt);
    const second = beantworte(round, wrong, 50);
    expect(second.correct).toBe(false);
    expect(second.round).toMatchObject({ index: 2, score: 1, totalMs: 150 });
  });
});

describe('Texte', () => {
  it('Einwohner gerundet', () => {
    expect(einwohnerText(3700577)).toBe('rund 3,7 Millionen Einwohner');
    expect(einwohnerText(615932)).toBe('rund 620.000 Einwohner');
    expect(einwohnerText(98308)).toBe('rund 98.000 Einwohner');
    expect(einwohnerText(1025523)).toBe('rund 1 Million Einwohner');
  });
  it('Hinweis auf die Landeshauptstadt', () => {
    expect(stadtInfo(city('Dresden'))).toBe('Landeshauptstadt von Sachsen · rund 560.000 Einwohner');
    expect(stadtInfo(city('Saarbrücken'))).toContain('Landeshauptstadt des Saarlands');
    expect(stadtInfo(city('Leipzig'))).toBe('Sachsen · rund 620.000 Einwohner');
    expect(stadtInfo(city('Hamburg'))).toContain('eigenes Bundesland');
    expect(stadtInfo(city('Berlin'))).toContain('Bundeshauptstadt');
  });
});

describe('Landeshauptstädte', () => {
  it('jedes Land mit vier Punkten und vier Namen, zwei Punkte möglich', () => {
    const laender = alsLaender(daten.laender);
    const table = landTabelle(daten.laender);
    for (let seed = 1; seed <= 40; seed++) {
      const round = createCapitalRound(laender, table, { length: 13 }, seeded(seed));
      expect(round.questions).toHaveLength(13);
      for (const q of round.questions) {
        expect(q.points, q.country.name).toHaveLength(4);
        expect(new Set(q.names.map((n) => n.name)).size).toBe(4);
        expect(maxPoints(q)).toBe(2);
      }
      const q = round.questions[0];
      expect(answerCapital(round, { point: q.points.indexOf(q.capital), name: q.names.indexOf(q.capital) }).gained).toBe(2);
    }
  });
});

describe('Lernen', () => {
  it('Fünferpäckchen, das letzte darf kleiner sein', () => {
    expect(paeckchen(daten.cities).map((p) => p.length)).toEqual([...Array(15).fill(5), 4]);
  });
  it('Falsches kommt am Ende nochmal, gewusst zählt nur beim ersten Versuch', () => {
    let a = neueAbfrage(['a', 'b']);
    a = abgefragt(a, false);
    expect(a.queue).toEqual(['b', 'a']);
    a = abgefragt(a, true);
    a = abgefragt(a, false);
    expect(a.queue).toEqual(['a']);
    a = abgefragt(a, true);
    expect(a).toEqual({ queue: [], known: ['b'], missed: ['a'] });
  });
  it('Lernstand speichern, kaputte Werte ignorieren', () => {
    const s = store();
    merkeGewusst(s, { Berlin: true });
    merkeGewusst(s, { Essen: false });
    expect(ladeGewusst(s)).toEqual({ Berlin: true, Essen: false });
    s.setItem('laenderquiz:lernen-staedte', '[1');
    expect(ladeGewusst(s)).toEqual({});
  });
  it('Einstellungen prüfen', () => {
    expect(pruefeSettings({ stufe: 'x', length: 7 })).toEqual({ stufe: '20', length: 10 });
    expect(pruefeSettings({ stufe: 'land', length: 'alle' })).toEqual({ stufe: 'land', length: 'alle' });
  });
});
