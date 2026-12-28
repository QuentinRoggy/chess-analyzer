// Exploration : jouer d'autres coups que ceux de la partie, avec la réponse de Stockfish en direct.
import { Chess } from '../vendor/chess-1.4.0.js';
import { $, el, S } from './state.js';
import { evaluateLive, stopLive } from './engine.js';
import { isFaultKind, judge, KIND } from './judge.js';
import { evalOf, moveNo, san } from './view.js';
import { drawBoard, drawEval } from './board.js';
import { extend, gameOver, newLine } from './variation.js';

const STEP = 950; // ms entre deux coups quand la suite se joue seule
let timer, hooks;
export const setHooks = h => (hooks = h); // { say, go } fournis par app.js

/** Ouvre une variante depuis la position `base` de la partie ; `S.ply` sera rétabli en sortant. */
export function explore(base, { ucis = [], auto = false } = {}) {
  halt();
  const main = S.evals[base];
  S.vari = Object.assign(newLine(S.game.fens[base], ucis), { back: S.ply, last: S.game.moves[base - 1] });
  if (main?.pv?.length) S.vari.evals[0] = { ...main, final: true };
  show();
  if (auto) play();
}
function play() {
  timer = setTimeout(() => {
    const v = S.vari;
    if (!v || v.at >= v.moves.length) return;
    v.at++;
    show({ move: v.moves[v.at - 1] });
    play();
  }, STEP);
}
function halt() {
  clearTimeout(timer);
  stopLive();
}
/** Oublie la variante sans redessiner. */
export function dropVariation() {
  halt();
  S.vari = null;
  controls();
}
export function leave() {
  const back = S.vari.back;
  dropVariation();
  hooks.go(back);
}
export function goTo(at) {
  const v = S.vari,
    from = v.at;
  halt();
  if (at < 0) return leave();
  v.at = Math.min(v.moves.length, at);
  show(
    v.at === from + 1 ? { move: v.moves[from] } : v.at === from - 1 ? { move: v.moves[v.at], back: true } : undefined,
  );
}
/** Coups possibles pour la pièce d'une case. Dans la partie, on peut aussi rejouer autrement le dernier coup. */
export function movesFrom(sq) {
  if (!S.game || S.busy) return [];
  const v = S.vari,
    g = S.game,
    last = !v && g.moves[S.ply - 1],
    fen = v ? v.fens[v.at] : g.fens[S.ply],
    piece = new Chess(fen).get(sq);
  if (!piece) return [];
  if (last && piece.color === last.color) {
    const from = sq === last.to ? last.from : sq;
    return legal(g.fens[S.ply - 1], from)
      .filter(m => m.san !== last.san)
      .map(m => ({ ...pick(m), base: S.ply - 1 }));
  }
  return legal(fen, sq).map(m => ({ ...pick(m), base: S.ply }));
}
const legal = (fen, square) => new Chess(fen).moves({ square, verbose: true });
const pick = m => ({
  uci: m.from + m.to + (m.promotion || ''),
  to: m.to,
  capture: !!m.captured,
  promotion: m.promotion,
});

/** Joue un coup rendu par movesFrom. `dragged` : la pièce est déjà à sa place, inutile de l'animer. */
export function tryMove({ uci, base }, dragged) {
  halt();
  if (!S.vari) {
    // Le coup de la partie elle-même : on avance simplement.
    const next = S.game.moves[S.ply];
    if (base === S.ply && next && next.from + next.to + (next.promotion || '') === uci) return hooks.go(S.ply + 1);
    explore(base);
    halt();
  }
  const m = extend(S.vari, uci);
  if (m) show(dragged ? undefined : { move: m });
}

function show(anim) {
  drawBoard(anim);
  hooks.say();
  controls();
  think();
}
function controls() {
  const v = S.vari;
  $('fault').textContent = v ? 'Retour à la partie' : 'Faute suivante';
  $('fault').disabled = !v && !S.marks.some(m => isFaultKind(m?.k));
  document.body.classList.toggle('exploring', !!v);
}

