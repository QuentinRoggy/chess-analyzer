import { expect, move, open, pickGame, test } from './helpers.js';

/** Remplace l'audio par un compteur : `sounds()` rend la liste des sons partis, puis la vide. */
async function listen(page) {
  await page.addInitScript(() => {
    window.played = [];
    window.contexts = 0;
    window.AudioContext = class {
      sampleRate = 1000; // un échantillon par milliseconde : la durée dit quel son c'est
      state = 'suspended';
      constructor() {
        window.contexts++;
      }
      async resume() {
        this.state = 'running';
      }
      createBuffer = (_, length) => ({ length, copyToChannel() {} });
      createBufferSource = () => ({
        connect() {},
        start() {
          window.played.push({ 80: 'coup', 120: 'prise', 190: 'faute' }[this.buffer.length]);
        },
      });
    };
  });
  return () => page.evaluate(() => window.played.splice(0));
}
const pause = page => page.waitForTimeout(90); // au-delà des 60 ms entre deux sons
const loaded = page => expect(page.locator('#pickText')).toContainText('Etourdi');

test('au premier passage, le site est silencieux', async ({ page }) => {
  const sounds = await listen(page);
  await open(page);
  await loaded(page);
  await expect(page.locator('#sound')).not.toBeChecked();
  await page.locator('[data-go=next]').click();
  await page.goto('/entrainement/');
  await expect(page.locator('#sound')).not.toBeChecked();
  await move(page, 'e2', 'e4');
  expect(await sounds()).toEqual([]);
  expect(await page.evaluate(() => window.contexts)).toBe(0);
});

test('un son par coup, aucun pour le reste, et le réglage se retient', async ({ page }) => {
  const sounds = await listen(page);
  await open(page);
  await loaded(page);
  expect(await page.evaluate(() => window.contexts)).toBe(0); // rien avant un geste
  await page.locator('#sound').check();
  const next = page.locator('[data-go=next]');
  const got = [];
  // 1. d4 d5 2. c4 dxc4 : trois coups, puis une prise.
  for (let i = 0; i < 4; i++) {
    await next.click();
    await pause(page);
    got.push(...(await sounds()));
  }
  expect(got).toEqual(['coup', 'coup', 'coup', 'prise']);
  await page.locator('[data-go=prev]').click();
  await pause(page);
  expect(await sounds()).toEqual(['prise']);

  await page.locator('[data-go=flip]').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Home');
  await pickGame(page, 'Alba');
  await pause(page);
  expect(await sounds()).toEqual([]);

  await move(page, 'e2', 'e4'); // une variante, glissée à la souris ou jouée au doigt
  await pause(page);
  expect(await sounds()).toEqual(['coup']);
  expect(await page.evaluate(() => window.contexts)).toBe(1);

  for (const path of ['/entrainement/', '/revision/', '/']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.getElementById('sound').checked)).toBe(true);
  }
});

test('parcourir vite dix coups ne superpose pas dix sons', async ({ page }) => {
  const sounds = await listen(page);
  await open(page, '/', { sound: true });
  await loaded(page);
  await page.locator('[data-go=next]').click();
  await pause(page);
  await sounds();
  const ms = await page.evaluate(() => {
    const t = performance.now();
    for (let i = 0; i < 10; i++)
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    return performance.now() - t;
  });
  await expect(page.locator('#moves button.on')).toHaveAttribute('data-i', '11');
  const n = (await sounds()).length;
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThanOrEqual(1 + Math.floor(ms / 60));
});

test("entraînement : mon coup, celui de l'adversaire et une faute s'entendent", async ({ page }) => {
  const sounds = await listen(page);
  await open(page, '/entrainement/', { user: null, sound: true, foe: 'best' });
  await page.locator('#classics button', { hasText: 'Défense française' }).click();
  await page.locator('[data-go=flip]').click();
  await pause(page);
  expect(await sounds()).toEqual([]); // choisir une position ou retourner l'échiquier : rien

  await page.getByRole('button', { name: 'Effacer' }).click();
  for (const [a, b] of [
    ['e2', 'e4'],
    ['e7', 'e5'],
    ['d1', 'h5'],
    ['b8', 'c6'],
    ['f1', 'c4'],
  ])
    await move(page, a, b);
  await page.locator('[name=color][value=b]').check({ force: true });
  await pause(page);
  await sounds();
  await page.locator('#wide').click();
  await expect(page.locator('#wide')).toHaveText('Un indice');
  expect(await sounds()).toEqual([]);
  await move(page, 'g8', 'f6'); // laisse Dxf7#
  await expect(page.locator('#wide')).toHaveText('Reprendre mon coup');
  expect(await sounds()).toEqual(['coup', 'faute']);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(page.locator('#say')).toContainText('Échec et mat');
  expect(await sounds()).toEqual(['prise']);
});

for (const [name, audio] of [
  ['absent', () => delete window.AudioContext],
  [
    'refusé',
    () =>
      (window.AudioContext = class {
        constructor() {
          throw new Error('refusé');
        }
      }),
  ],
  [
    'bloqué',
    () =>
      (window.AudioContext = class {
        state = 'suspended';
        resume = () => Promise.reject(new Error('bloqué'));
      }),
  ],
])
  test(`audio ${name} : aucune erreur, les coups se jouent`, async ({ page }) => {
    await page.addInitScript(audio);
    await open(page, '/', { sound: true });
    await loaded(page);
    await page.locator('[data-go=next]').click();
    await pause(page);
    await page.locator('[data-go=next]').click();
    await expect(page.locator('#moves button.on')).toHaveAttribute('data-i', '2');
  });

test("avec le vrai audio du navigateur, le premier coup s'entend", async ({ page }) => {
  await page.addInitScript(() => {
    const { start } = AudioBufferSourceNode.prototype;
    window.started = [];
    AudioBufferSourceNode.prototype.start = function (...a) {
      window.started.push({ ms: Math.round(this.buffer.duration * 1000), state: this.context.state });
      return start.apply(this, a);
    };
  });
  await open(page, '/', { sound: true });
  await loaded(page);
  await page.locator('[data-go=next]').click();
  await expect.poll(() => page.evaluate(() => window.started)).toEqual([{ ms: 80, state: 'running' }]);
});
