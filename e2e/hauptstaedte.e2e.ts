import { expect, test } from '@playwright/test';

// Hauptstädte: Runde mit Lage (1 bis 4) und Name (A bis D), Ergebnis und Üben
test.beforeEach(async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' }));
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('Hauptstadt-Runde spielen, Ergebnis sehen und Fehler üben', async ({ page }) => {
  await page.locator('.card', { hasText: 'Lernspiele' }).click();
  await page.locator('.card', { hasText: 'Hauptstädte' }).click();
  await expect(page.locator('.kicker')).toHaveText(/Hauptstädte/i);
  // Ohne Tempo-Auswahl
  await expect(page.getByRole('heading', { name: 'Tempo' })).toHaveCount(0);
  await page.locator('.card', { hasText: 'Los geht' }).click();

  for (let i = 1; i <= 10; i++) {
    await expect(page.locator('.status')).toContainText(`Frage ${i} von 10`);
    await expect(page.locator('.country-title')).not.toBeEmpty();
    const points = page.locator('.pt.choice');
    const placeAsked = (await points.count()) > 0;
    if (placeAsked) {
      await expect(points).toHaveCount(4);
      // Erst der Name: noch keine Auflösung, solange die Lage fehlt
      await page.locator('.option').first().click();
      await expect(page.locator('.feedback')).toBeEmpty();
      await points.nth(1).click();
    } else {
      await page.locator('.option').first().click();
    }
    await expect(page.locator('.feedback')).not.toBeEmpty();
    await expect(page.locator('.option.correct')).toHaveCount(1);
    if (placeAsked) await expect(page.locator('.pt.capital').first()).toBeVisible();
    await page.locator('.next').click();
  }

  await expect(page.locator('.result h1')).toHaveText(/Geschafft/i);
  await expect(page.locator('.score')).toHaveText(/\d+ von \d+/);
  await expect(page.locator('.result .time')).toContainText('Name');

  // Eigener Verlauf: Üben zeigt einen Abschnitt Hauptstädte
  await page.locator('.card', { hasText: 'Zum Start' }).click();
  await page.locator('.card', { hasText: 'Üben' }).click();
  await expect(page.locator('.practice-heading')).toHaveText(/Hauptstädte/i);
  await page.locator('.card', { hasText: 'Letzte 20 Hauptstädte' }).click();
  await expect(page.locator('.badge')).toHaveText(/Üben · Letzte 20 Hauptstädte/i);
  await expect(page.locator('.status')).toContainText('von 10');
});
