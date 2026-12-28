import { analyse, expect, move, open, pickGame, test } from './helpers.js';

const TODAY = '2026-12-28',
  at = day => new Date(`${day}T10:00:00`);
// 3… Cf6?? permet Dxf7#. Une position sûre : g6 et De7 tiennent, a6 ou h6 perdent.
const SCHOLAR = { ucis: 'e2e4 e7e5 f1c4 b8c6 d1h5', played: 'g8f6', kind: 'blun' };
const seeded = (n, over = {}) => ({
  v: 1,
  gone: [],
  today: { day: '', n: 0 },
  items: Array.from({ length: n }, (_, i) => ({
    ...SCHOLAR,
    id: 'p' + i,
    games: [],
    added: '2026-12-20',
    step: 0,
    due: TODAY,
    done: false,
    ...over,
  })),
});
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('patzer.revisions')));
const wide = (page, text) => expect(page.locator('#wide')).toHaveText(text);
const succeed = async page => {
  await wide(page, 'Un indice');
  await move(page, 'g7', 'g6');
  await expect(page.locator('#say')).toContainText('Bien mieux');
};

test('après une analyse, rejouer sa faute sans toucher au calendrier, puis la revoir demain', async ({
  page,
}, info) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page);
  await pickGame(page, 'Berger');
  await analyse(page);
  await expect(page.locator('#toTrain .count')).toHaveCount(0); // rien à revoir le jour même
  await page.screenshot({ path: `test-results/captures/${info.project.name}-light-revision-bilan.png` });
  await page.getByRole('button', { name: /^Rejouer m/ }).click();
  await expect(page).toHaveURL(/revision\/#partie/);
  await expect(page.locator('#say')).toContainText('Tu as joué 3… Cf6 ici. Trouve mieux.');
  await expect(page.locator('#gauge')).toBeHidden();
  await expect(page.locator('#arrow path')).toHaveCount(0);

  const before = await stored(page);
  await move(page, 'a7', 'a6'); // premier échec : expliqué, sans donner le coup
  await wide(page, 'Réessayer');
  await expect(page.locator('#say')).toContainText('mat en 1');
  await expect(page.locator('#say')).not.toContainText('Il fallait');
  await expect(page.locator('#arrow path')).toHaveCount(0);
  await page.locator('#wide').click();
  await succeed(page);
  expect(await stored(page)).toEqual(before);

  await page.clock.setFixedTime(at('2026-12-29'));
  await page.goto('/');
  await expect(page.locator('#toTrain .count')).toContainText(String(before.items.length));
});

test('séance du jour : un échec, une réussite, le résultat et les dates', async ({ page }) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page, '/entrainement/', { revisions: seeded(2) });
  await expect(page.locator('#review')).toContainText("À revoir aujourd'hui : 2 positions");
  await page.getByRole('link', { name: 'Commencer la révision' }).click();
  await expect(page.locator('#progress')).toHaveText('Position 1 sur 2');
  await wide(page, 'Un indice');
  await move(page, 'a7', 'a6');
  await wide(page, 'Réessayer');
  await page.locator('#wide').click();
  await wide(page, 'Un indice');
  await move(page, 'h7', 'h6');
  await expect(page.locator('#say')).toContainText('Elle reviendra demain');
  await expect(page.locator('#arrow path')).toHaveCount(1);

  await page.reload(); // quitter en pleine séance garde la réponse
  await expect(page.locator('#progress')).toHaveText('Position 1 sur 1');
  await succeed(page);
  await wide(page, 'Voir le résultat');
  // Le bouton survolé reste lisible : texte et fond nettement différents.
  await page.locator('#wide').hover();
  const [ink, back] = await page.locator('#wide').evaluate(b => {
    const c = document.createElement('canvas').getContext('2d'),
      light = color => {
        c.fillStyle = color;
        c.fillRect(0, 0, 1, 1);
        const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
        return 0.3 * r + 0.6 * g + 0.1 * b;
      };
    return [light(getComputedStyle(b).color), light(getComputedStyle(b).backgroundColor)];
  });
  expect(Math.abs(ink - back)).toBeGreaterThan(120);
  await page.locator('#wide').click();
  await expect(page.locator('#say')).toContainText('1 sur 1');
  await expect(page.locator('#say')).toContainText('Prochaine révision demain.');
  await expect(page.locator('#toTrain .count')).toHaveCount(0);
  expect((await stored(page)).items.map(x => [x.step, x.due])).toEqual([
    [0, '2026-12-29'],
    [1, '2026-12-29'],
  ]);
});

