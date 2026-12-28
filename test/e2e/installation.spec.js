import { expect, open, test } from './helpers.js';

const PAGES = ['/', '/entrainement/', '/revision/'];

test('le manifeste est accepté par le navigateur et la politique de sécurité', async ({ page }) => {
  for (const path of PAGES) {
    await open(page, path);
    const cdp = await page.context().newCDPSession(page),
      { url, data, errors } = await cdp.send('Page.getAppManifest');
    expect(new URL(url).pathname).toBe('/manifest.webmanifest');
    expect(errors).toEqual([]);
    expect(JSON.parse(data)).toMatchObject({
      name: 'Patzer',
      lang: 'fr',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    });
  }
});

test('les icônes ont la taille annoncée, et le roi tient dans la zone sûre', async ({ page, request }) => {
  await open(page);
  const manifest = await (await request.get('/manifest.webmanifest')).json(),
    apple = await page.locator('link[rel=apple-touch-icon]').evaluate(l => new URL(l.href).pathname),
    icons = [...manifest.icons, { src: apple, sizes: '180x180', purpose: 'apple' }];
  expect(icons.map(i => `${i.purpose} ${i.sizes}`)).toEqual([
    'any 192x192',
    'any 512x512',
    'maskable 512x512',
    'apple 180x180',
  ]);
  for (const { src, sizes, purpose } of icons) {
    const seen = await page.evaluate(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const { naturalWidth: w, naturalHeight: h } = img,
        ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, w, h),
        bg = data.slice((w / 2) * 4, (w / 2) * 4 + 3); // haut de l'image, au milieu : le fond
      let far = 0,
        opaque = true;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 255) opaque = false;
        else if (bg.some((c, j) => Math.abs(c - data[i + j]) > 8))
          far = Math.max(far, Math.hypot(((i / 4) % w) - w / 2, Math.floor(i / 4 / w) - h / 2) / w);
      }
      return { size: `${w}x${h}`, far, opaque };
    }, src);
    expect(seen.size).toBe(sizes);
    expect(seen.far, 'le roi est dessiné').toBeGreaterThan(0.2);
    if (purpose === 'maskable') expect(seen.far, 'zone sûre').toBeLessThan(0.4);
    if (purpose !== 'any') expect(seen.opaque, 'sans transparence').toBe(true);
  }
});

test("la barre d'état prend la couleur du fond, en clair et en sombre", async ({ page }) => {
  for (const path of PAGES)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await open(page, path);
      const [bar, background] = await page.evaluate(() => {
        const rgb = color => {
          const e = document.body.appendChild(document.createElement('i'));
          e.style.color = color;
          const c = getComputedStyle(e).color;
          e.remove();
          return c;
        };
        const meta = [...document.querySelectorAll('meta[name=theme-color]')].find(m => matchMedia(m.media).matches);
        return [rgb(meta.content), getComputedStyle(document.body).backgroundColor];
      });
      expect(bar).toBe(background);
    }
});

test("rien n'est caché sous l'encoche ni sous la barre du bas", async ({ page }, info) => {
  const cdp = await page.context().newCDPSession(page),
    item = { id: 'p', ucis: 'e2e4 e7e5', played: 'a2a3', kind: 'err', games: [], added: '2026-01-01' },
    revisions = { v: 1, items: [{ ...item, step: 0, due: '2026-01-01', done: false }] };
  for (const [width, height, insets] of [
    [390, 844, { top: 47, bottom: 34, left: 0, right: 0 }],
    [844, 390, { top: 0, bottom: 21, left: 47, right: 47 }],
    [1024, 768, { top: 24, bottom: 20, left: 0, right: 0 }],
  ]) {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
    for (const path of [...PAGES, 'accueil']) {
      // Au tour suivant, `seeded` effacé : les réglages reviennent.
      if (path === 'accueil') await page.evaluate(() => localStorage.clear());
      else await page.evaluate(() => sessionStorage.clear()).catch(() => {});
      await open(page, path === 'accueil' ? '/' : path, { revisions });
      await expect(page.locator('#pieces svg')).not.toHaveCount(0);
      const boxes = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('h1, a, button, input, #board, .legal p')]
            .filter(e => e.checkVisibility() && !e.closest('#games, #moves, #setup, #report'))
            .map(e => ({ name: e.id || e.textContent.trim().slice(0, 30), box: e.getBoundingClientRect().toJSON() })),
        );
      const where = `${path} en ${width} × ${height}`;
      for (const { name, box } of await boxes()) {
        expect(box.top, `${name}, haut, ${where}`).toBeGreaterThanOrEqual(insets.top);
        expect(box.left, `${name}, gauche, ${where}`).toBeGreaterThanOrEqual(insets.left);
        expect(box.right, `${name}, droite, ${where}`).toBeLessThanOrEqual(width - insets.right);
      }
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      for (const { name, box } of await boxes())
        expect(Math.round(box.bottom), `${name}, bas, ${where}`).toBeLessThanOrEqual(height - insets.bottom);
      if (width === 390 && path === '/')
        await page.screenshot({ path: `test-results/captures/encoche-${info.project.name}.png` });
    }
  }
});

test("installé : les pages restent dans l'application, chess.com s'ouvre à part", async ({ page }) => {
  await open(page);
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  await expect(page.locator('#link')).toHaveAttribute('target', '_blank');
  await page.locator('.modes a', { hasText: 'Entraînement' }).click();
  await expect(page).toHaveURL(/\/entrainement\/$/);
  await page.locator('.modes a', { hasText: 'Mes parties' }).click();
  await expect(page).toHaveURL(/8081\/$/);
});
