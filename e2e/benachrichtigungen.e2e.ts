import { expect, test, type BrowserContext } from '@playwright/test';

// Glocke, Markierungen unter „Meine Challenges“ und Push-Einladung, Supabase nachgebaut
const ME = '11111111-1111-4111-8111-111111111111';
const cors = { 'access-control-allow-origin': '*' };
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const challenges = [
  { id: 'buero001', titel: 'Büro-Challenge', ersteller: 'Jan', region: 'Europa', laender: 5, tempo: 0, versuche: 3, fragen: null, created_at: ago(3000) },
  { id: 'lisa0001', titel: 'Asien-Blitz', ersteller: 'Lisa', region: 'Asien', laender: 5, tempo: 0, versuche: 1, fragen: null, created_at: ago(4000) },
];
const results = [
  { challenge_id: 'buero001', spieler: ME, name: 'Jan', versuch: 1, richtige: 4, zeit_ms: 30_000, created_at: ago(2900) },
  { challenge_id: 'buero001', spieler: '22222222-2222-4222-8222-222222222222', name: 'Tom', versuch: 1, richtige: 5, zeit_ms: 28_000, created_at: ago(25) },
  { challenge_id: 'lisa0001', spieler: ME, name: 'Jan', versuch: 1, richtige: 4, zeit_ms: 20_000, created_at: ago(3800) },
  { challenge_id: 'lisa0001', spieler: '55555555-5555-4555-8555-555555555555', name: 'Paul', versuch: 1, richtige: 5, zeit_ms: 19_000, created_at: ago(90) },
];
const news = [
  { id: 3, created_at: ago(25), art: 'mitspieler', challenge_id: 'buero001', modus: null, titel: 'Büro-Challenge', text: 'Tom ist neu dabei: 5 von 5, Platz 1.' },
  { id: 2, created_at: ago(90), art: 'ueberholt', challenge_id: 'lisa0001', modus: null, titel: 'Asien-Blitz', text: 'Paul hat dich überholt. Du bist jetzt Platz 2.' },
  { id: 1, created_at: ago(1500), art: 'verdraengt', challenge_id: null, modus: 'Welt', titel: 'Bestenliste Welt', text: 'Kai hat dich verdrängt. Du bist jetzt Platz 5.' },
];

function filter<T extends Record<string, unknown>>(rows: T[], url: string): T[] {
  const params = new URL(url).searchParams;
  return rows.filter((row) =>
    [...params].every(([key, value]) => {
      if (['select', 'limit', 'order'].includes(key)) return true;
      if (value.startsWith('eq.')) return String(row[key]) === value.slice(3);
      if (value.startsWith('in.(')) return value.slice(4, -1).split(',').includes(String(row[key]));
      return true;
    }),
  );
}

async function fakeSupabase(context: BrowserContext) {
  const calls: { url: string; body: unknown }[] = [];
  const json = (body: unknown) => ({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/rest/v1/**', (route) => route.fulfill(json([])));
  await context.route('**/rest/v1/rpc/**', (route) => {
    const request = route.request();
    calls.push({ url: request.url(), body: request.postDataJSON() });
    return route.fulfill(json(request.url().endsWith('/meine_neuigkeiten') ? news : null));
  });
  await context.route('**/rest/v1/challenges**', (route) => route.fulfill(json(filter(challenges, route.request().url()))));
  await context.route('**/rest/v1/challenge_ergebnisse**', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 201, headers: cors, body: '' })
      : route.fulfill(json(filter(results, route.request().url()))),
  );
  await context.addInitScript((me) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('laenderquiz:spieler', me);
    localStorage.setItem(
      'laenderquiz:challenges',
      JSON.stringify([
        { id: 'buero001', eigene: true, at: Date.now() - 1e8 },
        { id: 'lisa0001', eigene: false, at: Date.now() - 2e8 },
      ]),
    );
  }, ME);
  return calls;
}

