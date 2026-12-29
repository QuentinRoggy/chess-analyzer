import { readFile } from 'node:fs/promises';
import { analyse, expect, open, pickGame, test } from './helpers.js';

const LONG_NAME = 'Testeur_au_nom_bien_long_'; // 25 caractères, le maximum de chess.com

/** Note chaque texte dessiné dans un canvas, avec ses bords gauche et droit dans l'image. */
const spy = page =>
  page.addInitScript(() => {
    window.drawn = [];
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      const m = this.measureText(text),
        t = this.getTransform(),
        at = dx => t.transformPoint({ x: x + dx, y }).x;
      window.drawn.push({ text, left: at(-m.actualBoundingBoxLeft), right: at(m.actualBoundingBoxRight) });
      return fillText.call(this, text, x, y);
    };
  });
/** Imite un appareil qui partage des fichiers, ou non. `error` : nom de l'erreur renvoyée par le menu. */
const sharing = (page, can, error) =>
  page.addInitScript(
    ([can, error]) => {
      window.shared = [];
      navigator.canShare = () => can;
      navigator.share = async data => {
        window.shared.push({ text: data.text, name: data.files[0].name, active: navigator.userActivation.isActive });
        if (error) throw new DOMException('', error);
      };
    },
    [can, error],
  );
async function openCard(page) {
  await page.locator('#share').click();
  await expect(page.locator('#cardSend')).toBeEnabled();
  await expect(page.locator('#cardImg canvas')).toBeVisible();
}
async function importPgn(page, pgn) {
  await page.locator('#openImport').click();
  await page.locator('#pgn').fill(pgn);
  await page.locator('#doImport').click();
  await expect(page.locator('#dlg')).toBeHidden();
}
const drawn = page => page.evaluate(() => window.drawn.splice(0));
const pngSize = png => [png.readUInt32BE(16), png.readUInt32BE(20)];

test('télécharger la carte : aperçu, dimensions, pseudo au choix, adversaire absent, rien envoyé', async ({ page }) => {
  await spy(page);
  await sharing(page, false);
  await open(page);
  await pickGame(page, 'Berger');
  await expect(page.locator('#share')).toBeHidden(); // pas encore analysée
  await analyse(page);
  const sent = [];
  page.on('request', r => /^http/.test(r.url()) && sent.push(r.url()));
  await openCard(page);
  let texts = (await drawn(page)).map(d => d.text).join('\n');
  expect(texts).toContain('Testeur');
  expect(texts).toContain('Défaite contre un adversaire à 790');
  expect(texts).toMatch(/Cf6\?\?.*Gaffe/);
  expect(texts).not.toContain('Berger');
  await expect(page.locator('#cardImg')).not.toHaveAttribute('aria-label', /Berger/);

  await page.locator('#cardName').uncheck();
  await expect(page.locator('#cardImg')).not.toHaveAttribute('aria-label', /Testeur/);
  await expect(page.locator('#cardSend')).toBeEnabled();
  texts = (await drawn(page)).map(d => d.text).join('\n');
  expect(texts).toContain('précision');
  expect(texts).not.toContain('Testeur');

  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: "Télécharger l'image" }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe('patzer.png');
  expect(pngSize(await readFile(await file.path()))).toEqual([1080, 1350]);
  expect(sent).toEqual([]);
});

test("menu de partage : s'ouvre au clic, et l'annuler ne montre pas d'erreur", async ({ page }) => {
  await sharing(page, true, 'AbortError');
  let downloads = 0;
  page.on('download', () => downloads++);
  await open(page);
  await pickGame(page, 'Berger');
  await analyse(page);
  await openCard(page);
  await page.getByRole('button', { name: "Partager l'image" }).click();
  const shared = await page.evaluate(() => window.shared);
  expect(shared).toEqual([{ text: expect.stringContaining('patzer.fr'), name: 'patzer.png', active: true }]);
  expect(shared[0].text).not.toContain('Berger');
  await expect(page.locator('#cardErr')).toBeEmpty();
  await expect(page.locator('#card')).toBeVisible();
  expect(downloads).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#card')).toBeHidden();
});

test('remarques décochées : ni grade ni remarque sur la carte', async ({ page }) => {
  await spy(page);
  await open(page, '/', { fun: false });
  await analyse(page);
  await openCard(page);
  const texts = (await drawn(page)).map(d => d.text);
  expect(texts).toContain('Victoire contre un adversaire à 790');
  // Hors coordonnées et symbole du coup : logo, pseudo, coup, site, précision, résultat.
  const words = texts.filter(t => /\p{L}{2}/u.test(t));
  expect(words).toHaveLength(6);
  expect(words.join(' ')).not.toMatch(/patzer (en|du|confirmé)|maître|imposteur/i);
});

