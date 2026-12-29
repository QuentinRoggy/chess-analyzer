import assert from 'node:assert/strict';
import { test } from 'node:test';
import { render } from '../../public/js/sound.js';

const peak = a => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const RATES = [44100, 48000];

for (const kind of ['move', 'capture', 'fault'])
  test(`son « ${kind} » : moins de 200 ms, sans craquement`, () => {
    for (const rate of RATES) {
      const a = render(kind, rate),
        ms = n => Math.round((n / 1000) * rate);
      assert.ok(a.length / rate < 0.2, 'durée');
      assert.ok(a.every(Number.isFinite));
      assert.equal(Math.abs(a[0]), 0);
      assert.ok(Math.abs(a.at(-1)) < 1e-6);
      // Montée et descente progressives, et aucun saut entre deux échantillons.
      assert.ok(peak(a.slice(0, ms(0.5))) < peak(a) * 0.2, 'attaque');
      assert.ok(peak(a.slice(-ms(1))) < peak(a) * 0.05, 'extinction');
      const jump = peak(a.slice(1).map((x, i) => x - a[i]));
      assert.ok(jump < peak(a) * 0.25, `saut de ${jump}`);
    }
  });
test("une prise est plus forte qu'un déplacement, et une faute plus grave", () => {
  const [move, capture, fault] = ['move', 'capture', 'fault'].map(k => render(k, 48000));
  assert.ok(peak(capture) > peak(move) * 1.3);
  assert.ok(peak(capture) <= 1);
  // Passages par zéro à la seconde, une fois le souffle éteint : la hauteur du son.
  const pitch = a => {
    const b = a.slice(1500, 3400);
    return b.filter((x, i) => i && x > 0 !== b[i - 1] > 0).length;
  };
  assert.ok(pitch(fault) < pitch(move));
});
