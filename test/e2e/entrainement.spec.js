import { expect, move, open, pickGame, test } from './helpers.js';

const start = async (page, name, foe) => {
  await page.locator('#classics button', { hasText: name }).click();
  if (foe) await page.locator(`[name=foe][value=${foe}]`).check({ force: true });
  await page.locator('#wide').click();
};
const myTurn = page => expect(page.locator('#wide')).toHaveText('Un indice');

test('propose les ouvertures lues dans les parties', async ({ page }) => {
  await open(page, '/entrainement/');
  await expect(page.locator('#mine')).toContainText('Défense française');
  await expect(page.locator('#mine')).toContainText('3 parties, 1 gagnée');
});

test("« Comme tes adversaires » rejoue une réponse vue, et s'entraîne avec les Noirs", async ({ page }) => {
  await open(page, '/entrainement/');
  await expect(page.locator('#foeNote')).toContainText('vraiment joués');
  await start(page, 'Défense française', 'mine');
  await expect(page.locator('#say')).toContainText(/L'adversaire joue (d4|Cf3)\. Réponse vue dans \d de tes 3 parties/);
});

test('une faute met en pause, montre la flèche et se reprend', async ({ page }) => {
  await open(page, '/entrainement/', { user: null });
  for (const [a, b] of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4'].map(u => [u.slice(0, 2), u.slice(2)]))
    await move(page, a, b);
  await page.locator('[name=color][value=b]').check({ force: true });
  await page.locator('[name=foe][value=best]').check({ force: true });
  await page.locator('#wide').click();
  await myTurn(page);
  await move(page, 'g8', 'f6');
  await expect(page.locator('#wide')).toHaveText('Reprendre mon coup');
  await expect(page.locator('#say')).toContainText('mat en 1');
  await expect(page.locator('#badge')).toHaveText('??');
  await expect(page.locator('#arrow path')).toHaveCount(1);
  await page.locator('#wide').click();
  await myTurn(page);
  await move(page, 'g7', 'g6');
  await expect(page.locator('#say')).toContainText("L'adversaire joue");
});

test('indice en deux temps, puis flèche permanente mémorisée', async ({ page }) => {
  await open(page, '/entrainement/', { user: null });
  await start(page, 'Défense française', 'best');
  await myTurn(page);
  await page.locator('#wide').click();
  await expect(page.locator('#arrow circle')).toHaveCount(2);
  await page.locator('#wide').click();
  await expect(page.locator('#arrow path')).toHaveCount(1);
  await page.locator('#always').check();
  await page.reload();
  await expect(page.locator('#always')).toBeChecked();
});

test("« S'entraîner d'ici » emmène la position de la partie", async ({ page }) => {
  await open(page);
  await pickGame(page, 'Carla');
  await page.locator('#moves [data-i="5"]').click(); // après 3. e5
  await page.locator('#train').click();
  await expect(page).toHaveURL(/entrainement/);
  await expect(page.locator('#say')).toContainText('Tu joueras les Noirs');
  await expect(page.locator('#say .line button')).toHaveCount(5);
});
