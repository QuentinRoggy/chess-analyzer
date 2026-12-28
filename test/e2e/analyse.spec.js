import { analyse, expect, move, open, pickGame, pieces, test } from './helpers.js';

test('premier passage : accueil, puis chargement des parties avec un pseudo', async ({ page }) => {
  await open(page, '/', { user: null });
  await expect(page.locator('#say')).toContainText('patzer, nom masculin');
  await page.locator('#user').fill('inconnu');
  await page.locator('#load').click();
  await expect(page.locator('#note')).toContainText("n'existe pas");
});

test('une partie analysée donne un bilan, des fautes expliquées et reste en mémoire', async ({ page }) => {
  await open(page);
  await expect(page.locator('#pickText')).toContainText('Etourdi'); // la plus récente
  await analyse(page);
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#tally tbody tr')).toHaveCount(13);
  await expect(page.locator('#say .grade')).toBeVisible();

  await page.locator('#tabMoves').click();
  await page.locator('#moves [data-i="16"]').click(); // 8… c6??, qui perd la dame
  await expect(page.locator('#say')).toContainText('Gaffe');
  await expect(page.locator('#say')).toContainText('qui prend la dame');
  await expect(page.locator('#arrow path')).toHaveCount(1);

  await page.reload();
  await expect(page.locator('#goText')).toHaveText('Refaire');
});

const imported = headers => `[White "Rapide"]
[Black "Testeur"]
[Result "1-0"]
${headers}`;
async function importPgn(page, pgn) {
  await page.locator('#openImport').click();
  await page.locator('#pgn').fill(pgn);
  await page.locator('#doImport').click();
  await expect(page.locator('#pickText')).toContainText('Rapide');
}

test('temps : faute, bilan et résumé, aussi sur une analyse déjà enregistrée', async ({ page }) => {
  await open(page);
  // Testeur laisse trois fois de suite sa dame en prise, et Rapide ne la voit pas. 3 s par coup en 180+2.
  const moves = 'e4 e5 Nf3 Qg5 a3 a6 h3 h6 Nxg5 hxg5'.split(' ');
  const clock = i => `{[%clk 0:02:${59 - (i >> 1)}]}`;
  const text = moves.map((m, i) => `${(i >> 1) + 1}${i % 2 ? '...' : '.'} ${m} ${clock(i)}`).join(' ');
  await importPgn(page, `${imported('[TimeControl "180+2"]\n')}\n${text} 1-0`);
  await analyse(page);
  const check = async () => {
    await expect(page.locator('#say')).toContainText(/fautes ont été jouées en moins de 5 secondes\./);
    await expect(page.locator('#tally tbody tr').nth(2)).toHaveText('Temps moyen par coup3 s3 s');
    await page.locator('#tabMoves').click();
    await page.locator('#moves [data-i="4"]').click(); // 2… Dg5??
    await expect(page.locator('#say')).toContainText('Joué en 3 s.');
    await page.locator('#moves [data-i="5"]').click(); // faute de l'adversaire
    await expect(page.locator('#say h2')).toContainText('a3');
    await expect(page.locator('#say')).not.toContainText('Joué en');
  };
  await check();
  await page.reload();
  await pickGame(page, 'Rapide');
  await expect(page.locator('#goText')).toHaveText('Refaire');
  await check();
});

test('temps : rien pour une partie sans horloge', async ({ page }) => {
  await open(page);
  await importPgn(page, `${imported('')}\n1. e4 e5 2. Nf3 Qg5 3. Nxg5 a5 1-0`);
  await analyse(page);
  await expect(page.locator('#tally tbody tr')).toHaveCount(12);
  await expect(page.locator('#tally')).not.toContainText('Temps');
  await expect(page.locator('#say')).not.toContainText('secondes');
  await page.locator('#tabMoves').click();
  await page.locator('#moves [data-i="4"]').click();
  await expect(page.locator('#say')).toContainText('Gaffe');
  await expect(page.locator('#say')).not.toContainText('Joué en');
});

test("« Remarques du correcteur » décoché retire tout l'humour", async ({ page }) => {
  await open(page, '/', { fun: false });
  await analyse(page);
  await expect(page.locator('#say .pen')).toHaveCount(0);
});

test('import : signale le coup fautif, accepte la notation française', async ({ page }) => {
  await open(page);
  await page.locator('#openImport').click();
  await page.locator('#pgn').fill('1. e4 e5 2. Nf6');
  await page.locator('#doImport').click();
  await expect(page.locator('#impErr')).toContainText('Nf6');
  await page.locator('#pgn').fill('1. e4 e5 2. Cf3 Cc6 3. Fb5');
  await page.locator('#doImport').click();
  await expect(page.locator('#moves')).toContainText('Fb5');
});

test('variante : essayer un autre coup, puis revenir à la partie', async ({ page }) => {
  await open(page);
  await pickGame(page, 'Berger');
  await analyse(page);
  await page.locator('#tabMoves').click();
  await page.locator('#moves [data-i="6"]').click(); // 3… Cf6??, qui permet le mat
  const before = await pieces(page);
  await expect(page.locator('#say')).toContainText('mat en 1');
  await page.getByRole('button', { name: 'Reprendre la main' }).click();
  await move(page, 'g7', 'g6');
  await expect(page.locator('#say')).toContainText('Stockfish propose');
  await expect(page.locator('#say h2')).toContainText('g6');
  await page.locator('#fault').click();
  await expect(page.locator('#say h2')).toContainText('Cf6');
  expect(await pieces(page)).toBe(before);
});

test('une panne passagère de chess.com passe inaperçue, une panne durable est signalée', async ({ page }) => {
  let failures = 1;
  await page.route('**/api/**', route =>
    failures-- > 0 ? route.fulfill({ status: 502, body: '' }) : route.fallback(),
  );
  await open(page);
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  await expect(page.locator('#note')).toBeHidden();
  failures = Infinity;
  await page.locator('#load').evaluate(b => b.click()); // caché dans le menu sur téléphone
  await expect(page.locator('#note')).toContainText('erreur 502');
});
