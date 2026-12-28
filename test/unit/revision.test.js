import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addFault,
  addGame,
  answer,
  dayOf,
  daysToNext,
  dueToday,
  faultsOf,
  forget,
  load,
  MAX,
  ofGame,
} from '../../public/js/revision.js';
import { parseMoves } from '../../public/js/pgn.js';

const DAY = '2026-12-28';
const fault = (id, loss = 10, kind = 'blun') => ({ id, ucis: 'e2e4', played: 'e7e5', kind, loss });
const ids = l => l.map(x => x.id).join('');
const filled = (n, over = {}) => ({
  ...load(null),
  items: Array.from({ length: n }, (_, i) => ({
    ...fault('p' + i),
    games: [],
    added: DAY,
    step: 0,
    due: DAY,
    done: false,
    ...over,
  })),
});

test("garde les 3 fautes les plus coûteuses du joueur, sans celles de l'adversaire", () => {
  const { moves, fens } = parseMoves('1. e4 e5 2. d4 d5 3. c4 c5 4. b4 b5 5. a4 a5');
  const k = ['blun', 'err', 'miss', 'blun', 'inacc', 'err', 'err', 'blun', 'err', 'miss'];
  const marks = [undefined, ...k.map((kind, i) => ({ k: kind, loss: 10 + i }))];
  const mine = faultsOf(moves, fens, marks, 'b');
  assert.deepEqual(
    mine.map(f => f.played),
    ['e7e5', 'd7d5', 'c7c5', 'b7b5', 'a7a5'],
  );
  assert.equal(mine[1].ucis, 'e2e4 e7e5 d2d4');
  const data = addGame(load(null), mine, 'g1', DAY);
  assert.deepEqual(
    data.items.map(x => x.played),
    ['a7a5', 'b7b5', 'c7c5'],
  );
  assert.equal(faultsOf(moves, fens, marks, 'w').length, 4); // l'imprécision n'entre pas
});
test('refaire la même analyse ne double rien et garde le calendrier', () => {
  let d = addGame(load(null), [fault('a', 9), fault('b', 8)], 'g1', DAY);
  d = answer(d, 'a', true, addDays(DAY, 1));
  const again = addGame(d, [fault('a', 9), fault('b', 8), fault('c', 7), fault('d', 6)], 'g1', addDays(DAY, 2));
  assert.equal(ids(again.items), 'abc'); // toujours 3 au plus pour cette partie
  assert.equal(again.items[0].step, 1);
});
test("la même faute dans une autre partie ou à l'entraînement repart à zéro", () => {
  const learnt = {
    ...load(null),
    items: [{ ...fault('a'), games: ['g1'], added: DAY, step: 5, due: DAY, done: true }],
  };
  for (const game of ['g2', null]) {
    const [x] = addFault(learnt, fault('a'), DAY, game).items;
    assert.deepEqual([x.step, x.due, x.done], [0, addDays(DAY, 1), false]);
  }
});
test("ajoutée aujourd'hui, proposée demain", () => {
  const d = addFault(load(null), fault('a'), DAY);
  assert.equal(dueToday(d, DAY).length, 0);
  assert.equal(dueToday(d, addDays(DAY, 1)).length, 1);
});
test('réussites : 1, 3, 7, 16, 35 jours, puis acquise ; un échec ramène à demain', () => {
  let d = filled(1),
    day = DAY;
  for (const wait of [1, 3, 7, 16, 35]) {
    d = answer(d, 'p0', true, day);
    assert.equal(d.items[0].due, addDays(day, wait));
    day = d.items[0].due;
  }
  const failed = answer(d, 'p0', false, day);
  assert.deepEqual([failed.items[0].step, failed.items[0].due], [0, addDays(day, 1)]);
  d = answer(d, 'p0', true, day);
  assert.equal(d.items[0].done, true);
  assert.equal(daysToNext(d, day), null);
});
test("12 positions dues : 5 aujourd'hui, 5 demain, même si la séance est coupée en deux", () => {
  let d = filled(12);
  assert.equal(dueToday(d, DAY).length, 5);
  for (const x of dueToday(d, DAY).slice(0, 2)) d = answer(d, x.id, true, DAY);
  assert.equal(dueToday(load(JSON.parse(JSON.stringify(d))), DAY).length, 3);
  for (const x of dueToday(d, DAY)) d = answer(d, x.id, true, DAY);
  assert.equal(dueToday(d, DAY).length, 0);
  assert.equal(daysToNext(d, DAY), 1);
  assert.equal(dueToday(d, addDays(DAY, 1)).length, 5);
});
test("les plus en retard passent d'abord", () => {
  const d = filled(3);
  d.items[2].due = addDays(DAY, -4);
  assert.equal(dueToday(d, DAY)[0].id, 'p2');
});
test("jours locaux, changements d'heure et fins de mois compris", () => {
  assert.equal(dayOf(new Date(2026, 11, 28, 23, 59)), '2026-12-28');
  assert.equal(dayOf(new Date(2026, 11, 29, 0, 0)), '2026-12-29');
  assert.equal(addDays('2026-03-28', 1), '2026-03-29'); // passage à l'heure d'été en Europe
  assert.equal(addDays('2026-10-25', 1), '2026-10-26'); // retour à l'heure d'hiver
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
test('oubliée, une position ne revient pas avec une nouvelle analyse', () => {
  let d = addGame(load(null), [fault('a')], 'g1', DAY);
  d = forget(d, 'a');
  assert.equal(addGame(d, [fault('a')], 'g1', DAY).items.length, 0);
  assert.equal(ofGame(d, 'g1').length, 0);
});
test('au-delà de 200, retire les acquises les plus anciennes, puis les plus anciennes', () => {
  const d = filled(MAX);
  d.items[0].added = addDays(DAY, -9);
  d.items[7] = { ...d.items[7], done: true, added: addDays(DAY, -1) };
  const one = addFault(d, fault('x'), DAY);
  assert.equal(one.items.length, MAX);
  assert.ok(!one.items.some(x => x.id === 'p7'));
  const two = addFault(one, fault('y'), DAY);
  assert.ok(!two.items.some(x => x.id === 'p0'));
  assert.ok(two.items.some(x => x.id === 'y'));
});
test('des données illisibles donnent une liste vide', () => {
  for (const raw of [null, 3, {}, { v: 9, items: [] }, { v: 1 }]) assert.deepEqual(load(raw).items, []);
});
