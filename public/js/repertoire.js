// Ce que tes parties disent de tes ouvertures : réponses des adversaires et bilans. Sans DOM.
import { parseMoves } from './pgn.js';

const PLIES = 30; // au-delà, on n'est plus dans l'ouverture
export const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const uciOf = m => m.from + m.to + (m.promotion || '');

const MIN_GAMES = 4; // en dessous, une série de défaites ne dit rien

/**
 * Accumule les parties de `user`, une à une. `opening(fens)` donne { name } pour une suite de positions.
 * - `replies` : position -> { coup adverse : nombre de fois } ;
 * - `openings()` : [{ name, color, ucis, games, won, weak? }], la plus jouée d'abord.
 */
export function createRepertoire(user, opening) {
  const replies = new Map(),
    groups = new Map(),
    me = user.toLowerCase();

  function add(g) {
    const color = g.white.name.toLowerCase() === me ? 'w' : g.black.name.toLowerCase() === me ? 'b' : null;
    if (!color || /\[FEN "/.test(g.pgn)) return;
    let game;
    try {
      game = parseMoves(g.pgn, PLIES);
    } catch {
      return;
    }
    const { moves, fens } = game;
    moves.forEach((m, i) => {
      if (m.color === color) return;
      const k = key(fens[i]),
        at = replies.get(k) ?? {};
      at[uciOf(m)] = (at[uciOf(m)] || 0) + 1;
      replies.set(k, at);
    });
    const { name } = opening(fens);
    if (!name) return;
    // Départ : le premier moment où l'ouverture porte son nom.
    let n = 1;
    while (n < fens.length - 1 && opening(fens.slice(0, n + 1)).name !== name) n++;
    const id = color + name,
      o = groups.get(id) ?? { name, color, games: 0, won: 0, starts: {}, rated: 0, half: 0, spots: new Map() };
    groups.set(id, o);
    const ucis = moves.map(uciOf),
      start = ucis.slice(0, n).join(' ');
    o.games++;
    o.starts[start] = (o.starts[start] || 0) + 1;

    // Demi-points : 2 pour une victoire, 1 pour une nulle. Les calculs restent en nombres entiers.
    const half = { '1/2-1/2': 1, [color === 'w' ? '1-0' : '0-1']: 2, [color === 'w' ? '0-1' : '1-0']: 0 }[g.result];
    if (half === 2) o.won++;
    if (half === undefined) return; // partie sans résultat : elle ne dit rien d'un point faible
    o.rated++;
    o.half += half;
    const seen = new Set(); // une position répétée dans une partie compte une fois
    moves.forEach((m, i) => {
      const k = key(fens[i + 1]);
      if (m.color === color || i < n || seen.has(k)) return;
      seen.add(k);
      const x = o.spots.get(k) ?? { games: 0, half: 0, ply: Infinity, paths: {} };
      const path = ucis.slice(0, i + 1).join(' ');
      x.games++;
      x.half += half;
      x.ply = Math.min(x.ply, i + 1);
      x.paths[path] ??= { n: 0, san: m.san, before: m.before };
      x.paths[path].n++;
      o.spots.set(k, x);
    });
  }
  const openings = () =>
    [...groups.values()]
      .sort((a, b) => b.games - a.games)
      .map(o => {
        const weak = weakSpot(o);
        return {
          name: o.name,
          color: o.color,
          games: o.games,
          won: o.won,
          ucis: mostPlayed(o.starts, n => n)[0].split(' '),
          ...(weak && { weak }),
        };
      });
  return { replies, add, openings };
}
const mostPlayed = (o, count) => Object.entries(o).sort((a, b) => count(b[1]) - count(a[1]))[0];

/**
 * Position où le joueur perd le plus de points par rapport au reste de l'ouverture : { ucis, games, points, san, before }.
 * Il faut au moins 4 parties, un score de 40 % au plus, et 15 points de moins que l'ouverture entière.
 */
function weakSpot({ rated, half, spots }) {
  // Écart entre les deux scores, multiplié par 2 × rated × x.games pour rester entier.
  const gap = x => half * x.games - x.half * rated;
  const found = [...spots.values()]
    .filter(x => x.games >= MIN_GAMES && x.half * 5 <= x.games * 4 && gap(x) * 10 >= 3 * rated * x.games)
    .sort((a, b) => gap(b) - gap(a) || b.games - a.games || a.ply - b.ply)[0];
  if (!found) return null;
  const [path, { san, before }] = mostPlayed(found.paths, p => p.n);
  return { ucis: path.split(' '), games: found.games, points: found.half / 2, san, before };
}
/** « 1 point », « 1,5 point », « 2 points » */
export const pointsText = n => `${String(n).replace('.', ',')} point${n >= 2 ? 's' : ''}`;

/** Traite une longue liste par tranches de `ms`, en rendant la main à la page entre deux. */
export async function inSlices(items, fn, { ms = 40, now = () => performance.now(), pause } = {}) {
  pause ??= () => new Promise(r => setTimeout(r));
  let since = now();
  for (const x of items) {
    if (now() - since >= ms) {
      await pause();
      since = now();
    }
    fn(x);
  }
}

/** Tire un choix au hasard selon son poids, en évitant ceux déjà vus. `random` est injectable pour les tests. */
export function pickWeighted(options, seen = {}, random = Math.random) {
  const list = options.map(o => ({ ...o, w: o.w / (1 + 4 * (seen[o.uci] || 0)) }));
  let r = random() * list.reduce((t, o) => t + o.w, 0);
  return (list.find(o => (r -= o.w) <= 0) ?? list.at(-1)).uci;
}
