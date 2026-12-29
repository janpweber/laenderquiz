import { describe, expect, it } from 'vitest';
import all from './countries.generated.json';
import neighbours from './neighbours.generated.json';
import type { Country } from './game';
import {
  MAP_CONTINENTS,
  SUBREGION_NAMES,
  answerMap,
  createMapRound,
  currentCountry,
  isRepeat,
  mapFinished,
  mapOptions,
  neighboursOf,
  normalizeNeighbours,
  normalizeRegion,
  randomCenter,
  regionCountries,
  subregions,
  type NeighbourTable,
} from './landkarte';

const countries = all as Country[];
const table = neighbours as NeighbourTable;
const get = (code: string) => countries.find((c) => c.code === code)!;

describe('Regionen', () => {
  it('kennt für jede Teilregion einen deutschen Namen', () => {
    for (const c of countries) expect(SUBREGION_NAMES[c.subregion!], c.name).toBeTruthy();
  });
  it('bietet nur Teilregionen mit mindestens drei Ländern an', () => {
    for (const k of MAP_CONTINENTS)
      for (const d of ['normal', 'schwer'] as const)
        for (const sub of subregions(countries, k, d))
          expect(regionCountries(countries, { continent: k, sub, difficulty: d }).length).toBeGreaterThanOrEqual(3);
    expect(subregions(countries, 'Südamerika', 'normal')).toEqual([]);
  });
  it('winzige Staaten nur in Schwer', () => {
    const list = (difficulty: 'normal' | 'schwer') => regionCountries(countries, { continent: 'Europa', sub: null, difficulty });
    expect(list('normal').some((c) => c.tiny)).toBe(false);
    expect(list('schwer').some((c) => c.code === 'MCO')).toBe(true);
  });
  it('fängt kaputte Einstellungen ab', () => {
    expect(normalizeRegion({ continent: 'Mond', sub: 'x', mode: 1 }, countries)).toEqual({
      mode: 'name', continent: 'Europa', sub: null, difficulty: 'normal',
    });
    // Mikronesien gibt es nur in Schwer
    expect(normalizeRegion({ continent: 'Ozeanien', sub: 'Micronesia' }, countries).sub).toBeNull();
    expect(normalizeNeighbours({ country: 'ISL' }, countries, table).country).toBeNull();
  });
});

describe('Nachbarn', () => {
  it('sind gegenseitig', () => {
    for (const [code, list] of Object.entries(table)) for (const n of list) expect(table[n], `${code}-${n}`).toContain(code);
  });
  it('beginnen bei 12 Uhr und laufen im Uhrzeigersinn', () => {
    expect(table.DEU).toEqual(['DNK', 'POL', 'CZE', 'AUT', 'CHE', 'FRA', 'LUX', 'BEL', 'NLD']);
    expect(neighboursOf('AUT', countries, table, 'normal').map((c) => c.code)).toEqual(['CZE', 'SVK', 'HUN', 'SVN', 'ITA', 'CHE', 'DEU']);
    expect(neighboursOf('AUT', countries, table, 'schwer').map((c) => c.code)).toContain('LIE');
  });
  it('gelten nur im Kerngebiet', () => {
    expect(table.FRA).not.toContain('BRA');
    expect(table.ESP).not.toContain('MAR');
    expect(table.ISL).toBeUndefined();
  });
  it('zieht zufällige Länder ohne Wiederholung und mit mindestens zwei Nachbarn', () => {
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const c = randomCenter(countries, table, 'normal', seen);
      expect(seen).not.toContain(c.code);
      expect(neighboursOf(c.code, countries, table, 'normal').length).toBeGreaterThan(1);
      seen.push(c.code);
    }
  });
});

describe('Runde', () => {
  const list = neighboursOf('AUT', countries, table, 'normal').slice(0, 3); // CZE, SVK, HUN
  it('ohne Zufall in gegebener Reihenfolge, Fehler kommen am Ende nochmal und zählen nicht', () => {
    let r = createMapRound(list);
    r = answerMap(r, 'POL').round; // CZE falsch
    expect(currentCountry(r)!.code).toBe('SVK');
    r = answerMap(r, 'SVK').round;
    r = answerMap(r, 'HUN').round;
    expect(currentCountry(r)!.code).toBe('CZE');
    expect(isRepeat(r)).toBe(true);
    const wrongAgain = answerMap(r, 'POL');
    expect(wrongAgain.first).toBe(false);
    r = answerMap(wrongAgain.round, 'CZE').round;
    expect(mapFinished(r)).toBe(true);
    expect(r.score).toBe(2);
    expect(r.missed).toEqual(['CZE']);
    expect([...r.done].sort()).toEqual(['CZE', 'HUN', 'SVK']);
  });
  it('vier verschiedene Namen, schon benannte Länder nie als Falle', () => {
    for (const target of countries) {
      const exclude = regionCountries(countries, { continent: target.continent as never, sub: null, difficulty: 'schwer' })
        .map((c) => c.code)
        .filter((c) => c !== target.code);
      const options = mapOptions(target, countries, exclude);
      expect(new Set(options.map((o) => o.code)).size).toBe(4);
      expect(options).toContain(target);
      expect(options.some((o) => exclude.includes(o.code))).toBe(false);
    }
    expect(mapOptions(get('SVN'), countries, [])).toHaveLength(4);
  });
});
