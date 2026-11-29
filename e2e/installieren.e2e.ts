import { expect, test } from '@playwright/test';

test('Manifest ist verlinkt und beschreibt eine installierbare App', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: 'Länderquiz', display: 'standalone', orientation: 'portrait', start_url: './' });
  const sizes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
});

test('„App installieren“ erscheint nur, wenn das Handy es anbietet', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.screen.start')).toBeVisible();
  await expect(page.locator('.install-bar')).toHaveCount(0);

  // So meldet Chrome, dass die App installierbar ist
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>;
    event.prompt = () => {
      (window as unknown as { prompted: boolean }).prompted = true;
      return Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(event);
  });
  const link = page.locator('.install-bar .install-link');
  await expect(link).toHaveText('App installieren');

  await link.click();
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  await expect(page.locator('.install-bar')).toHaveCount(0);
});

test('Nach dem ersten Start läuft die App auch offline', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.locator('.screen.start')).toBeVisible();
  // Warten, bis der Service Worker alles gespeichert hat und aktiv ist
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.screen.start h1')).toHaveText('Welches Land ist das?');
  // Freies Spiel starten: Länderdaten und Umrisse kommen aus dem Speicher
  await page.getByRole('button', { name: /Freies Spiel/ }).click();
  await page.getByRole('button', { name: /Los geht/ }).click();
  await expect(page.locator('.status')).toContainText('Frage 1');
});
