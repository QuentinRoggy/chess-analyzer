// Lecture des PGN et des listes de coups, en notation anglaise ou française. Sans DOM.
import { Chess } from '../vendor/chess-1.4.0.js';
import { moveTimes, readClock } from './clock.js';

export const header = (pgn, k) => pgn.match(new RegExp(`\\[${k} "([^"]*)"\\]`))?.[1] ?? '';

/** Lit les coups d'un PGN et leur temps (voir clock.js) ; `max` limite leur nombre. */
export function parseMoves(pgn, max = Infinity) {
  const fen = header(pgn, 'FEN');
  let t = pgn
    .replace(/^\s*\[.*\]\s*$/gm, ' ')
    .replace(/\{[^}]*\}/g, comment => {
      const clock = readClock(comment);
      return clock === null ? ' ' : ` @${clock}ms `; // repère retiré plus bas, une fois les variantes ôtées
    })
    .replace(/;[^\n]*/g, ' ')
    .replace(/\$\d+/g, ' ');
  while (/\([^()]*\)/.test(t)) t = t.replace(/\([^()]*\)/g, ' ');
  t = t.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');
  const piece = set => new RegExp(`(?<![A-Za-z])([${set}])(?=[a-h1-8]?x?[a-h][1-8])`, 'g');
  if (piece('CFTD').test(t)) {
    const to = { R: 'K', D: 'Q', T: 'R', F: 'B', C: 'N' };
    t = t.replace(piece('RDTFC'), (_, c) => to[c]).replace(/=([DTFC])/g, (_, c) => '=' + to[c]);
  }
  const words = [],
    clocks = [];
  const tokens = t
    .replace(/\d+\s*\.+/g, ' ')
    .replace(/…/g, ' ')
    .split(/\s+/)
    .filter(w => w && !/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(w));
  for (const w of tokens) {
    const clock = /^@(\d+)ms$/.exec(w)?.[1];
    if (!clock) words.push(w);
    else if (words.length) clocks[words.length - 1] = +clock;
  }
  const c = fen ? new Chess(fen) : new Chess();
  const fens = [c.fen()],
    moves = [];
  for (const w of words.slice(0, max)) {
    let m = null;
    try {
      m = c.move(w.replace(/[!?]+$/, ''));
    } catch {
      /* signalé ci-dessous */
    }
    if (!m)
      throw new Error(
        `Le coup « ${w.slice(0, 20)} » (n° ${Math.floor(moves.length / 2) + 1}) est illisible ou illégal.`,
      );
    moves.push(m);
    fens.push(c.fen());
  }
  if (!moves.length) throw new Error('Aucun coup trouvé dans ce texte.');
  return {
    moves,
    fens,
    times: moveTimes(
      header(pgn, 'TimeControl'),
      clocks,
      moves.length,
      /^https:\/\/lichess\.org\//.test(header(pgn, 'Site')),
    ),
    over: c.isCheckmate() ? 'mate' : c.isStalemate() || c.isInsufficientMaterial() ? 'draw' : null,
  };
}

export function fromPgn(pgn) {
  const w = header(pgn, 'White') || 'Blancs',
    b = header(pgn, 'Black') || 'Noirs';
  const d = header(pgn, 'UTCDate') || header(pgn, 'Date'),
    link = header(pgn, 'Link') || header(pgn, 'Site');
  const date = /^\d{4}\.\d\d\.\d\d$/.test(d)
    ? Date.parse(d.replaceAll('.', '-') + 'T' + (header(pgn, 'UTCTime') || '12:00:00') + 'Z')
    : 0;
  let result = header(pgn, 'Result');
  if (!result || result === '*') result = pgn.match(/(1-0|0-1|1\/2-1\/2)\s*$/)?.[1] ?? '*';
  const url = /^https:\/\/www\.chess\.com\//.test(link) ? link : '';
  return {
    id: url || 'pgn' + hash(pgn),
    url,
    pgn,
    date: date || 0,
    result,
    speed: '',
    white: { name: w, rating: header(pgn, 'WhiteElo') },
    black: { name: b, rating: header(pgn, 'BlackElo') },
  };
}
const hash = s => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

export const splitPgn = text => text.split(/\n\s*\n(?=\[)/).map(fromPgn);
