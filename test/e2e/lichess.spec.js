import { analyse, expect, open, pickGame, test } from './helpers.js';
import { fakeLichess } from './fake-lichess.js';

const LICHESS = { site: 'lichess', userLichess: 'Testeur' };
const rows = page => page.locator('#games li');
/** Sur téléphone, le pseudo et le site se rangent dans le menu des parties. */
async function openAccount(page) {
  if (await page.locator('#site').isVisible()) return;
  if (!(await page.locator('#rename').isVisible())) await page.locator('#pick').click();
  await page.locator('#rename').click();
}

test('un pseudo Lichess affiche ses 50 dernières parties, puis les suivantes sans doublon', async ({ page }) => {
  const log = await fakeLichess(page);
  await open(page, '/', LICHESS);
  await expect(page.locator('#pickText')).toContainText('Rival0 (1480)');
  await expect(page.locator('#pickText')).toContainText('avec les Blancs, blitz, 20 décembre');
  await expect(page.locator('#link')).toHaveText('Sur Lichess');
  await expect(page.locator('#link')).toHaveAttribute('href', /^https:\/\/lichess\.org\/\w{8}$/);
  expect(log.asked).toHaveLength(1);
  expect(log.asked[0]).toMatchObject({ user: 'testeur', max: 50, accept: 'application/x-ndjson' });

  await page.locator('#pick').click();
  // 50 lues, 3 écartées (variante, position modifiée, sans coup), plus la partie d'exemple.
  await expect(rows(page)).toHaveCount(48);
  await expect(rows(page).nth(1)).toContainText('Stockfish niveau 3');
  for (const foe of [/Rival2 \(/, /Rival3 \(/, /Rival4 \(/])
    await expect(rows(page).filter({ hasText: foe })).toHaveCount(0);
  await page.screenshot({ path: `test-results/captures/lichess-${test.info().project.name}-menu.png` });

  const older = page.locator('#older');
  await expect(older).toHaveText('Charger plus de parties');
  await older.click();
  await expect(rows(page)).toHaveCount(98);
  await older.click();
  await expect(rows(page)).toHaveCount(118);
  await expect(older).toBeHidden(); // 120 parties : il n'y a plus rien
  const names = await rows(page).locator('b').allTextContents();
  expect(new Set(names).size).toBe(names.length);
  expect(names.slice(0, 3)).toEqual(['Rival0 (1480)', 'Stockfish niveau 3', 'Rival5 (1480)']);
  expect(log.most).toBe(1);
});

test("une partie contre l'ordinateur de Lichess s'analyse", async ({ page }) => {
  await fakeLichess(page);
  await open(page, '/', LICHESS);
  await expect(page.locator('#pickText')).toContainText('Rival0');
  await pickGame(page, 'Stockfish niveau 3');
  await analyse(page);
  await expect(page.locator('#nameW')).toHaveText('Stockfish niveau 3');
  await expect(page.locator('#say h2')).toContainText('Stockfish niveau 3');
});

test("changer de site : une liste et un pseudo pour chacun, et l'ancien pseudo est gardé", async ({ page }) => {
  const log = await fakeLichess(page);
  await open(page); // un utilisateur d'avant Lichess : seul « user » est enregistré
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  expect(log.asked).toHaveLength(0);
  await openAccount(page);
  await expect(page.locator('#site')).toHaveValue('chesscom');
  await page.locator('#site').selectOption('lichess');
  await expect(page.locator('#user')).toHaveValue('');
  await expect(page.locator('#user')).toHaveAttribute('placeholder', 'pseudo Lichess');
  await expect(page.locator('#user')).toBeFocused();
  await page.locator('#user').fill('https://lichess.org/@/Testeur');
  await page.screenshot({ path: `test-results/captures/lichess-${test.info().project.name}-entete.png` });
  await page.keyboard.press('Enter');
  await expect(page.locator('#pickText')).toContainText('Rival0');

  await page.reload();
  await expect(page.locator('#pickText')).toContainText('Rival0'); // le site se retient
  await page.locator('#pick').click();
  await expect(rows(page).filter({ hasText: 'Etourdi' })).toHaveCount(0); // sans mélange
  await page.keyboard.press('Escape');

  await openAccount(page);
  await page.locator('#site').selectOption('chesscom');
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  await expect(page.locator('#user')).toHaveValue('Testeur');
  await expect(page.locator('#link')).toHaveText('Sur chess.com');
  await page.locator('#pick').click();
  await expect(page.locator('#older')).toBeHidden();
  await expect(rows(page).filter({ hasText: 'Rival' })).toHaveCount(0);
});

test('une réponse lente de Lichess ne remplace pas la liste de chess.com', async ({ page }) => {
  await fakeLichess(page, { delay: 1500 });
  await open(page, '/', LICHESS);
  await openAccount(page);
  await page.locator('#site').selectOption('chesscom');
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  await page.waitForTimeout(1800);
  await expect(page.locator('#pickText')).toContainText('Etourdi');
});

test('pseudo inconnu, puis panne : un message qui nomme Lichess', async ({ page }) => {
  const log = await fakeLichess(page);
  await open(page, '/', { ...LICHESS, userLichess: 'inconnu' });
  await expect(page.locator('#note')).toContainText("« inconnu » n'existe pas sur Lichess");
  log.status = 502;
  await page.reload();
  await expect(page.locator('#note')).toContainText('Lichess ne répond pas');
});

test('après un refus de Lichess, aucune demande pendant une minute, même en rechargeant', async ({ page }) => {
  const log = await fakeLichess(page, { status: 429 });
  await page.clock.install();
  await open(page, '/', LICHESS);
  await expect(page.locator('#note')).toContainText('Lichess demande une pause');
  expect(log.asked).toHaveLength(1);
  log.status = 200;
  await page.reload();
  await expect(page.locator('#note')).toContainText('Lichess demande une pause');
  await page.goto('/entrainement/');
  await expect(page.locator('#foeNote')).toContainText('Aucune partie trouvée');
  expect(log.asked).toHaveLength(1);

  await page.clock.fastForward(61_000);
  await page.goto('/');
  await expect(page.locator('#pickText')).toContainText('Rival0');
  expect(log.asked).toHaveLength(2);
});

test("l'entraînement lit les parties Lichess en une seule demande", async ({ page }) => {
  const log = await fakeLichess(page);
  await open(page, '/entrainement/', LICHESS);
  await expect(page.locator('#foeNote')).toContainText('Rejoue les coups que tes adversaires');
  await expect(page.locator('#mine .choices > *')).not.toHaveCount(0);
  await expect(page.locator('#mine')).toContainText('Défense française');
  expect(log.asked).toHaveLength(1);
  expect(log.asked[0].max).toBe(300);
});

test("deux onglets n'interrogent pas Lichess en même temps", async ({ page, context }) => {
  const other = await context.newPage(),
    log = await fakeLichess(context, { delay: 1500 });
  await open(page, '/', LICHESS);
  await other.goto('/entrainement/'); // pendant que le premier onglet attend sa réponse
  await expect.poll(() => log.asked.length).toBe(2);
  await expect(page.locator('#pickText')).toContainText('Rival0');
  await expect(other.locator('#mine')).toContainText('Défense française');
  expect(log.most).toBe(1);
});

test('premier passage : choisir Lichess', async ({ page }) => {
  await fakeLichess(page);
  await open(page, '/', { user: null });
  await page.locator('.hello').getByRole('radio', { name: 'Lichess' }).check();
  await expect(page.locator('#firstLabel')).toHaveText('Ton pseudo Lichess');
  await page.screenshot({ path: `test-results/captures/lichess-${test.info().project.name}-accueil.png` });
  await page.locator('#first').fill('inconnu');
  await page.locator('#enter').click();
  await expect(page.locator('#note')).toContainText("n'existe pas sur Lichess");
  await expect(page.locator('.hello')).toBeVisible();
  await page.locator('#first').fill('Testeur');
  await page.locator('#enter').click();
  await expect(page.locator('#pickText')).toContainText('Rival0');
  await page.reload();
  await expect(page.locator('#pickText')).toContainText('Rival0');
  await expect(page.locator('.hello')).toBeHidden();
});
