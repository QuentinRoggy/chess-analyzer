// Faux Lichess : 120 parties fixes pour « Testeur », la plus récente d'abord, au format de l'API.
const START = Date.UTC(2026, 11, 20, 18),
  LINES = ['e4 e6 d4 d5 e5 c5', 'd4 d5 c4 e6 Nc3 Nf6', 'e4 e5 Nf3 Nc6 Bb5 a6'];

function game(i) {
  const me = { user: { name: 'Testeur', id: 'testeur' }, rating: 1500 },
    foe = i === 1 ? { aiLevel: 3 } : { user: { name: `Rival${i}`, id: `rival${i}` }, rating: 1480 },
    white = i % 2 === 0,
    players = white ? { white: me, black: foe } : { white: foe, black: me },
    moves = LINES[i % 3],
    createdAt = START - i * 3_600_000;
  const name = p => p.user?.name ?? `lichess AI level ${p.aiLevel}`;
  // Cadence 3+2. Le premier coup de chacun n'est pas chronométré.
  const text = moves
    .split(' ')
    .map((m, j) => `${j % 2 ? '' : j / 2 + 1 + '. '}${m} { [%clk 0:0${j < 2 ? '3:00' : `2:${58 - j}`}] }`)
    .join(' ');
  return {
    id: `partie${String(i).padStart(2, '0')}`.slice(-8),
    rated: true,
    variant: 'standard',
    speed: 'blitz',
    createdAt,
    lastMoveAt: createdAt + 300_000,
    status: i % 5 ? 'resign' : 'draw',
    players,
    ...(i % 5 && { winner: i % 4 < 2 ? 'white' : 'black' }),
    moves,
    pgn: `[Site "https://lichess.org/x"]\n[White "${name(players.white)}"]\n[Black "${name(players.black)}"]\n[TimeControl "180+2"]\n\n${text} *\n`,
  };
}
export const GAMES = Array.from({ length: 120 }, (_, i) => game(i));
// À écarter : une variante, une position de départ modifiée, une partie abandonnée sans coup.
Object.assign(GAMES[2], {
  variant: 'chess960',
  initialFen: 'bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1',
});
Object.assign(GAMES[3], { variant: 'fromPosition', initialFen: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' });
Object.assign(GAMES[4], { status: 'noStart', moves: '' });

/** Remplace lichess.org. Renvoie un journal : demandes reçues et nombre maximal en même temps. */
export async function fakeLichess(page, { status = 200, delay = 0 } = {}) {
  const log = { asked: [], now: 0, most: 0, status, delay };
  await page.route('https://lichess.org/**', async route => {
    const url = new URL(route.request().url()),
      user = url.pathname.split('/').pop().toLowerCase(),
      max = +(url.searchParams.get('max') ?? Infinity),
      until = +(url.searchParams.get('until') ?? Infinity);
    log.asked.push({ user, max, until, accept: route.request().headers().accept });
    log.most = Math.max(log.most, ++log.now);
    await new Promise(r => setTimeout(r, log.delay));
    log.now--;
    const code = log.status !== 200 ? log.status : user === 'testeur' ? 200 : 404;
    const list = GAMES.filter(g => g.createdAt < until).slice(0, max);
    await route
      .fulfill({
        status: code,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/x-ndjson' },
        body: code === 200 ? list.map(g => JSON.stringify(g) + '\n').join('') : '{"error":"Not found"}',
      })
      .catch(() => {}); // demande annulée par la page
  });
  return log;
}
