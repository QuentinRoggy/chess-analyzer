import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extend, gameOver, newLine } from '../../public/js/variation.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sans = l => l.moves.map(m => m.san).join(' ');
test('une variante prévue commence au début et ignore la fin illégale', () => {
  const l = newLine(START, ['e2e4', 'e7e5', 'e2e4']);
  assert.equal(sans(l), 'e4 e5');
  assert.equal(l.at, 0);
});
test('rejouer le coup prévu garde la suite, un autre coup la remplace', () => {
  const l = newLine(START, ['e2e4', 'e7e5', 'g1f3']);
  l.evals = ['a', 'b', 'c', 'd'];
  extend(l, 'e2e4');
  assert.equal(sans(l), 'e4 e5 Nf3');
  extend(l, 'c7c5');
  assert.equal(sans(l), 'e4 c5');
  assert.deepEqual(l.evals, ['a', 'b']);
  assert.equal(l.fens.length, 3);
});
test('un coup illégal ne change rien', () => {
  const l = newLine(START);
  assert.equal(extend(l, 'e2e5'), null);
  assert.equal(l.at, 0);
});
test('promotion et fin de partie', () => {
  const l = newLine('7k/P7/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(extend(l, 'a7a8q').san, 'a8=Q+');
  assert.equal(gameOver('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), 'mate');
  assert.equal(gameOver(START), null);
});
