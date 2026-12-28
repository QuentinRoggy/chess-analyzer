import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRepertoire, inSlices, key, pickWeighted, pointsText } from '../../public/js/repertoire.js';
import { materialSwing, replay, whyBad } from '../../public/js/explain.js';
import { parseMoves } from '../../public/js/pgn.js';

const game = (white, black, result, pgn) => ({ white: { name: white }, black: { name: black }, result, pgn });
const readRepertoire = (games, user, opening) => {
  const r = createRepertoire(user, opening);
  games.forEach(r.add);
  return { replies: r.replies, openings: r.openings() };
};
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

/* Point faible : n parties d'une même ligne, avec leurs résultats vus des Noirs. */
const lines = (...groups) =>
  groups.flatMap(([pgn, results]) =>
    [...results].map(r => game('X', 'Moi', { V: '0-1', N: '1/2-1/2', D: '1-0', '?': '*' }[r], pgn)),
  );
const weak = (...groups) => readRepertoire(lines(...groups), 'Moi', naming).openings[0].weak;
const ADVANCE = '1. e4 e6 2. d4 d5 3. e5 c5',
  EXCHANGE = '1. e4 e6 2. d4 d5 3. exd5 exd5';

test('point faible : 10 parties à 50 %, dont 5 à 20 % après 3. e5', () => {
  const w = weak([ADVANCE, 'VDDDD'], [EXCHANGE, 'VVVVD']);
  assert.deepEqual([w.san, w.games, w.points, w.ucis.at(-1), w.ucis.length], ['e5', 5, 1, 'e4e5', 5]);
});
test('point faible : au moins 4 parties', () => {
  assert.equal(weak([ADVANCE, 'DDD'], [EXCHANGE, 'VVVVVV']), undefined);
  assert.equal(weak([ADVANCE, 'DDDD'], [EXCHANGE, 'VVVVVV']).games, 4);
});
test('point faible : 40 % au plus', () => {
  assert.equal(weak([ADVANCE, 'VVDDD'], [EXCHANGE, 'VVVVV']).points, 2); // 40 % pile
  assert.equal(weak([ADVANCE, 'VVNDD'], [EXCHANGE, 'VVVVV']), undefined); // 50 %
});
test("point faible : 15 points de moins que l'ouverture", () => {
  // 10 parties à 20 % sur 40 à 35 % : 15 points pile. Avec une défaite de plus ailleurs, l'écart passe en dessous.
  assert.equal(weak([ADVANCE, 'VVDDDDDDDD'], [EXCHANGE, 'V'.repeat(12) + 'D'.repeat(18)]).games, 10);
  assert.equal(weak([ADVANCE, 'VVDDDDDDDD'], [EXCHANGE, 'V'.repeat(12) + 'D'.repeat(19)]), undefined);
  assert.equal(weak([ADVANCE, 'VDDDD'], [EXCHANGE, 'VDDDD']), undefined); // faible partout : rien à signaler
});
test('point faible : les nulles valent un demi-point, les parties sans résultat ne comptent pas', () => {
  assert.equal(weak([ADVANCE, 'NNNDD'], [EXCHANGE, 'VVVVV']).points, 1.5);
  assert.equal(weak([ADVANCE, 'DDD??'], [EXCHANGE, 'VVVVV']), undefined);
});
test('point faible : deux ordres de coups vers la même position sont additionnés', () => {
  // 3. Cc3 Cf6 4. e5 et 3. e5 … ne mènent pas au même endroit ; Cf3 puis Cc3, ou l'inverse, si.
  const a = '1. e4 e6 2. Nf3 d5 3. Nc3 Nf6',
    b = '1. e4 e6 2. Nc3 d5 3. Nf3 Nf6';
  const w = weak([a, 'DDD'], [b, 'DD'], [EXCHANGE, 'VVVVV']);
  assert.deepEqual([w.games, w.san, w.ucis.length], [5, 'Nc3', 5]);
});
test('point faible : à égalité, la position la plus tôt ; sinon celle qui coûte le plus', () => {
  // Les 5 mêmes parties passent par 3. e5 puis 4. c3 : on garde la première.
  assert.equal(weak([ADVANCE + ' 4. c3 Nc6', 'DDDDD'], [EXCHANGE, 'VVVVV']).san, 'e5');
  const w = weak([ADVANCE, 'VDDDD'], ['1. e4 e6 2. d4 d5 3. Nc3 Bb4', 'DDDDDD'], [EXCHANGE, 'V'.repeat(12)]);
  assert.equal(w.san, 'Nc3');
});
test("point faible : jamais la position de départ de l'ouverture, ni un coup du joueur", () => {
  const w = weak(['1. e4 e6', 'DDDDD'], [EXCHANGE, 'VVVVV']);
  assert.equal(w, undefined);
});

test('les points se lisent en français', () => {
  assert.deepEqual([0, 0.5, 1, 1.5, 2, 2.5].map(pointsText), [
    '0 point',
    '0,5 point',
    '1 point',
    '1,5 point',
    '2 points',
    '2,5 points',
  ]);
});
test('une longue lecture rend la main à la page à chaque tranche', async () => {
  let t = 0,
    pauses = 0;
  const seen = [];
  await inSlices([...Array(10).keys()], x => (seen.push(x), (t += 20)), {
    ms: 40,
    now: () => t,
    pause: () => pauses++,
  });
  assert.equal(seen.length, 10);
  assert.equal(pauses, 4); // une pause toutes les deux parties de 20 ms
});
