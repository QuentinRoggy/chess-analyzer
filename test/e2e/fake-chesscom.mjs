// Faux chess.com : des parties fixes pour « Testeur », et un joueur « inconnu » qui n'existe pas.
import { createServer } from 'node:http';

const LONG =
  '1. d4 d5 2. c4 dxc4 3. e3 Nf6 4. Bxc4 e6 5. Nc3 a5 6. e4 Nfd7 7. Nf3 Qe7 8. Bg5 c6 9. Bxe7 Bxe7 10. e5 Bf8 11. O-O Nc5 12. dxc5 h5 13. a3 Rh6 14. b4 b5 15. Bd3 Bxc5 16. bxc5 Kf8 17. Ne4 f5 18. Nd6 Ba6';
// [adversaire, couleur de Testeur, résultat, coups], de la plus récente à la plus ancienne
const GAMES = [
  ['Etourdi', 'w', '1-0', LONG],
  ['Berger', 'b', '1-0', '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#'],
  ['Alba', 'w', '1-0', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7'],
  ['Bruno', 'w', '0-1', '1. d4 d5 2. c4 dxc4 3. e3 b5 4. a4 c6'],
  ['Carla', 'b', '1-0', '1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6'],
  ['Denis', 'b', '0-1', '1. e4 e6 2. Nf3 d5 3. exd5 exd5 4. d4 Nf6'],
  ['Elsa', 'b', '1/2-1/2', '1. e4 e6 2. d4 d5 3. Nc3 Bb4'],
  // Point faible de la française : 10 parties à 50 %, dont 5 à 20 % après 3. e5.
  ['Fanny', 'b', '1-0', '1. e4 e6 2. d4 d5 3. e5 c5 4. Nf3 Nc6'],
  ['Gaston', 'b', '0-1', '1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Qb6'],
  ['Hector', 'b', '1-0', '1. e4 e6 2. d4 d5 3. e5 Ne7 4. Nf3 c5'],
  ['Irma', 'b', '1-0', '1. e4 e6 2. d4 d5 3. e5 c5 4. dxc5 Bxc5'],
  ['Jules', 'b', '0-1', '1. e4 e6 2. d4 d5 3. exd5 exd5 4. Nf3 Nf6'],
  ['Karim', 'b', '0-1', '1. e4 e6 2. d4 d5 3. Nd2 c5 4. c3 Nc6'],
  ['Lola', 'b', '1/2-1/2', '1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. Bg5 Be7'],
];
const start = Date.UTC(2026, 11, 20, 18) / 1000;
const games = GAMES.map(([foe, color, result, moves], i) => {
  const me = { username: 'Testeur', rating: 810 },
    him = { username: foe, rating: 790 };
  const [white, black] = color === 'w' ? [me, him] : [him, me];
  const outcome = side =>
    result === '1/2-1/2' ? 'agreed' : (result === '1-0') === (side === 'w') ? 'win' : 'resigned';
  // Horloges au format de chess.com : 3 minutes, 2 secondes par coup.
  let ply = 0;
  const pgn = moves.replace(/(\d+)\. (\S+)(?: (\S+))?/g, (_, n, w, b) => {
    const clk = () =>
      `{[%clk 0:0${2 - Math.floor((ply * 2) / 60)}:${String(59 - ((ply++ * 2) % 60)).padStart(2, '0')}]}`;
    return `${n}. ${w} ${clk()}` + (b ? ` ${n}... ${b} ${clk()}` : '');
  });
  return {
    url: `https://www.chess.com/game/live/${900000001 + i}`,
    pgn: `[White "${white.username}"]\n[Black "${black.username}"]\n[Result "${result}"]\n[TimeControl "180"]\n\n${pgn} ${result}`,
    rules: 'chess',
    time_class: 'blitz',
    time_control: '180',
    end_time: start - i * 86400,
    white: { ...white, result: outcome('w') },
    black: { ...black, result: outcome('b') },
  };
});
createServer((req, res) => {
  const send = (code, body) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  if (req.url === '/ping') return send(200, {});
  if (!req.url.startsWith('/pub/player/testeur/')) return send(404, {});
  if (req.url.endsWith('/archives'))
    return send(200, { archives: ['https://api.chess.com/pub/player/testeur/games/2026/12'] });
  send(200, { games });
}).listen(9912, '127.0.0.1');
