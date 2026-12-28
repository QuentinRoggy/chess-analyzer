import { analyse, expect, open, test } from './helpers.js';

const SIZES = [
  [360, 640],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1360, 860],
];
for (const path of ['/', '/entrainement/', '/revision/'])
  for (const [width, height] of SIZES)
    test(`${path} tient en ${width} × ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // Une position à revoir : la page de révision a besoin d'un échiquier à montrer.
      const item = {
        id: 'p',
        ucis: 'e2e4 e7e5',
        played: 'a2a3',
        kind: 'err',
        games: [],
        added: '2026-01-01',
        step: 0,
        due: '2026-01-01',
        done: false,
      };
      await open(page, path, { revisions: { v: 1, items: [item] } });
      await expect(page.locator('#pieces svg')).toHaveCount(32);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        'débordement',
      ).toBeLessThanOrEqual(0);
      // En portrait et sur ordinateur, l'échiquier entier est visible sans défiler.
      const b = await page.locator('#board').boundingBox();
      if (height > 500) expect(b.y + b.height).toBeLessThanOrEqual(height);
    });

for (const [width, height] of SIZES)
  test(`l'accueil tient en ${width} × ${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await open(page, '/', { user: null });
    await expect(page.locator('#pieces svg')).not.toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      'débordement',
    ).toBeLessThanOrEqual(0);
    await expect(page.locator('.hello h2')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#first')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#enter')).toBeInViewport({ ratio: 1 });
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({
        path: `test-results/captures/accueil-${info.project.name}-${width}-${colorScheme}.png`,
        fullPage: true,
      });
    }
  });

test('sur ordinateur, le tableau du bilan est visible sans défiler', async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await open(page);
  await analyse(page);
  await expect(page.locator('#tally')).toContainText('Temps moyen par coup');
  const height = id => page.locator(id).evaluate(e => e.offsetHeight);
  expect(await height('#tally')).toBeLessThanOrEqual(await height('#report'));
});

// Captures jointes à chaque exécution, pour relire l'apparence dans la pull request.
for (const colorScheme of ['light', 'dark'])
  test(`captures ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    const shot = async name =>
      page.screenshot({
        path: `test-results/captures/${info.project.name}-${colorScheme}-${name}.png`,
        fullPage: true,
      });
    await open(page);
    await analyse(page);
    await shot('bilan');
    await page.locator('#fault').click();
    await shot('faute');
    await page.goto('/entrainement/');
    await expect(page.locator('#mine')).toContainText('française');
    await shot('entrainement');
  });
