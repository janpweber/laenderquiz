import { describe, expect, it } from 'vitest';
import { buendeln, darfSenden, ziel, type Neuigkeit } from './buendeln';

const n = (id: number, titel: string, text: string, extra: Partial<Neuigkeit> = {}): Neuigkeit => ({
  id,
  created_at: `2026-12-01T10:0${id}:00Z`,
  spieler: 'x',
  art: 'mitspieler',
  challenge_id: 'buero001',
  modus: null,
  titel,
  text,
  ...extra,
});

describe('Push bündeln', () => {
  it('eine Neuigkeit: Titel und Text direkt, Link zur Rangliste der Challenge', () => {
    expect(buendeln([n(1, 'Büro', 'Tom ist neu dabei: 9 von 10, Platz 1.')])).toEqual({
      title: 'Büro',
      body: 'Tom ist neu dabei: 9 von 10, Platz 1.',
      url: './?c=buero001&rangliste',
    });
  });

  it('mehrere aus derselben Challenge: neueste zuerst, Rest gezählt', () => {
    const m = buendeln([n(1, 'Büro', 'a'), n(2, 'Büro', 'b'), n(3, 'Büro', 'c'), n(4, 'Büro', 'd'), n(5, 'Büro', 'e')]);
    expect(m.title).toBe('Büro · 5 Neuigkeiten');
    expect(m.body).toBe('e\nd\nc\nund 2 weitere Neuigkeiten');
    expect(m.url).toBe('./?c=buero001&rangliste');
  });

  it('gemischt: mit Titel je Zeile, Link öffnet die Glocke', () => {
    const m = buendeln([n(1, 'Büro', 'a'), n(2, 'Bestenliste Welt', 'b', { challenge_id: null, modus: 'Welt' })]);
    expect(m.title).toBe('Länderquiz · 2 Neuigkeiten');
    expect(m.body).toBe('Bestenliste Welt: b\nBüro: a');
    expect(m.url).toBe('./?neuigkeiten');
  });

  it('Ziel der Bestenliste', () => {
    expect(ziel({ challenge_id: null, modus: 'Südamerika' })).toBe('./?bestenliste=S%C3%BCdamerika');
  });

  it('höchstens eine Nachricht pro Stunde', () => {
    const jetzt = new Date('2026-12-01T12:00:00Z').getTime();
    expect(darfSenden(null, jetzt)).toBe(true);
    expect(darfSenden('2026-12-01T11:30:00Z', jetzt)).toBe(false);
    expect(darfSenden('2026-12-01T11:00:00Z', jetzt)).toBe(true);
  });
});
