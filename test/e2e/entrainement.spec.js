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
  await expect(page.locator('#mine')).toContainText('10 parties, 4 gagnées');
});

test('montre le point faible et entraîne à partir de là', async ({ page }, info) => {
  await open(page, '/entrainement/', { foe: 'best' });
  const weak = page.locator('#mine .weak');
  await expect(weak).toHaveCount(1); // le gambit dame n'a pas de point faible : rien, pas même une ligne vide
  await expect(weak.locator('span')).toHaveText('Point faible : après 3. e5, 1 point sur 5 parties.');
  const go = weak.getByRole('button', { name: "S'entraîner là" });
  expect((await go.boundingBox()).height).toBeGreaterThanOrEqual(40);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await weak.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/captures/point-faible-${info.project.name}-${colorScheme}.png` });
  }
  await go.click();
  await expect(page.locator('#say .line button')).toHaveCount(5);
  await expect(page.locator('#say')).toContainText('Tu joueras les Noirs');
  await expect(page.locator('#squares span').first()).toHaveText('1'); // les Noirs en bas
  await expect(page.locator('#squares .last')).toHaveCount(2);
  await expect(page.locator('[name=foe][value=mine]')).toBeChecked();
  await expect(page.locator('#wide')).not.toHaveText('Un indice'); // la partie n'a pas démarré
  await page.screenshot({ path: `test-results/captures/point-faible-${info.project.name}-position.png` });
  await page.locator('#wide').click();
  await myTurn(page);
});

test('le point faible suit le réglage de notation', async ({ page }) => {
  const game = (i, pgn, win) => ({
    url: 'https://www.chess.com/game/live/' + i,
    pgn: `[White "X"]\n[Black "Testeur"]\n\n${pgn} ${win ? '0-1' : '1-0'}`,
    rules: 'chess',
    time_class: 'blitz',
    end_time: 1766000000 - i,
    white: { username: 'X', rating: 800, result: win ? 'resigned' : 'win' },
    black: { username: 'Testeur', rating: 800, result: win ? 'win' : 'resigned' },
  });
  const games = [...Array(8)].map((_, i) =>
    i < 4 ? game(i, '1. e4 e6 2. d4 d5 3. Nc3 Bb4', false) : game(i, '1. e4 e6 2. d4 d5 3. exd5 exd5', true),
  );
  await page.route('**/games/2026/12', r => r.fulfill({ json: { games } }));
  await open(page, '/entrainement/', { fr: true });
  await expect(page.locator('#mine .weak span')).toHaveText('Point faible : après 3. Cc3, 0 point sur 4 parties.');
  await page.evaluate(() => localStorage.setItem('patzer.fr', 'false'));
  await page.reload();
  await expect(page.locator('#mine .weak span')).toContainText('après 3. Nc3');
});

test("« Comme tes adversaires » rejoue une réponse vue, et s'entraîne avec les Noirs", async ({ page }) => {
  await open(page, '/entrainement/');
  await expect(page.locator('#foeNote')).toContainText('vraiment joués');
  await start(page, 'Défense française', 'mine');
  await expect(page.locator('#say')).toContainText(
    /L'adversaire joue (d4|Cf3)\. Réponse vue dans \d+ de tes 10 parties/,
  );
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
