// Explique un coup avec des faits vérifiables : mat, prise, perte de matériel, suite probable. Sans DOM.
import { Chess } from '../vendor/chess-1.4.0.js';
import { VAL } from './judge.js';

export const NAME = { p: 'un pion', n: 'le cavalier', b: 'le fou', r: 'la tour', q: 'la dame' };
/** Rejoue une suite de coups depuis une position ; s'arrête au premier coup illégal. */
export function replay(fen, ucis, max = 10) {
  const c = new Chess(fen),
    out = [];
  for (const u of ucis.slice(0, max)) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }));
    } catch {
      break;
    }
  }
  return out;
}
/** Bilan matériel de la suite pour le camp `color`, ou null si elle s'arrête au milieu d'un échange. */
export function materialSwing(moves, color) {
  if (!moves.length || moves.at(-1).captured) return null;
  return moves.reduce((t, m) => {
    const won = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
    return t + (m.color === color ? won : -won);
  }, 0);
}
const worth = n =>
  n >= 8
    ? "l'équivalent d'une dame"
    : n >= 5
      ? "l'équivalent d'une tour"
      : n >= 3
        ? "l'équivalent d'une pièce"
        : n === 2
          ? 'deux pions, ou la qualité'
          : 'un pion';

/** Phrases qui disent ce qu'un mauvais coup permet. `after` : évaluation après le coup. `san` met en forme un coup. */
export function whyBad(move, fenAfter, mark, before, after, san) {
  const s = move.color === 'w' ? 1 : -1,
    reply = replay(fenAfter, after.pv),
    first = reply[0],
    out = [];
  if (mark.k === 'miss' && mark.had) {
    const best = replay(move.before, before.pv, 1)[0];
    out.push(
      mark.had === 1
        ? `${san(best.san)} faisait mat tout de suite.`
        : `${san(best.san)} forçait le mat en ${mark.had}.` +
            (mark.has ? ` Avec le coup joué, il en faut ${mark.has} de plus.` : ''),
    );
    return out;
  }
  if (mark.k === 'miss') out.push("L'adversaire venait de se tromper, et ce coup n'en profite pas.");
  else if (after.mate != null && after.mate * s < 0)
    out.push(`Ce coup permet un mat en ${Math.abs(after.mate)}, en commençant par ${first ? san(first.san) : '…'}.`);
  else if (first?.captured && first.to !== move.to && VAL[first.captured] >= 3)
    out.push(`Ce coup permet ${san(first.san)}, qui prend ${NAME[first.captured]}.`);
  else {
    const own = move.captured ? VAL[move.captured] : 0,
      swing = materialSwing(reply, move.color);
    if (swing !== null && swing + own <= -1 && first)
      out.push(`Après ${san(first.san)}, la suite probable te coûte ${worth(-(swing + own))}.`);
    else if (first) out.push(`La meilleure réponse est ${san(first.san)}.`);
  }
  return out;
}