/* Évalue la position affichée, puis la précédente si elle manque, pour juger le coup essayé. */
async function think() {
  const v = S.vari;
  for (const i of [v.at, v.at - 1]) {
    if (i < 0 || v.evals[i]?.final) continue;
    const over = gameOver(v.fens[i]),
      here = () => S.vari === v && v.at === i;
    let first = true,
      r = over && { over, pv: [] };
    try {
      r ||= await evaluateLive(v.fens[i], e => {
        v.evals[i] = e;
        if (!here()) return;
        drawEval();
        if (first) hooks.say();
        first = false;
      });
    } catch {
      v.failed = true;
      if (S.vari === v) hooks.say();
      return;
    }
    if (!r) return; // remplacée par une demande plus récente
    v.evals[i] = { ...r, final: true };
    if (S.vari !== v) return;
    if (here()) drawEval();
  }
  for (let i = 1; i <= v.moves.length; i++) {
    const a = v.evals[i - 1],
      b = v.evals[i];
    if (a?.final && b?.final)
      v.marks[i] ??= judge(v.moves[i - 1], v.fens[i - 1], a, b, { last: v.moves[i - 2] ?? v.last });
  }
  drawEval();
  hooks.say();
}

/** Commentaire affiché pendant l'exploration. */
export function sayVariation(box) {
  const v = S.vari,
    i = v.at,
    e = v.evals[i],
    m = v.moves[i - 1],
    K = KIND[v.marks[i]?.k],
    held = document.activeElement?.closest?.('#say [data-act]')?.dataset.act;
  const p = (text, cls) => {
    const x = el('p', cls, text);
    box.append(x);
    return x;
  };
  const uciSan = (fen, uci) => {
    try {
      return san(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      return '';
    }
  };
  const best = e?.pv?.[0] && uciSan(v.fens[i], e.pv[0]);
  const side = v.fens[i].split(' ')[1] === 'w' ? 'Blancs' : 'Noirs';
  box.replaceChildren();
  const h = el(
    'h2',
    K?.[2] || '',
    m ? `${moveNo(v.fens[i - 1])} ${san(m.san)}${K?.[1] || ''}` : `Aux ${side} de jouer`,
  );
  if (K) h.append(`  ${K[0]}`);
  box.append(h);
  if (v.moves.length) {
    const row = p('', 'line');
    v.moves.forEach((x, j) => {
      const white = x.color === 'w',
        b = el('button', j + 1 === i ? 'on' : '', (white || !j ? moveNo(v.fens[j]) + ' ' : '') + san(x.san));
      b.dataset.act = 'm' + j;
      if (j + 1 === i) b.setAttribute('aria-current', 'true');
      b.onclick = () => goTo(j + 1);
      row.append(b);
    });
  }
  if (isFaultKind(v.marks[i]?.k) && v.evals[i - 1].pv[0])
    p(`Il y avait mieux : ${uciSan(v.fens[i - 1], v.evals[i - 1].pv[0])}.`);
  if (e?.over) p(e.over === 'mate' ? 'Échec et mat.' : 'Partie nulle.');
  else if (v.failed && !e) p('Le moteur ne répond pas. Tu peux continuer à déplacer les pièces.');
  else if (!best) p('Stockfish réfléchit…');
  else p(`Pour les ${side}, Stockfish propose ${best} (flèche bleue). Évaluation : ${evalOf(e)}.`);
  const acts = p('', 'acts');
  if (best) {
    const b = el('button', 'main', `Jouer ${best}`);
    b.dataset.act = 'best';
    b.onclick = () => S.vari.evals[S.vari.at]?.pv?.[0] && tryMove({ uci: S.vari.evals[S.vari.at].pv[0] });
    acts.append(b);
  }
  const b = el('button', '', 'Retour à la partie');
  b.dataset.act = 'back';
  b.onclick = leave;
  acts.append(b);
  if (held) box.querySelector(`[data-act="${held}"]`)?.focus({ preventScroll: true });
}
