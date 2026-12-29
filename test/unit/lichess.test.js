import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fromLichess, isClassic, lichess } from '../../public/js/lichess.js';
import { parseMoves } from '../../public/js/pgn.js';

const raw = (i, more) => ({
  id: 'abcd' + String(i).padStart(4, '0'),
  variant: 'standard',
  speed: 'rapid',
  createdAt: 1_000_000 - i,
  lastMoveAt: 2_000_000 - i,
  status: 'mate',
  winner: 'black',
  players: { white: { user: { name: 'Testeur' }, rating: 1500 }, black: { user: { name: 'Élo' }, rating: 1400 } },
  moves: 'e4 e5',
  pgn: '1. e4 e5 0-1',
  ...more,
});
const { fetch } = globalThis;
afterEach(() => (globalThis.fetch = fetch));
/** Lichess qui envoie son texte par petits morceaux, coupés n'importe où, accents compris. */
function serve(games, step = 7) {
  const asked = [];
  globalThis.fetch = async url => {
    const q = new URL(url).searchParams,
      until = +(q.get('until') ?? Infinity),
      list = games.filter(g => g.createdAt < until).slice(0, +q.get('max'));
    asked.push(q);
    const bytes = new TextEncoder().encode(list.map(g => JSON.stringify(g) + '\n').join(''));
    return new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += step) c.enqueue(bytes.slice(i, i + step));
          c.close();
        },
      }),
    );
  };
  return asked;
}

test('une partie Lichess prend la forme commune', () => {
  const g = fromLichess(raw(1));
  assert.deepEqual(
    [g.id, g.url, g.date, g.result, g.speed, g.white, g.black],
    [
      'https://lichess.org/abcd0001',
      'https://lichess.org/abcd0001',
      1_999_999,
      '0-1',
      'rapide',
      { name: 'Testeur', rating: 1500 },
      { name: 'Élo', rating: 1400 },
    ],
  );
  assert.equal(fromLichess(raw(1, { winner: undefined })).result, '1/2-1/2');
});
test("adversaire sans compte : l'ordinateur ou un anonyme", () => {
  const name = black => fromLichess(raw(1, { players: { white: {}, black } })).black.name;
  assert.equal(name({ aiLevel: 3 }), 'Stockfish niveau 3');
  assert.equal(name({}), 'Anonyme');
});
test('seules les parties classiques sont gardées', () => {
  assert.ok(isClassic(raw(1)));
  for (const more of [
    { variant: 'chess960' },
    { variant: 'fromPosition' },
    { initialFen: '8/8/8/8/8/8/8/8 w - - 0 1' },
    { moves: '' },
    { status: 'aborted' },
  ])
    assert.ok(!isClassic(raw(1, more)), JSON.stringify(more));
});
test('la suite part de la dernière partie lue, même écartée', async () => {
  const games = Array.from({ length: 70 }, (_, i) => raw(i, i === 49 && { variant: 'atomic' })),
    asked = serve(games),
    got = [];
  const more = await lichess.first('Testeur', got);
  assert.equal(got.length, 49);
  assert.equal(got[0].black.name, 'Élo'); // un accent coupé entre deux morceaux
  assert.deepEqual(more, [games[49].createdAt]);
  const next = await lichess.next('Testeur', more);
  assert.equal(next.games.length, 20);
  assert.deepEqual(next.more, []);
  assert.equal(asked.length, 2);
});
test('un amateur de variantes : trois demandes au plus', async () => {
  const asked = serve(
      Array.from({ length: 400 }, (_, i) => raw(i, { variant: 'atomic' })),
      5000,
    ),
    got = [];
  assert.equal((await lichess.first('Testeur', got)).length, 1);
  assert.equal(asked.length, 3);
});
test("l'entraînement reçoit au plus 300 parties, par paquets", async () => {
  const asked = serve(
      Array.from({ length: 400 }, (_, i) => raw(i)),
      5000,
    ),
    sizes = [];
  await lichess.recent('Testeur', async g => sizes.push(g.length));
  assert.equal(
    sizes.reduce((a, b) => a + b),
    300,
  );
  assert.ok(sizes.length > 5);
  assert.equal(asked.length, 1);
});
test('temps : le premier coup de chacun est hors chrono sur Lichess, même en mode berserk', () => {
  const text = site =>
    `[Site "${site}"]\n[TimeControl "180+2"]\n\n1. e4 { [%clk 0:01:30] } e5 { [%clk 0:03:00] } 2. Nf3 { [%clk 0:01:27] } Nc6 { [%clk 0:02:55] }`;
  assert.deepEqual(parseMoves(text('https://lichess.org/abcd0001')).times, [null, null, 5000, 7000]);
  assert.equal(parseMoves(text('https://exemple.org/')).times[0], 92000);
});
test('après un refus, plus aucune demande pendant une minute', async () => {
  let asked = 0;
  globalThis.fetch = async () => (asked++, new Response('', { status: 429 }));
  await assert.rejects(lichess.first('Testeur', []), { status: 429 });
  await assert.rejects(lichess.first('Testeur', []), { status: 429 });
  assert.equal(asked, 1);
});
