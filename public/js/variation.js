// Une variante : une position de départ et des coups essayés à partir d'elle. Sans DOM.
import { Chess } from '../vendor/chess-1.4.0.js';

const toMove = uci => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Crée une variante depuis `fen`, avec d'éventuels coups déjà prévus ; s'arrête au premier coup illégal. */
export function newLine(fen, ucis = []) {
  const line = { fens: [fen], moves: [], evals: [], marks: [], at: 0 };
  for (const uci of ucis) {
    if (!extend(line, uci)) break;
  }
  line.at = 0;
  return line;
}
/** Joue un coup depuis la position courante. Un coup différent de la suite prévue la remplace. */
export function extend(line, uci) {
  const c = new Chess(line.fens[line.at]);
  let m;
  try {
    m = c.move(toMove(uci));
  } catch {
    return null;
  }
  const i = line.at++;
  if (line.moves[i]?.san === m.san) return m;
  line.moves.length = i;
  line.fens.length = line.evals.length = line.marks.length = i + 1;
  line.moves.push(m);
  line.fens.push(c.fen());
  return m;
}
/** 'mate', 'draw' ou null. */
export function gameOver(fen) {
  const c = new Chess(fen);
  return c.isCheckmate() ? 'mate' : c.isStalemate() || c.isInsufficientMaterial() ? 'draw' : null;
}
