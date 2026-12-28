import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoves } from '../../public/js/pgn.js';
import { averageTime, hasteText, moveTimes, readClock, timeText } from '../../public/js/clock.js';

const times = (control, text) => parseMoves(`${control ? `[TimeControl "${control}"]\n\n` : ''}${text}`).times;

test("lit l'horloge, dixièmes compris", () => {
  assert.equal(readClock('{[%clk 0:02:58.9]}'), 178900);
  assert.equal(readClock('{bien joué [%eval 0.3] [%clk 1:00:05]}'), 3605000);
  assert.equal(readClock('{sans horloge}'), null);
});
test("temps d'un coup : horloge précédente − horloge + incrément", () => {
  const pgn =
    '1. e4 {[%clk 0:02:50]} 1... e5 {[%clk 0:03:01.9]} 2. Nf3 {[%clk 0:02:48]} 2... Nc6 {[%clk 0:02:58.9]} 1-0';
  assert.deepEqual(times('180+2', pgn), [12000, 100, 4000, 5000]);
  assert.deepEqual(times('180', '1. e4 {[%clk 0:02:59]} e5 {[%clk 0:02:57]}'), [1000, 3000]);
});
test("les horloges d'une variante sont ignorées", () => {
  const pgn = '1. e4 {[%clk 0:02:59]} (1. d4 {[%clk 0:01:00]} d5) 1... e5 {[%clk 0:02:58]} 2. Nf3 {[%clk 0:02:57]}';
  assert.deepEqual(times('180', pgn), [1000, 2000, 2000]);
});
test('sans horloge, sans cadence ou en différé : aucun temps', () => {
  const none = [null, null],
    clocks = '1. e4 {[%clk 0:02:59]} e5 {[%clk 0:02:57]}';
  assert.deepEqual(times('180+2', '1. e4 e5'), none);
  for (const control of ['', '-', '1/86400', '40/7200:3600']) assert.deepEqual(times(control, clocks), none);
  assert.equal(averageTime(none), null);
});
test('un temps négatif ou une horloge absente ne fait ignorer que les coups concernés', () => {
  const s = 1000;
  assert.deepEqual(moveTimes('180', [170 * s, 170 * s, 175 * s, 160 * s, 171 * s], 5), [
    10 * s,
    10 * s,
    null,
    10 * s,
    4 * s,
  ]);
  assert.deepEqual(moveTimes('180', [170 * s, null, undefined, null, 150 * s, null, 149 * s], 7), [
    10 * s,
    null,
    null,
    null,
    null,
    null,
    s,
  ]);
  assert.equal(averageTime([10 * s, null, 4 * s]), 7 * s);
});
test('affiche les durées', () => {
  assert.deepEqual([0, 4400, 59400, 59600, 65000, 80000].map(timeText), [
    '0 s',
    '4 s',
    '59 s',
    '1 min 00',
    '1 min 05',
    '1 min 20',
  ]);
});
test('phrase du résumé : au moins 3 fautes, dont 60 % en moins de 5 secondes', () => {
  const f = 4000,
    slow = 5000;
  assert.equal(hasteText([f, f, f, slow]), '3 de tes 4 fautes ont été jouées en moins de 5 secondes.');
  assert.match(hasteText([f, f, f, slow, slow]), /^3 de tes 5 /);
  assert.match(hasteText([f, f, f]), /^Tes 3 fautes/);
  assert.equal(hasteText([f, f]), null);
  assert.equal(hasteText([f, f, slow, slow]), null);
  assert.equal(hasteText([f, f, null, null]), null);
  assert.equal(hasteText([]), null);
});
