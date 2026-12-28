import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPgn, parseMoves, splitPgn } from '../public/js/pgn.js';
import { judge } from '../public/js/judge.js';

const sans = pgn => parseMoves(pgn).moves.map(m => m.san).join(' ');

test('lit la notation anglaise, avec horloges, variantes et annotations', () => {
  assert.equal(sans('[White "A"]\n\n1. e4 {[%clk 0:03:00]} 1... e5 (1... c5 2. Nf3) 2. Nf3! $1 Nc6 1-0'), 'e4 e5 Nf3 Nc6');
});
test('lit la notation française', () => {
  assert.equal(sans('1. e4 e5 2. Cf3 Cc6 3. Fb5 a6 4. 0-0'), 'e4 e5 Nf3 Nc6 Bb5 a6 O-O');
});
test('signale le coup illégal et son numéro', () => {
  assert.throws(() => parseMoves('1. e4 e5 2. Nf6'), /Nf6.*n° 2/);
  assert.throws(() => parseMoves(''), /Aucun coup/);
});
test('reconnaît le mat et le pat', () => {
  assert.equal(parseMoves('1. f3 e5 2. g4 Qh4#').over, 'mate');
  assert.equal(parseMoves('1. e4').over, null);
});
test('sépare plusieurs parties et lit les en-têtes', () => {
  const l = splitPgn('[White "A"]\n[Result "1-0"]\n\n1. e4 1-0\n\n[White "B"]\n[Site "javascript:alert(1)"]\n\n1. d4 *');
  assert.deepEqual(l.map(g => [g.white.name, g.result, g.url]), [['A', '1-0', ''], ['B', '*', '']]);
  assert.equal(fromPgn('1. e4 1/2-1/2').result, '1/2-1/2');
});

const at = (pgn, before, after) => { const g = parseMoves(pgn), n = g.moves.length; return judge(g.moves[n - 1], g.fens[n - 1], before, after); };
test('classe les coups', () => {
  assert.equal(at('1. e4', { cp: 30, pv: ['e2e4'] }, { cp: 30 }).k, 'best');
  assert.equal(at('1. e4', { cp: 30, pv: ['d2d4'] }, { cp: 25 }).k, 'great');
  assert.equal(at('1. f3', { cp: 30, pv: ['e2e4'] }, { cp: -700 }).k, 'blun');
  assert.equal(at('1. e4 e5', { cp: 30, pv: ['c7c5'] }, { cp: 900 }).k, 'blun');
});
test('un coup faible compte aussi quand la partie est déjà perdue', () => {
  assert.notEqual(at('1. e4 e5', { cp: 800, pv: ['c7c5'] }, { cp: 1100 }).k, 'great');
});
test('signale les mats manqués, pas un mat simplement équivalent', () => {
  assert.equal(at('1. e4', { mate: 1, pv: ['d2d4'] }, { mate: 1 }).k, 'miss');
  assert.equal(at('1. e4', { mate: 3, pv: ['d2d4'] }, { cp: 900 }).k, 'miss');
  assert.equal(at('1. e4', { mate: 3, pv: ['d2d4'] }, { mate: 3 }).k, 'great');
});
