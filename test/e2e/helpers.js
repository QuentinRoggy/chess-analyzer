import { expect, test as base } from '@playwright/test';

/** `test` qui échoue si la page produit une erreur ou enfreint la politique de sécurité. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !/status of (404|429|502)/.test(m.text()) && errors.push(m.text()));
    await use(page);
    expect(errors, 'erreurs dans la console').toEqual([]);
  },
});
export { expect };

/** Ouvre une page avec des réglages déjà enregistrés. `user: null` : premier passage. */
export async function open(page, path = '/', { user = 'Testeur', ...settings } = {}) {
  await page.addInitScript(
    s => {
      if (sessionStorage.seeded) return; // ne pas écraser les choix faits pendant le test
      sessionStorage.seeded = 1;
      for (const [k, v] of Object.entries(s)) if (v !== null) localStorage.setItem('patzer.' + k, JSON.stringify(v));
    },
    { user, level: 'fast', ...settings },
  );
  await page.goto(path);
}
export async function pickGame(page, foe) {
  await page.locator('#pick').click();
  await page.locator('#games li', { hasText: foe }).click();
  await expect(page.locator('#pickText')).toContainText(foe);
}
export async function analyse(page) {
  await page.locator('#go').click();
  await expect(page.locator('#goText')).toHaveText('Refaire', { timeout: 90_000 });
}
const center = async (page, square) => {
  const box = await page.locator('#board').boundingBox(),
    flipped = (await page.locator('#squares span').first().textContent()) === '1';
  let x = square.charCodeAt(0) - 97,
    y = 8 - square[1];
  if (flipped) [x, y] = [7 - x, 7 - y];
  return [box.x + ((x + 0.5) * box.width) / 8, box.y + ((y + 0.5) * box.height) / 8];
};
/** Joue un coup : au doigt sur téléphone, en glissant à la souris sur ordinateur. */
export async function move(page, from, to) {
  await page.locator('#board').scrollIntoViewIfNeeded();
  if (await page.evaluate(() => matchMedia('(pointer:coarse)').matches)) {
    await page.touchscreen.tap(...(await center(page, from)));
    await page.touchscreen.tap(...(await center(page, to)));
    return;
  }
  await page.mouse.move(...(await center(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await center(page, to)), { steps: 4 });
  await page.mouse.up();
}
/** Cases occupées, pour comparer deux positions. */
export const pieces = page =>
  page.locator('#pieces svg').evaluateAll(l =>
    l
      .map(s => s.dataset.sq)
      .sort()
      .join(' '),
  );
