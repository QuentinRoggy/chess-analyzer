// Calculs d'affichage communs à l'échiquier, à la feuille et aux commentaires.
import { Chess } from '../vendor/chess-1.4.0.js';
import { S } from './state.js';
import { centipawns, isFaultKind } from './judge.js';

const isMe = p => !!S.user && p.name.toLowerCase() === S.user.toLowerCase();
export const meBlack = g => isMe(g.black);
export const isMine = g => isMe(g.white) || isMe(g.black);
export const foe = g => (meBlack(g) ? g.white : g.black);
export const outcome = g =>
  g.result === '1/2-1/2' ? 'd' : g.result === '*' ? 'x' : (g.result === '1-0') !== meBlack(g) ? 'w' : 'l';
export const isFault = i => isFaultKind(S.marks[i]?.k);
export const whiteCp = i => centipawns(S.evals[i], S.game.moves[i - 1]?.color);
const FR = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
export const san = s => (S.fr ? s.replace(/[KQRBN]/g, c => FR[c]) : s);
export const moveNo = fen => {
  const f = fen.split(' ');
  return f[5] + (f[1] === 'w' ? '.' : '…');
};
export const num = i => moveNo(S.game.fens[i - 1]);
export function line(i, max = 5) {
  const c = new Chess(S.game.fens[i]),
    out = [];
  for (const u of (S.evals[i]?.pv || []).slice(0, max)) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }));
    } catch {
      break;
    }
  }
  return out;
}
export function lineText(i, ms) {
  let n = +S.game.fens[i].split(' ')[5];
  return ms
    .map((m, j) => {
      const t = (m.color === 'w' ? n + '. ' : j ? '' : n + '… ') + san(m.san);
      if (m.color === 'b') n++;
      return t;
    })
    .join(' ');
}
export const evalText = i => evalOf(S.evals[i]);
export function evalOf(e) {
  if (!e) return '';
  if (e.over) return e.over === 'mate' ? 'Mat' : 'Nulle';
  if (e.mate != null) return `Mat en ${Math.abs(e.mate)} pour les ${e.mate > 0 ? 'Blancs' : 'Noirs'}`;
  return (e.cp > 0 ? '+' : e.cp < 0 ? '−' : '') + (Math.abs(e.cp) / 100).toFixed(1).replace('.', ',');
}

/** Ce que l'échiquier doit montrer : la partie, ou la variante en cours. */
export function position() {
  const g = S.game,
    v = S.vari,
    i = S.ply;
  if (v) {
    const move = v.moves[v.at - 1] ?? v.last;
    const e = v.evals[v.at];
    return {
      fen: v.fens[v.at],
      move,
      eval: e,
      best: v.arrow === undefined ? e?.pv?.[0] : v.arrow,
      mark: v.at ? v.marks[v.at] : null,
    };
  }
  const best = isFault(i) ? S.evals[i - 1]?.pv?.[0] : null;
  return { fen: g.fens[i], move: g.moves[i - 1], eval: S.evals[i], best, mark: S.marks[i] };
}