test("pas de bouton pour la partie d'un autre", async ({ page }) => {
  await open(page);
  await importPgn(page, '[White "Alba"]\n[Black "Berger"]\n\n1. e4 e5 2. Nf3 Nc6 *');
  await analyse(page);
  await expect(page.locator('#tally')).toBeVisible();
  await expect(page.locator('#share')).toBeHidden();
});

test('le bouton est sous le grade, dans les deux onglets, et reprend le focus', async ({ page }) => {
  await open(page);
  await expect(page.locator('#pickText')).toContainText('Etourdi'); // assez longue pour un grade
  await page.locator('#go').click();
  await expect(page.locator('#goText')).toContainText('/');
  await expect(page.locator('#share')).toHaveCount(0); // pas pendant l'analyse
  await expect(page.locator('#goText')).toHaveText('Refaire', { timeout: 90_000 });
  const share = page.getByRole('button', { name: /partager/i });
  await expect(share).toHaveCount(1);
  await expect(share).toHaveText('Partager ma partie');
  await expect(page.locator('#say .grade + .acts #share')).toBeVisible();
  await page.locator('#tabMoves').click();
  await expect(share).toBeVisible();
  await page.locator('#fun').uncheck();
  await expect(page.locator('#say .grade')).toHaveCount(0);
  await expect(share).toBeVisible();

  await share.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#card')).toBeVisible();
  await page.locator('#cardCancel').click();
  await expect(share).toBeFocused();
});

test("pas de bouton sur la partie d'exemple", async ({ page }) => {
  await open(page, '/', { user: null });
  await page.locator('#example').click();
  await expect(page.locator('#goText')).toHaveText('Refaire', { timeout: 90_000 });
  await expect(page.locator('#share')).toHaveCount(0);
});

for (const width of [360, 1360])
  test(`rejouer et partager tiennent ensemble en ${width} px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 360 ? 640 : 860 });
    await open(page);
    await pickGame(page, 'Berger');
    await analyse(page);
    const replay = await page.getByRole('button', { name: /^Rejouer m/ }).boundingBox(),
      share = await page.locator('#share').boundingBox(),
      say = await page.locator('#say').boundingBox();
    for (const b of [replay, share]) {
      expect(b.height).toBeGreaterThanOrEqual(40);
      expect(b.x).toBeGreaterThanOrEqual(say.x);
      expect(b.x + b.width).toBeLessThanOrEqual(say.x + say.width);
    }
    expect(replay.x + replay.width <= share.x || replay.y + replay.height <= share.y, 'chevauchement').toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({
        path: `test-results/captures/partager-${info.project.name}-${width}-${colorScheme}.png`,
        fullPage: true,
      });
    }
  });

// Cartes jointes aux captures : victoire, défaite, textes les plus longs, sans remarques.
const game = (white, black, result, moves) =>
  `[White "${white}"]\n[Black "${black}"]\n[WhiteElo "2790"]\n[BlackElo "2810"]\n[Result "${result}"]\n\n${moves} ${result}`;
const HANGING = '1. e4 e5 2. Nf3 Qg5 3. a3 a6 4. h3 h6 5. g3 b6 6. Nxg5 hxg5';
const OPERA =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';
const SHORT = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#';
for (const [name, pgn, settings] of [
  ['victoire', game('Testeur', 'Rapide', '1-0', OPERA), {}],
  ['defaite', game('Rapide', 'Testeur', '1-0', SHORT), {}],
  ['sans-faute', game('Testeur', 'Rapide', '1-0', SHORT), {}],
  ['textes-longs', game('Rapide', LONG_NAME, '1-0', HANGING), { user: LONG_NAME }],
  ['sans-remarques', game('Rapide', LONG_NAME, '1-0', HANGING), { user: LONG_NAME, fun: false }],
])
  test(`carte ${name} : aucun texte ne déborde`, async ({ page }, info) => {
    await spy(page);
    await open(page, '/', settings);
    await importPgn(page, pgn);
    await analyse(page);
    await openCard(page);
    const texts = await drawn(page);
    for (const d of texts) {
      expect(d.left, d.text).toBeGreaterThanOrEqual(0);
      expect(d.right, d.text).toBeLessThanOrEqual(1080);
    }
    expect(texts.map(d => d.text).join(' ')).not.toContain('Rapide');
    const png = await page.locator('#cardImg canvas').evaluate(c => c.toDataURL().split(',')[1]);
    await info.attach(`carte-${name}`, { body: Buffer.from(png, 'base64'), contentType: 'image/png' });
    if (info.project.name === 'ordinateur') {
      const { mkdir, writeFile } = await import('node:fs/promises');
      await mkdir('test-results/captures', { recursive: true });
      await writeFile(`test-results/captures/carte-${name}.png`, Buffer.from(png, 'base64'));
    }
    await page.screenshot({ path: `test-results/captures/${info.project.name}-apercu-${name}.png` });
  });