test('Glocke zeigt Neuigkeiten, führt zur Rangliste und merkt sich Gelesenes', async ({ page, context }) => {
  const calls = await fakeSupabase(context);
  await page.goto('./');
  const bell = page.locator('.bell-btn');
  await expect(bell.locator('.count')).toHaveText('3');
  expect(calls.some((c) => c.url.endsWith('/meine_neuigkeiten') && (c.body as { p_spieler: string }).p_spieler === ME)).toBe(true);

  await bell.click();
  await expect(page.locator('.bell-panel .news-item')).toHaveCount(3);
  await expect(page.locator('.bell-panel .news-item.unread')).toHaveCount(3);
  await expect(page.locator('.bell-panel')).toContainText('vor 25 Min.');

  // Antippen öffnet die Rangliste der Challenge
  await page.locator('.news-item', { hasText: 'Paul hat dich überholt' }).click();
  await expect(page.locator('h1')).toHaveText('Asien-Blitz');
  await expect(page.locator('.board li')).toHaveCount(2);
  await expect(page.locator('.bell-panel')).toHaveCount(0);

  await page.locator('.text-button', { hasText: 'Zurück' }).click();
  await expect(bell.locator('.count')).toHaveText('2');

  // Alle als gelesen: kein Zähler mehr, auch nach dem Neuladen
  await bell.click();
  await page.locator('.bell-panel .text-button', { hasText: 'Alle als gelesen markieren' }).click();
  await expect(bell.locator('.count')).toHaveCount(0);
  await expect(page.locator('.bell-panel .news-item.unread')).toHaveCount(0);
  await page.reload();
  await expect(bell).toBeVisible();
  await expect(bell.locator('.count')).toHaveCount(0);
});

test('Meine Challenges markiert Challenges mit Neuigkeiten und ordnet eigene dem Gerät zu', async ({ page, context }) => {
  const calls = await fakeSupabase(context);
  await page.goto('./');
  await page.locator('.card', { hasText: 'Meine Challenges' }).click();
  const buero = page.locator('.card', { hasText: 'Büro-Challenge' });
  await expect(buero).toHaveClass(/has-news/);
  await expect(buero.locator('.news-text')).toHaveText('Tom ist neu dabei: 5 von 5, Platz 1.');
  await expect(page.locator('.card', { hasText: 'Asien-Blitz' }).locator('.news-text')).toHaveText(
    'Paul hat dich überholt. Du bist jetzt Platz 2.',
  );
  // nur die eigene Challenge wird zugeordnet
  const claims = calls.filter((c) => c.url.endsWith('/challenge_ersteller_merken')).map((c) => c.body);
  expect(claims).toEqual([{ p_id: 'buero001', p_spieler: ME }]);

  // Angesehen: Markierung weg
  await buero.click();
  await page.locator('.text-button', { hasText: 'Zum Start' }).click();
  await page.locator('.card', { hasText: 'Meine Challenges' }).click();
  await expect(page.locator('.card', { hasText: 'Büro-Challenge' })).not.toHaveClass(/has-news/);
});

test('Link aus einer Push-Nachricht öffnet Rangliste bzw. Glocke', async ({ page, context }) => {
  await fakeSupabase(context);
  await page.goto('./?c=buero001&rangliste');
  await expect(page.locator('h1')).toHaveText('Büro-Challenge');
  await expect(page.locator('.board li')).toHaveCount(2);

  await page.goto('./?neuigkeiten');
  await expect(page.locator('.bell-panel .news-item')).toHaveCount(3);
  expect(new URL(page.url()).search).toBe('');
});

test('Nach dem Erstellen gibt es die Einladung zu Push, auf dem iPhone mit Hinweis aufs Installieren', async ({ browser }) => {
  const iphone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    isMobile: true,
    hasTouch: true,
  });
  await fakeSupabase(iphone);
  const page = await iphone.newPage();
  await page.goto('./');
  await page.locator('.card', { hasText: 'Freunde herausfordern' }).click();
  await page.getByLabel('Name der Challenge').fill('Test');
  await page.getByLabel('Dein Name').fill('Jan');
  await page.locator('.card', { hasText: 'Challenge erstellen' }).click();
  const tile = page.locator('.push-invite');
  await expect(tile).toContainText('Benachrichtigen, wenn sich was tut');
  await expect(tile).toContainText('Als App installieren');
  await tile.click();
  await expect(tile).toContainText('Zum Home-Bildschirm');
  await iphone.close();
});
