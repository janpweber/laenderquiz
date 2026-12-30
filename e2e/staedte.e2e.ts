import { expect, test, type Page } from '@playwright/test';

// Große Städte: freies Spiel in beiden Frageformen, Lernen, Landeshauptstädte, Üben
test.beforeEach(async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '[]' }));
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('.card', { hasText: 'Lernspiele' }).click();
  await page.locator('.card', { hasText: 'Große Städte' }).click();
  await expect(page.locator('h1')).toHaveText(/Deutschland/i);
});

const chip = (page: Page, name: string) => page.locator('.chip').getByText(name, { exact: true });

test('Freies Spiel: Name wählen und Stadt finden im Wechsel, Fehler üben', async ({ page }) => {
  await chip(page, 'Alle').click();
  await page.locator('.card', { hasText: 'Freies Spiel' }).click();
  const kinds: string[] = [];
  let wrong = 0;
  for (let i = 1; i <= 10; i++) {
    await expect(page.locator('.status')).toContainText(`Frage ${i} von 10`);
    await expect(page.locator('.deutschland .state')).toHaveCount(16);
    const finden = (await page.locator('.pt.choice').count()) > 0;
    kinds.push(finden ? 'finden' : 'name');
    if (finden) {
      await expect(page.locator('.pt.choice')).toHaveCount(4);
      await page.locator('.pt.choice').nth(1).click();
      await expect(page.locator('.city-label')).toHaveCount(4);
    } else {
      await expect(page.locator('.option')).toHaveCount(4);
      await page.locator('.option').first().click();
      await expect(page.locator('.option.correct')).toHaveCount(1);
    }
    await expect(page.locator('.pt.capital')).toHaveCount(1);
    await expect(page.locator('.feedback')).toContainText('Einwohner');
    if (await page.locator('.feedback.bad').count()) wrong++;
    await expect(page.locator('.next')).toBeInViewport();
    await page.locator('.next').click();
  }
  kinds.slice(1).forEach((k, i) => expect(k).not.toBe(kinds[i]));
  await expect(page.locator('.score')).toHaveText(`${10 - wrong} von 10`);
  await expect(page.locator('.record')).toBeVisible();

  await page.locator('.card', { hasText: 'Zum Start' }).click();
  await page.locator('.card', { hasText: 'Üben' }).click();
  await expect(page.locator('.practice-heading')).toHaveText(/Große Städte/i);
  await page.locator('.card', { hasText: 'Letzte 20 Städte' }).click();
  await expect(page.locator('.badge')).toHaveText(/Üben · Letzte 20 Städte/i);
});

test('Lernen: fünf Städte ansehen, abfragen, Falsches kommt nochmal', async ({ page }) => {
  await page.locator('.card', { hasText: 'Lernen' }).click();
  await expect(page.locator('.card', { hasText: 'Päckchen' })).toHaveCount(4);
  await page.locator('.card', { hasText: 'Päckchen 1' }).click();
  for (let i = 1; i <= 5; i++) {
    await expect(page.locator('.status')).toContainText(`Ansehen ${i} von 5`);
    await expect(page.locator('.city-label')).toHaveCount(1);
    await page.locator('.next').click();
  }
  // Raten: irgendwann sitzt jede, Falsches kommt wieder
  let questions = 0;
  while (!(await page.locator('.result').count())) {
    expect(++questions).toBeLessThan(200);
    await page.locator('.pt.choice, .option').nth(Math.floor(Math.random() * 4)).click();
    await page.locator('.next').click();
  }
  await expect(page.locator('.score')).toHaveText(/\d von 5/);
  await page.locator('.card', { hasText: 'Alle Päckchen' }).click();
  await expect(page.locator('.card', { hasText: 'Päckchen 1' })).toContainText(questions === 5 ? 'Berlin' : 'von 5 gewusst');
  // Lernen zählt nicht als Spielfehler
  expect(await page.evaluate(() => localStorage.getItem('laenderquiz:verlauf-staedte'))).toBeNull();
});

test('Landeshauptstädte: Lage und Name wie bei den Hauptstädten, auch zum Lernen', async ({ page }) => {
  await chip(page, 'Landeshauptstädte').click();
  await chip(page, 'Alle 13').click();
  await page.locator('.card', { hasText: 'Freies Spiel' }).click();
  for (let i = 1; i <= 13; i++) {
    await expect(page.locator('.status')).toContainText(`Frage ${i} von 13`);
    await expect(page.locator('.country-title')).toContainText(/Landeshauptstadt von/i);
    await page.locator('.option').first().click();
    await page.locator('.pt.choice').nth(1).click();
    await expect(page.locator('.capital-info')).toContainText('Landeshauptstadt');
    await page.locator('.next').click();
  }
  await expect(page.locator('.score')).toHaveText(/\d+ von 26/);
  await expect(page.locator('.kicker')).toHaveText(/Landeshauptstädte/i);
  await page.locator('.card', { hasText: 'Zum Start' }).click();
  await page.locator('.card', { hasText: 'Lernspiele' }).click();
  await page.locator('.card', { hasText: 'Große Städte' }).click();
  await page.locator('.card', { hasText: 'Lernen' }).click();
  await page.locator('.card', { hasText: 'Päckchen 1' }).click();
  for (let i = 0; i < 5; i++) await page.locator('.next').click();
  await expect(page.locator('.status')).toContainText('Abfrage 1 von 5');
  await page.locator('.option').first().click();
  await page.locator('.pt.choice').first().click();
  await page.locator('.next').click();
  await expect(page.locator('.status')).toContainText('Päckchen 1');
});

test('Abbrechen und Lernen beenden fragen erst nach', async ({ page }) => {
  await page.locator('.card', { hasText: 'Freies Spiel' }).click();
  await page.getByRole('button', { name: 'Quiz abbrechen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Weiterspielen' }).click();
  await expect(page.locator('.status')).toContainText('Frage 1 von 10');
  await page.getByRole('button', { name: 'Quiz abbrechen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.locator('.start')).toBeVisible();

  await page.locator('.card', { hasText: 'Lernspiele' }).click();
  await page.locator('.card', { hasText: 'Große Städte' }).click();
  await page.locator('.card', { hasText: 'Lernen' }).click();
  await page.locator('.card', { hasText: 'Päckchen 1' }).click();
  await page.getByRole('button', { name: 'Lernen beenden' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lernen wirklich beenden?' });
  await dialog.getByRole('button', { name: 'Weiterlernen' }).click();
  await expect(page.locator('.status')).toContainText('Ansehen 1 von 5');
  await page.getByRole('button', { name: 'Lernen beenden' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Beenden' }).click();
  await expect(page.locator('.card', { hasText: 'Päckchen 1' })).toBeVisible();
});
