// Ce que tes parties disent de tes ouvertures : réponses des adversaires et bilans. Sans DOM.
import { parseMoves } from './pgn.js';

const PLIES = 30; // au-delà, on n'est plus dans l'ouverture
export const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const uciOf = m => m.from + m.to + (m.promotion || '');

/**
 * Lit les parties de `user`. `opening(fens)` donne { name } pour une suite de positions.
 * Renvoie { replies : position -> { coup: nombre }, openings : [{ name, color, ucis, games, won }] }.
 */
export function readRepertoire(games, user, opening) {
  const replies = new Map(),
    groups = new Map(),
    me = user.toLowerCase();
  for (const g of games) {
    const color = g.white.name.toLowerCase() === me ? 'w' : g.black.name.toLowerCase() === me ? 'b' : null;
    if (!color || /\[FEN "/.test(g.pgn)) continue;
    let game;
    try {
      game = parseMoves(g.pgn, PLIES);
    } catch {
      continue;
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
    if (!name) continue;
    // Départ : le premier moment où l'ouverture porte son nom.
    let n = 1;
    while (n < fens.length - 1 && opening(fens.slice(0, n + 1)).name !== name) n++;
    const id = color + name,
      o = groups.get(id) ?? { name, color, games: 0, won: 0, starts: {} };
    const ucis = moves.slice(0, n).map(uciOf).join(' ');
    o.games++;
    if (g.result === (color === 'w' ? '1-0' : '0-1')) o.won++;
    o.starts[ucis] = (o.starts[ucis] || 0) + 1;
    groups.set(id, o);
  }
  const openings = [...groups.values()]
    .sort((a, b) => b.games - a.games)
    .map(({ starts, ...o }) => ({
      ...o,
      ucis: Object.entries(starts)
        .sort((a, b) => b[1] - a[1])[0][0]
        .split(' '),
    }));
  return { replies, openings };
}
/** Tire un choix au hasard selon son poids, en évitant ceux déjà vus. `random` est injectable pour les tests. */
export function pickWeighted(options, seen = {}, random = Math.random) {
  const list = options.map(o => ({ ...o, w: o.w / (1 + 4 * (seen[o.uci] || 0)) }));
  let r = random() * list.reduce((t, o) => t + o.w, 0);
  return (list.find(o => (r -= o.w) <= 0) ?? list.at(-1)).uci;
}
