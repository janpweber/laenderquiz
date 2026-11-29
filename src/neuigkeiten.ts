// Neuigkeiten für die Glocke: Die Datenbank schreibt sie selbst bei neuen Ergebnissen
// (supabase/schema.sql). Was gelesen ist, merkt sich nur dieses Gerät.
import type { Store } from './challenge';
import { SUPABASE_URL, request, type Fetch } from './leaderboard';

export interface Neuigkeit {
  id: number;
  created_at: string;
  art: string;
  challenge_id: string | null;
  modus: string | null;
  titel: string;
  text: string;
}

const RPC = `${SUPABASE_URL}/rest/v1/rpc`;

export async function fetchNeuigkeiten(spieler: string, fetchFn: Fetch = fetch): Promise<Neuigkeit[]> {
  const response = await request(fetchFn, `${RPC}/meine_neuigkeiten`, {
    method: 'POST',
    body: JSON.stringify({ p_spieler: spieler }),
  });
  const rows = (await response.json()) as unknown;
  return Array.isArray(rows) ? (rows as Neuigkeit[]) : [];
}

/** Ältere eigene Challenges (ohne gespeicherte Geräte-Kennung) diesem Gerät zuordnen. */
export async function claimChallenge(id: string, spieler: string, fetchFn: Fetch = fetch): Promise<void> {
  await request(fetchFn, `${RPC}/challenge_ersteller_merken`, {
    method: 'POST',
    body: JSON.stringify({ p_id: id, p_spieler: spieler }),
  });
}

// Gelesen: alles bis zu einem Zeitpunkt („Alle als gelesen“) plus einzeln angetippte
export interface Gelesen {
  bis: string;
  ids: number[];
}
const READ_KEY = 'laenderquiz:gelesen';
const MAX_IDS = 200;

export function loadGelesen(store: Store | undefined): Gelesen {
  try {
    const v = JSON.parse(store?.getItem(READ_KEY) ?? 'null') as Partial<Gelesen> | null;
    return {
      bis: typeof v?.bis === 'string' ? v.bis : '',
      ids: Array.isArray(v?.ids) ? v.ids.filter((x): x is number => typeof x === 'number') : [],
    };
  } catch {
    return { bis: '', ids: [] };
  }
}

function saveGelesen(store: Store | undefined, g: Gelesen): Gelesen {
  try {
    store?.setItem(READ_KEY, JSON.stringify(g));
  } catch {
    // ohne Speicher gilt es nur bis zum Neuladen
  }
  return g;
}

export function isUnread(n: Neuigkeit, g: Gelesen): boolean {
  return n.created_at > g.bis && !g.ids.includes(n.id);
}

export function unread(list: Neuigkeit[], g: Gelesen): Neuigkeit[] {
  return list.filter((n) => isUnread(n, g));
}

export function markRead(store: Store | undefined, ids: number[]): Gelesen {
  const g = loadGelesen(store);
  return saveGelesen(store, { bis: g.bis, ids: [...new Set([...ids, ...g.ids])].slice(0, MAX_IDS) });
}

/** Alles bis zur neuesten Neuigkeit als gelesen markieren. */
export function markAllRead(store: Store | undefined, list: Neuigkeit[]): Gelesen {
  const g = loadGelesen(store);
  const newest = list.reduce((max, n) => (n.created_at > max ? n.created_at : max), g.bis);
  return saveGelesen(store, { bis: newest, ids: [] });
}

/** Ungelesene Neuigkeiten je Challenge, neueste zuerst (für die Markierung unter „Meine Challenges“). */
export function unreadByChallenge(list: Neuigkeit[], g: Gelesen): Map<string, Neuigkeit[]> {
  const map = new Map<string, Neuigkeit[]>();
  for (const n of unread(list, g)) {
    if (!n.challenge_id) continue;
    map.set(n.challenge_id, [...(map.get(n.challenge_id) ?? []), n]);
  }
  for (const v of map.values()) v.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return map;
}

/** „gerade eben“, „vor 25 Min.“, „vor 3 Std.“, „gestern“, „vor 4 Tagen“ */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (Number.isNaN(min)) return '';
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.floor(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86400000);
  return days <= 1 ? 'gestern' : `vor ${days} Tagen`;
}
