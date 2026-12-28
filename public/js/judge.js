// Classement des coups à partir des évaluations de Stockfish. Sans DOM.
import { Chess } from '../vendor/chess-1.4.0.js';

const clamp = (v, m) => Math.max(-m, Math.min(m, v));
const sig = (cp, k) => 100 / (1 + Math.exp(-k * cp));
/** Chances de gain des Blancs, de 0 à 100 (formule de Lichess). */
export const winning = cp => (Math.abs(cp) >= 2000 ? (cp > 0 ? 100 : 0) : sig(clamp(cp, 1000), 0.00368208));
// Courbe plus douce : elle distingue encore les coups quand la partie est déjà jouée.
const soft = cp => sig(clamp(cp, 2000), 0.0015);
export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 };

/** Dans l'ordre du bilan : [libellé, annotation, classe CSS, pluriel, symbole] */
export const KIND = {
  brill: ['Coup brillant', '!!', 'good', 'Brillants', '!!'],
  top: ['Très bon coup', '!', 'good', 'Très bons', '!'],
  book: ['Théorie', '', '', 'Théorie', '≡'],
  best: ['Meilleur coup', '', 'good', 'Meilleurs', '★\uFE0E'],
  great: ['Excellent', '', 'good', 'Excellents', '✓\uFE0E'],
  ok: ['Bon coup', '', 'good', 'Bons', '•'],
  only: ['Coup forcé', '', '', '', ''],
  inacc: ['Imprécision', '?!', 'inacc', 'Imprécisions', '?!'],
  err: ['Erreur', '?', 'bad', 'Erreurs', '?'],
  miss: ['Occasion manquée', '\u202F✕\uFE0E', 'bad', 'Manqués', '✕\uFE0E'],
  blun: ['Gaffe', '??', 'bad', 'Gaffes', '??'],
};
/** Précision moyenne de coups jugés, sur 100. */
export const accuracy = marks => Math.round(marks.reduce((t, m) => t + m.acc, 0) / marks.length);
export const isFaultKind = k => ['inacc', 'err', 'blun', 'miss'].includes(k);

/** Évaluation en centipions pour les Blancs ; un mat vaut ±2000. */
export function centipawns(e, lastMover) {
  if (e.over === 'mate') return lastMover === 'w' ? 2000 : -2000;
  if (e.over) return 0;
  return e.mate != null ? Math.sign(e.mate) * 2000 : e.cp;
}

/* Matériel que le camp au trait gagne par échanges sur une case. */
function gainOn(c, square) {
  const m = c
    .moves({ verbose: true })
    .filter(x => x.to === square && x.captured)
    .sort((x, y) => VAL[x.piece] - VAL[y.piece])[0];
  if (!m) return 0;
  c.move(m);
  const g = VAL[m.captured] - gainOn(c, square);
  c.undo();
  return Math.max(0, g);
}
/* Plus gros gain disponible en prenant une pièce (hors pions). */
function hanging(c) {
  const squares = new Set(
    c
      .moves({ verbose: true })
      .filter(m => m.captured && m.captured !== 'p')
      .map(m => m.to),
  );
  return Math.max(0, ...[...squares].map(s => gainOn(c, s)));
}
/** Vrai si le coup laisse volontairement du matériel qui n'était pas déjà en prise. */
export function isSacrifice(move, fen) {
  const after = new Chess(fen);
  after.move(move.san);
  const offered = hanging(after);
  if (offered - (move.captured ? VAL[move.captured] : 0) - (move.promotion ? 8 : 0) < 2) return false;
  if (new Chess(fen).isCheck()) return true;
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  try {
    return offered > hanging(new Chess(f.join(' ')));
  } catch {
    return true;
  }
}
/* Reprise, ou capture qui gagne du matériel sans réfléchir. */
function obviousCapture(move, fen, last) {
  if (!move.captured) return false;
  return (
    last?.to === move.to ||
    VAL[move.captured] > VAL[move.piece] ||
    gainOn(new Chess(fen), move.to) >= VAL[move.captured]
  );
}

/**
 * Juge le coup `move` joué depuis `fen`, entre les évaluations `before` et `after`.
 * `last` et `beforeLast` : coup précédent de l'adversaire et évaluation avant celui-ci.
 */
export function judge(move, fen, before, after, { last, beforeLast, book } = {}) {
  const s = move.color === 'w' ? 1 : -1,
    other = move.color === 'w' ? 'b' : 'w';
  const a = centipawns(before, other),
    b = centipawns(after, move.color);
  const chance = cp => (s > 0 ? winning(cp) : 100 - winning(cp)); // pour le joueur au trait
  let loss = Math.max(0, chance(a) - chance(b), 1.5 * s * (soft(a) - soft(b))),
    k;
  const had = before.mate != null && before.mate * s > 0 ? Math.abs(before.mate) : 0;
  const has = after.mate != null && after.mate * s > 0 ? Math.abs(after.mate) : 0;
  const isBest = move.from + move.to + (move.promotion || '') === before.pv[0] || after.over === 'mate';
  const mateMissed = !isBest && !!had && (has ? had === 1 || (had <= 5 && has > had + 1) : had <= 8);
  const gift = beforeLast ? chance(a) - chance(centipawns(beforeLast, move.color)) : 0;
  const alt = before.alt ? chance(centipawns(before.alt, other)) : null;

  if (new Chess(fen).moves().length === 1) {
    k = 'only';
    loss = 0;
  } else if (book && loss < 10) k = 'book';
  else if (isBest || (loss < 2 && !mateMissed)) {
    k = isBest ? 'best' : 'great';
    if (isBest) loss = 0;
    // Brillant : bon sacrifice, dans une position ni perdue ni déjà gagnée autrement.
    if (chance(b) >= 45 && (alt === null || alt < 97) && isSacrifice(move, fen)) k = 'brill';
    // Très bon : le seul coup qui tient l'évaluation, sans être évident.
    else if (isBest && alt !== null && chance(a) - alt >= 12 && !obviousCapture(move, fen, last)) k = 'top';
  } else if (mateMissed) {
    k = 'miss';
    loss = Math.max(loss, 6);
  } else if (gift >= 10 && loss >= 10 && chance(a) >= 65 && chance(b) >= 35) k = 'miss';
  else k = loss < 5 ? 'ok' : loss < 10 ? 'inacc' : loss < 20 ? 'err' : 'blun';
  const open = Math.abs(a) <= 600 && k !== 'book' && k !== 'only'; // coup qui compte pour le niveau estimé
  return {
    k,
    had: mateMissed ? had : 0,
    has,
    loss,
    open,
    acc: clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 100),
  };
}

/**
 * Niveau estimé sur une partie, arrondi à 50 points, ou null si elle est trop courte.
 * Indicatif : barème maison fondé sur la perte moyenne par coup, rapproché du classement connu
 * quand il y a peu de coups. Un coup joué dans une partie déjà décidée compte quatre fois moins.
 */
export function estimateRating(marks, rating) {
  const kept = marks.filter(m => m.k !== 'book' && m.k !== 'only'),
    weight = m => (m.open ? 1 : 0.25);
  const n = kept.reduce((t, m) => t + weight(m), 0);
  if (n < (rating ? 3 : 8)) return null;
  const raw = 3100 * Math.exp((-0.16 * kept.reduce((t, m) => t + weight(m) * m.loss, 0)) / n);
  const w = rating ? n / (n + 12) : 1;
  return Math.max(100, Math.round((w * raw + (1 - w) * (rating || 0)) / 50) * 50);
}
