import { expect, test } from '@playwright/test';

test('Unten auf der Startseite steht der Stand der App', async ({ page }) => {
  await page.goto('./');
  const stand = page.locator('.start .stand');
  await expect(stand).toHaveText(/^Stand \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}$/);
  // unter der letzten Karte
  const card = await page.locator('.start .card').last().boundingBox();
  expect((await stand.boundingBox())!.y).toBeGreaterThan(card!.y + card!.height);
});
