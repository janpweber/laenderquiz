import { expect, test, type Page } from '@playwright/test';

// Region (Name wählen und Land antippen) und Nachbarländer
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Karte springt statt zu fahren
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' }));
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('.card', { hasText: 'Lernspiele' }).click();
});

const targetCode = (page: Page) => page.locator('.region-map path.target').first().getAttribute('data-code');
const chip = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('Region: Namen wählen, Fehler kommt am Ende nochmal, danach üben', async ({ page }) => {
  await page.locator('.card', { hasText: 'Länder auf der Karte benennen' }).click();
  await chip(page, 'Südosteuropa');
  await expect(page.locator('.card', { hasText: 'Los geht' })).toContainText('8 Länder');
  await page.locator('.card', { hasText: 'Los geht' }).click();
  const names: Record<string, string> = { ALB: 'Albanien', BIH: 'Bosnien und Herzegowina', BGR: 'Bulgarien', HRV: 'Kroatien', MNE: 'Montenegro', MKD: 'Nordmazedonien', ROU: 'Rumänien', SRB: 'Serbien' };

  // Erste Frage absichtlich falsch: das falsch benannte Land wird auch markiert
  await expect(page.locator('.status')).toContainText('Land 1 von 8');
  const first = (await targetCode(page))!;
  await page.locator('.option').filter({ hasNotText: names[first] }).first().click();
  await expect(page.locator('.option.correct')).toHaveText(new RegExp(names[first], 'i'));
  await expect(page.locator('.region-map path.wrong')).toHaveCount(1);
  await expect(page.locator('.feedback')).toContainText('Kommt am Ende nochmal dran');
  await expect(page.locator('.next')).toBeInViewport({ ratio: 1 });
  await page.locator('.next').click();

  for (let i = 2; i <= 9; i++) {
    await expect(page.locator('.status')).toContainText(i <= 8 ? `Land ${i} von 8` : 'Wiederholung · noch 1');
    const code = (await targetCode(page))!;
    if (i === 9) expect(code).toBe(first);
    await page.locator('.option').filter({ hasText: names[code] }).click();
    await expect(page.locator('.feedback')).toHaveText('Richtig!');
    await page.locator('.next').click();
  }
  await expect(page.locator('.score')).toHaveText('7 von 8');
  await expect(page.locator('.region-map path.missed')).toHaveCount(1);
  await page.locator('.card', { hasText: 'Zum Start' }).click();
  await page.locator('.card', { hasText: 'Üben' }).click();
  await page.locator('.card', { hasText: 'Meine Landkarten-Fehler' }).click();
  await expect(page.locator('.badge')).toHaveText(/Üben · Meine Landkarten-Fehler/i);
  expect(await targetCode(page)).toBe(first);
});

test('Region: Land antippen zählt sofort', async ({ page }) => {
  await page.locator('.card', { hasText: 'Länder auf der Karte benennen' }).click();
  await chip(page, 'Land antippen');
  await chip(page, 'Südamerika');
  await page.locator('.card', { hasText: 'Los geht' }).click();
  await expect(page.locator('.ask')).toHaveText(/Tippe auf/);
  await expect(page.locator('.region-map path.target')).toHaveCount(0);
  // Mitte von Brasilien: liegt sicher im Land
  const box = (await page.locator('.region-map path[data-code="BRA"]').boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.55, box.y + box.height * 0.4);
  await expect(page.locator('.feedback')).toHaveText(/Richtig!|Das ist Brasilien/);
  await expect(page.locator('.region-map path.target')).toHaveCount(1);
  await expect(page.locator('.next')).toBeInViewport({ ratio: 1 });
  await page.locator('.next').click();
  await expect(page.locator('.status')).toContainText('Land 2 von 12');
});

test('Region: Australien ist antippbar, nicht nur seine Außeninseln', async ({ page }) => {
  await page.locator('.card', { hasText: 'Länder auf der Karte benennen' }).click();
  await chip(page, 'Land antippen');
  await chip(page, 'Ozeanien');
  await page.locator('.card', { hasText: 'Los geht' }).click();
  await expect(page.locator('.region-map path.open').first()).toBeVisible();
  const widths = await page.locator('.region-map path.open[data-code="AUS"]').evaluateAll((all) => all.map((p) => p.getBoundingClientRect().width));
  expect(Math.max(...widths)).toBeGreaterThan(80);
});

test('Nachbarländer: ab 12 Uhr im Uhrzeigersinn', async ({ page }) => {
  await page.locator('.card', { hasText: 'Nachbarländer' }).click();
  await chip(page, 'Selbst wählen');
  await page.locator('.country-select').selectOption('DEU');
  await page.locator('.card', { hasText: 'Los geht' }).click();
  await expect(page.locator('.country-title')).toHaveText(/Nachbarn von Deutschland/i);
  for (const name of ['Dänemark', 'Polen', 'Tschechien', 'Österreich', 'Schweiz', 'Frankreich', 'Luxemburg', 'Belgien', 'Niederlande']) {
    await page.locator('.option').filter({ hasText: name }).click();
    await expect(page.locator('.feedback')).toHaveText('Richtig!');
    await page.locator('.next').click();
  }
  await expect(page.locator('.score')).toHaveText('9 von 9');
});

test('Region: Quiz abbrechen fragt erst nach', async ({ page }) => {
  await page.locator('.card', { hasText: 'Länder auf der Karte benennen' }).click();
  await chip(page, 'Südosteuropa');
  await page.locator('.card', { hasText: 'Los geht' }).click();
  await page.getByRole('button', { name: 'Quiz abbrechen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Weiterspielen' }).click();
  await expect(page.locator('.status')).toContainText('Land 1 von 8');
  await page.getByRole('button', { name: 'Quiz abbrechen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.locator('.start')).toBeVisible();
});