test('un indice entoure la pièce, et la position compte comme ratée', async ({ page }) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page, '/revision/', { revisions: seeded(1, { step: 3 }) });
  await wide(page, 'Un indice');
  await page.locator('#wide').click();
  await expect(page.locator('#arrow circle')).toHaveCount(2);
  await move(page, 'g7', 'g6');
  await expect(page.locator('#say')).toContainText('avec un indice');
  const [x] = (await stored(page)).items;
  expect([x.step, x.due]).toEqual([0, '2026-12-29']);
});

test('oublier une position la retire pour de bon', async ({ page }) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page, '/revision/', { revisions: seeded(1) });
  await page.getByRole('button', { name: 'Oublier cette position' }).click();
  await expect(page.locator('#say')).toContainText("Rien à revoir aujourd'hui");
  expect(await stored(page)).toMatchObject({ items: [], gone: ['p0'] });
});

test("une faute à l'entraînement entre dans la liste", async ({ page }) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page, '/entrainement/', { user: null, train: { ucis: SCHOLAR.ucis.split(' '), color: 'b' } });
  await expect(page.locator('#say')).toContainText('Tu joueras les Noirs');
  await page.locator('#wide').click();
  await wide(page, 'Un indice');
  await move(page, 'g8', 'f6');
  await wide(page, 'Reprendre mon coup');
  expect((await stored(page)).items).toMatchObject([{ played: 'g8f6', due: '2026-12-29', step: 0 }]);
});

test('sans humour, la séance reste neutre', async ({ page }) => {
  await page.clock.setFixedTime(at(TODAY));
  await open(page, '/revision/', { fun: false, revisions: seeded(1) });
  await wide(page, 'Un indice');
  await move(page, 'a7', 'a6');
  await wide(page, 'Réessayer');
  await expect(page.locator('#say .pen')).toHaveCount(0);
});

test('stockage interdit : le site marche, sans révision', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('interdit');
      },
    });
  });
  await page.goto('/revision/');
  await expect(page.locator('#say')).toContainText("Rien à revoir aujourd'hui");
  await page.goto('/');
  await page.locator('#first').fill('Testeur'); // rien n'est retenu : c'est toujours un premier passage
  await page.locator('#enter').click();
  await expect(page.locator('#pickText')).toContainText('Etourdi');
  await page.locator('[name=lv][value=fast]').check({ force: true });
  await analyse(page);
  await expect(page.locator('#report')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'])
  test(`captures révision ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await page.clock.setFixedTime(at(TODAY));
    const shot = name =>
      page.screenshot({ path: `test-results/captures/${info.project.name}-${colorScheme}-revision-${name}.png` });
    await open(page, '/entrainement/', { revisions: seeded(3) });
    await expect(page.locator('#mine')).toContainText('française');
    await shot('menu');
    await page.goto('/revision/');
    await wide(page, 'Un indice');
    await shot('question');
    await move(page, 'a7', 'a6');
    await wide(page, 'Réessayer');
    await shot('echec');
    await page.locator('#wide').click();
    await succeed(page);
    await shot('reussite');
    for (let i = 0; i < 2; i++) {
      await page.locator('#wide').click();
      await succeed(page);
    }
    await page.locator('#wide').click();
    await expect(page.locator('#say')).toContainText('3 sur 3');
    await shot('fin');
  });

test('rien à revoir : le message tient dans son cadre et mène à une partie', async ({ page }) => {
  await open(page, '/revision/');
  await expect(page.locator('#say')).toContainText("Rien à revoir aujourd'hui");
  const [sheet, say] = await Promise.all(['.sheet', '#say'].map(s => page.locator(s).boundingBox()));
  expect(say.y).toBeGreaterThanOrEqual(sheet.y);
  expect(say.y + say.height).toBeLessThanOrEqual(sheet.y + sheet.height);
  await page.getByRole('link', { name: 'Analyser une partie' }).click();
  await expect(page.locator('#pickText')).toContainText('Etourdi');
});
