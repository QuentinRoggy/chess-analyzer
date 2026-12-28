import { test } from 'node:test';
import assert from 'node:assert/strict';
import { key, pickWeighted, readRepertoire } from '../../public/js/repertoire.js';
import { materialSwing, replay, whyBad } from '../../public/js/explain.js';
import { parseMoves } from '../../public/js/pgn.js';

const game = (white, black, result, pgn) => ({ white: { name: white }, black: { name: black }, result, pgn });
const naming = fens => ({ name: fens.length > 2 ? 'Française' : '' });
test('répertoire : ne retient que les réponses des adversaires', () => {
  const r = readRepertoire(
    [
      game('A', 'Moi', '0-1', '1. e4 e6 2. d4 d5 0-1'),
      game('B', 'moi', '1-0', '1. e4 e6 2. Nf3 d5 1-0'),
      game('C', 'D', '1-0', '1. c4 e5 1-0'),
      game('Moi', 'E', '1-0', '1. xx'),
    ],
    'Moi',
    naming,
  );
  const { fens } = parseMoves('1. e4 e6');
  assert.deepEqual(r.replies.get(key(fens[2])), { d2d4: 1, g1f3: 1 });
  assert.equal(r.replies.get(key(fens[1])), undefined);
  assert.equal(r.replies.get(key(fens[0])).c2c4, undefined);
  assert.deepEqual(r.openings, [{ name: 'Française', color: 'b', games: 2, won: 1, ucis: ['e2e4', 'e7e6'] }]);
});
test("l'adversaire varie : un coup déjà vu sort moins souvent", () => {
  const o = [
    { uci: 'a', w: 1 },
    { uci: 'b', w: 1 },
  ];
  assert.equal(
    pickWeighted(o, {}, () => 0.4),
    'a',
  );
  assert.equal(
    pickWeighted(o, { a: 1 }, () => 0.4),
    'b',
  );
  assert.equal(
    pickWeighted(o, {}, () => 1),
    'b',
  );
});
test("explique une perte de matériel, sans conclure au milieu d'un échange", () => {
  const { moves, fens } = parseMoves('1. e4 e5 2. Qh5 Nc6 3. Qxe5+');
  const pv = ['c6e5', 'b1c3'];
  assert.equal(materialSwing(replay(fens[5], pv), 'w'), -9);
  assert.equal(materialSwing(replay(fens[5], ['c6e5']), 'w'), null);
  const say = (pv, k = 'blun') => whyBad(moves[4], fens[5], { k }, { pv: [] }, { cp: -800, pv }, s => s)[0];
  assert.match(say(pv), /te coûte/);
  assert.match(say(['f8e7']), /meilleure réponse est Be7/);
});
