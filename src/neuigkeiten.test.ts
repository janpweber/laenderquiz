import { describe, expect, it } from 'vitest';
import { isUnread, loadGelesen, markAllRead, markRead, relativeTime, unread, unreadByChallenge, type Neuigkeit } from './neuigkeiten';
import { basicPushState, isAppleMobile, type PushEnv } from './push';

function memoryStore() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

const n = (id: number, minute: number, challenge_id: string | null = 'buero001'): Neuigkeit => ({
  id,
  created_at: `2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`,
  art: 'mitspieler',
  challenge_id,
  modus: challenge_id ? null : 'Welt',
  titel: 'Büro',
  text: `Text ${id}`,
});

describe('Neuigkeiten gelesen', () => {
  it('am Anfang ist alles ungelesen', () => {
    const store = memoryStore();
    expect(unread([n(1, 1), n(2, 2)], loadGelesen(store))).toHaveLength(2);
  });

  it('einzeln gelesen', () => {
    const store = memoryStore();
    const g = markRead(store, [1]);
    expect(isUnread(n(1, 1), g)).toBe(false);
    expect(isUnread(n(2, 2), g)).toBe(true);
    expect(loadGelesen(store).ids).toEqual([1]);
  });

  it('alle gelesen bis zur neuesten, spätere sind wieder neu', () => {
    const store = memoryStore();
    markRead(store, [1]);
    const g = markAllRead(store, [n(1, 1), n(2, 5)]);
    expect(g).toEqual({ bis: n(2, 5).created_at, ids: [] });
    expect(unread([n(1, 1), n(2, 5), n(3, 7)], g).map((x) => x.id)).toEqual([3]);
  });

  it('kaputter Speicher stört nicht', () => {
    const store = memoryStore();
    store.setItem('laenderquiz:gelesen', '{kaputt');
    expect(loadGelesen(store)).toEqual({ bis: '', ids: [] });
    expect(loadGelesen(undefined)).toEqual({ bis: '', ids: [] });
  });

  it('ungelesene je Challenge, neueste zuerst, Bestenliste nicht dabei', () => {
    const map = unreadByChallenge([n(1, 1), n(2, 3), n(3, 2, null), n(4, 4, 'lisa0001')], { bis: '', ids: [] });
    expect([...map.keys()].sort()).toEqual(['buero001', 'lisa0001']);
    expect(map.get('buero001')!.map((x) => x.id)).toEqual([2, 1]);
  });
});

describe('Zeitangabe in der Glocke', () => {
  const now = new Date(2026, 11, 3, 12, 0);
  it.each([
    [new Date(2026, 11, 3, 11, 59, 40), 'gerade eben'],
    [new Date(2026, 11, 3, 11, 35), 'vor 25 Min.'],
    [new Date(2026, 11, 3, 9, 0), 'vor 3 Std.'],
    [new Date(2026, 11, 2, 9, 0), 'gestern'],
    [new Date(2026, 11, 1, 9, 0), 'vor 2 Tagen'],
  ])('%s', (d, text) => expect(relativeTime(d.toISOString(), now)).toBe(text));
});

describe('Push möglich?', () => {
  const env = (e: Partial<PushEnv>): PushEnv => ({
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131',
    maxTouchPoints: 5,
    standalone: false,
    hasPush: true,
    permission: 'default',
    ...e,
  });
  it('Android im Browser: geht', () => expect(basicPushState(env({}))).toBe('off'));
  it('blockiert', () => expect(basicPushState(env({ permission: 'denied' }))).toBe('denied'));
  it('ohne Push-Schnittstelle', () => expect(basicPushState(env({ hasPush: false }))).toBe('unsupported'));
  it('iPhone in Safari: erst installieren', () =>
    expect(basicPushState(env({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', hasPush: false }))).toBe('ios-install'));
  it('iPhone als installierte App: geht', () =>
    expect(basicPushState(env({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', standalone: true }))).toBe('off'));
  it('iPad meldet sich als Mac', () => {
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe(true);
    expect(isAppleMobile({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 })).toBe(false);
  });
});
