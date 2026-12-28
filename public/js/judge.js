// Classement des coups à partir des évaluations de Stockfish. Sans DOM.
import { Chess } from '../vendor/chess-1.4.0.js';

const clamp = (v, m) => Math.max(-m, Math.min(m, v));
const sig = (cp, k) => 100 / (1 + Math.exp(-k * cp));
/** Chances de gain des Blancs, de 0 à 100 (formule de Lichess). */
export const winning = cp => (Math.abs(cp) >= 2000 ? (cp > 0 ? 100 : 0) : sig(clamp(cp, 1000), 0.00368208));
// Courbe plus douce : elle distingue encore les coups quand la partie est déjà jouée.
const soft = cp => sig(clamp(cp, 2000), 0.0015);

/** [libellé, annotation, classe CSS] */
export const KIND = {
  best: ['Meilleur coup', '', 'good'],
  great: ['Excellent', '', 'good'],
  ok: ['Bon coup', '', 'good'],
  only: ['Coup forcé', '', ''],
  inacc: ['Imprécision', '?!', 'inacc'],
  err: ['Erreur', '?', 'bad'],
  blun: ['Gaffe', '??', 'bad'],
  miss: ['Mat manqué', '#?', 'bad'],
};
export const isFaultKind = k => ['inacc', 'err', 'blun', 'miss'].includes(k);

/** Évaluation en centipions pour les Blancs ; un mat vaut ±2000. */
export function centipawns(e, lastMover) {
  if (e.over === 'mate') return lastMover === 'w' ? 2000 : -2000;
  if (e.over) return 0;
  return e.mate != null ? Math.sign(e.mate) * 2000 : e.cp;
}

/** Juge le coup `move` joué depuis `fen`, entre les évaluations `before` et `after`. */
export function judge(move, fen, before, after) {
  const s = move.color === 'w' ? 1 : -1,
    other = move.color === 'w' ? 'b' : 'w';
  const a = centipawns(before, other),
    b = centipawns(after, move.color);
  let loss = Math.max(0, s * (winning(a) - winning(b)), 1.5 * s * (soft(a) - soft(b))),
    k;
  const had = before.mate != null && before.mate * s > 0 ? Math.abs(before.mate) : 0;
  const has = after.mate != null && after.mate * s > 0 ? Math.abs(after.mate) : 0;
  const missed = had && (has ? had === 1 || (had <= 5 && has > had + 1) : had <= 8);
  if (new Chess(fen).moves().length === 1) {
    k = 'only';
    loss = 0;
  } else if (move.from + move.to + (move.promotion || '') === before.pv[0] || after.over === 'mate') {
    k = 'best';
    loss = 0;
  } else if (missed) {
    k = 'miss';
    loss = Math.max(loss, 6);
  } else k = loss < 2 ? 'great' : loss < 5 ? 'ok' : loss < 10 ? 'inacc' : loss < 20 ? 'err' : 'blun';
  return { k, had, has, loss, acc: clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 100) };
}
