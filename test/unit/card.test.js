import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoves } from '../../public/js/pgn.js';
import { cardOf, worstFault } from '../../public/js/card.js';

const kinds = (...list) => [undefined, ...list.map(([k, loss = 0]) => ({ k, loss, acc: 100 - loss }))];
const FAULTY = kinds(['book'], ['book'], ['best'], ['blun', 50], ['err', 12], ['inacc', 6], ['best'], ['err', 15]);
const CLEAN = kinds(...Array(8).fill(['best']));
const LONG = '1. e4 e5 2. Nf3 Qg5 3. a3 a6 4. h3 h6 5. Nxg5 hxg5';
function card(options = {}) {
  const {
    pgn = '1. e4 e5 2. Nf3 Qg5 3. a3 a6 4. h3 h6',
    result = '1-0',
    foe = { name: 'Secret', rating: 790 },
  } = options;
  const game = { ...parseMoves(pgn), result, white: foe, black: { name: 'Testeur', rating: 810 } };
  return cardOf({
    game,
    marks: FAULTY,
    evals: game.fens.map((_, i) => ({ pv: ['a7a' + ((i % 2) + 5)] })),
    color: 'b',
    named: true,
    fun: true,
    title: i => `coup ${i}`,
    remark: i => `remarque ${i}`,
    ...options,
  });
}

test('pire faute : la plus coûteuse du joueur, jamais celle de son adversaire', () => {
  const { moves } = parseMoves(LONG);
  assert.equal(worstFault(moves, FAULTY, 'b'), 4);
  assert.equal(worstFault(moves, FAULTY, 'w'), 5);
  assert.equal(worstFault(moves, CLEAN, 'b'), 0);
});
test('la carte montre la position après la pire faute, avec le meilleur coup', () => {
  const c = card();
  assert.equal(c.move.san, 'Qg5');
  assert.equal(c.fen, parseMoves('1. e4 e5 2. Nf3 Qg5').fens[4]);
  assert.deepEqual([c.kind, c.best, c.caption, c.remark, c.flip], ['blun', 'a7a6', 'coup 4', 'remarque 4', true]);
});
test('sans faute : position finale et grade', () => {
  const c = card({ marks: kinds(...Array(10).fill(['best'])), pgn: LONG });
  assert.deepEqual([c.move.san, c.kind, c.best, c.caption, c.remark], ['hxg5', null, null, 'Position finale', '']);
  assert.equal(c.grade[0], 'Imposteur');
});
test("le nom de l'adversaire n'apparaît nulle part", () => {
  for (const fun of [true, false])
    for (const named of [true, false]) assert.doesNotMatch(JSON.stringify(card({ fun, named })), /Secret/);
  assert.equal(card().result, 'Défaite contre un adversaire à 790');
  assert.equal(card({ foe: { name: 'Secret' } }).result, 'Défaite contre un adversaire');
});
test('le résultat est vu du côté du joueur', () => {
  const start = result => card({ result }).result.split(' ')[0];
  assert.deepEqual(['1-0', '0-1', '1/2-1/2', '*'].map(start), ['Défaite', 'Victoire', 'Nulle', 'Partie']);
});
test('sans pseudo, la carte ne le contient pas', () => {
  assert.equal(card().player, 'Testeur');
  assert.doesNotMatch(JSON.stringify(card({ named: false })), /Testeur/);
});
test('remarques décochées : ni grade ni remarque', () => {
  const c = card({
    fun: false,
    pgn: LONG,
    marks: [...FAULTY, { k: 'best', loss: 0, acc: 100 }, { k: 'best', loss: 0, acc: 100 }],
  });
  assert.equal(c.grade, null);
  assert.equal(c.remark, '');
  assert.doesNotMatch(c.share, /grade|patzer du/i);
  assert.match(c.accuracy, /^\d+ % de précision$/);
});
