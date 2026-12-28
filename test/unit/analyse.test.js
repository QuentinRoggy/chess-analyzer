import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPgn, parseMoves, splitPgn } from '../../public/js/pgn.js';
import { estimateRating, isSacrifice, judge } from '../../public/js/judge.js';
import { Chess } from '../../public/vendor/chess-1.4.0.js';

const sans = pgn =>
  parseMoves(pgn)
    .moves.map(m => m.san)
    .join(' ');

test('lit la notation anglaise, avec horloges, variantes et annotations', () => {
  assert.equal(
    sans('[White "A"]\n\n1. e4 {[%clk 0:03:00]} 1... e5 (1... c5 2. Nf3) 2. Nf3! $1 Nc6 1-0'),
    'e4 e5 Nf3 Nc6',
  );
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
  const l = splitPgn(
    '[White "A"]\n[Result "1-0"]\n\n1. e4 1-0\n\n[White "B"]\n[Site "javascript:alert(1)"]\n\n1. d4 *',
  );
  assert.deepEqual(
    l.map(g => [g.white.name, g.result, g.url]),
    [
      ['A', '1-0', ''],
      ['B', '*', ''],
    ],
  );
  assert.equal(fromPgn('1. e4 1/2-1/2').result, '1/2-1/2');
});

const at = (pgn, before, after) => {
  const g = parseMoves(pgn),
    n = g.moves.length;
  return judge(g.moves[n - 1], g.fens[n - 1], before, after);
};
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

const from = (fen, san, before, after, extra) => {
  const c = new Chess(fen),
    m = c.move(san);
  return judge(m, fen, before, after, extra).k;
};
test('brillant : un vrai sacrifice, mais pas un échange ni une pièce gratuite', () => {
  // Partie de l'Opéra : 16. Db8+!! offre la dame.
  const opera = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
  assert.equal(from(opera, 'Qb8+', { mate: 2, pv: ['b3b8'], alt: { cp: 300 } }, { mate: 1 }), 'brill');
  assert.equal(from(opera, 'Qb8+', { mate: 2, pv: ['b3b8'], alt: { mate: 3 } }, { mate: 1 }), 'best');
  assert.equal(isSacrifice(new Chess(opera).move('Qxe6+'), opera), false);
  assert.equal(isSacrifice(new Chess().move('e4'), new Chess().fen()), false);
});
test("très bon : seul bon coup, sauf si c'est une simple reprise", () => {
  const g = parseMoves('1. e4 d5 2. exd5 Qxd5'),
    i = 3,
    ev = { cp: 20, pv: ['d8d5'], alt: { cp: 300 } };
  assert.equal(judge(g.moves[i], g.fens[i], ev, { cp: 20 }, { last: g.moves[i - 1] }).k, 'best');
  assert.equal(from(g.fens[4], 'Nc3', { cp: 40, pv: ['b1c3'], alt: { cp: -150 } }, { cp: 40 }), 'top');
});
test("occasion manquée : la faute adverse n'est pas punie", () => {
  const g = parseMoves('1. e4 e5 2. Nf3 f6 3. d3'),
    i = 4;
  const k = extra => judge(g.moves[i], g.fens[i], { cp: 250, pv: ['f3e5'] }, { cp: 20 }, extra).k;
  assert.equal(k({ last: g.moves[3], beforeLast: { cp: 30 } }), 'miss');
  assert.equal(k({ last: g.moves[3], beforeLast: { cp: 240 } }), 'err');
});
test('théorie, sauf pour une vraie faute', () => {
  const s = new Chess().fen();
  assert.equal(from(s, 'e4', { cp: 30, pv: ['e2e4'] }, { cp: 30 }, { book: true }), 'book');
  assert.equal(from(s, 'g4', { cp: 30, pv: ['e2e4'] }, { cp: -150 }, { book: true }), 'err');
});
test('niveau estimé : baisse avec les fautes, se tait si la partie est trop courte', () => {
  const ms = (n, loss) => Array.from({ length: n }, () => ({ open: true, loss }));
  assert.equal(estimateRating(ms(2, 1), 1000), null);
  assert.equal(estimateRating(ms(7, 1), 0), null);
  assert.ok(estimateRating(ms(30, 1), 1000) > estimateRating(ms(30, 6), 1000));
  assert.ok(estimateRating(ms(5, 0), 800) < estimateRating(ms(40, 0), 800));
});
test("mater n'est jamais une occasion manquée, même par un autre chemin", () => {
  const g = parseMoves('1. f3 e5 2. g4 Qh4#');
  assert.equal(judge(g.moves[3], g.fens[3], { mate: -1, pv: ['a7a6'] }, { over: 'mate', pv: [] }).k, 'best');
});
