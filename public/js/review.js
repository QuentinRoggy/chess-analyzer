// Séance de révision : retrouver un meilleur coup dans les positions où on s'est trompé.
import { Chess } from '../vendor/chess-1.4.0.js';
import { $, el, S, store } from './state.js';
import { evaluateLive } from './engine.js';
import { isFaultKind, judge, KIND } from './judge.js';
import { loadBook, opening } from './book.js';
import { remark } from './humour.js';
import { replay, whyBad } from './explain.js';
import { uciOf } from './repertoire.js';
import { moveNo, san } from './view.js';
import { drawBoard, drawEval } from './board.js';
import { initInput } from './input.js';
import { initSound } from './sound.js';
import { extend, gameOver, newLine } from './variation.js';
import { answer, daysToNext, dueToday, forget, ofGame } from './revision.js';
import { agenda, saveAgenda, showCount, today } from './agenda.js';

const START = new Chess().fen();
const TRIES = 2;
// « #partie » : première séance, juste après l'analyse. Elle ne touche pas au calendrier.
const game = location.hash === '#partie' ? store.get('replay', null) : null;

const R = {
  list: game ? ofGame(agenda(), game) : dueToday(agenda(), today()),
  at: 0,
  state: 'find', // 'find' : chercher ; 'judge' ; 'retry' ; 'right' ; 'wrong' ; 'stuck' ; 'end'
  tries: 0,
  hint: false,
  good: 0,
  seen: 0,
  report: null,
  run: 0,
};
const item = () => R.list[R.at];
const book = loadBook(); // utile seulement au premier coup : la page s'affiche sans l'attendre
let base = 0; // nombre de coups avant la position à retrouver

function begin() {
  R.run++;
  if (!item()) {
    R.state = 'end';
    return show();
  }
  Object.assign(R, { state: 'find', tries: 0, hint: false, report: null });
  const ucis = item().ucis ? item().ucis.split(' ') : [];
  S.vari = Object.assign(newLine(START, ucis), { arrow: null, allBadges: true });
  base = S.vari.at = S.vari.moves.length;
  S.flip = S.vari.fens[base].split(' ')[1] === 'b';
  show();
  assess(S.vari, base).then(show.light, stuck);
}
function stuck() {
  R.state = 'stuck';
  show();
}
const jobs = new WeakMap(); // évite de relancer un calcul déjà en cours
function assess(v, i) {
  if (v.evals[i]) return Promise.resolve();
  const fen = v.fens[i],
    over = gameOver(fen);
  if (over) {
    v.evals[i] = { over, pv: [] };
    return Promise.resolve();
  }
  const mine = jobs.get(v) ?? {};
  jobs.set(v, mine);
  return (mine[fen] ??= evaluateLive(fen, () => {}, { depth: 18, ms: 1500 }).then(r => {
    if (r && v.fens[i] === fen) v.evals[i] = r;
  }));
}

function movesFrom(sq) {
  if (R.state !== 'find') return [];
  return new Chess(S.vari.fens[base])
    .moves({ square: sq, verbose: true })
    .map(m => ({ uci: uciOf(m), to: m.to, capture: !!m.captured, promotion: m.promotion }));
}
async function play(choice, dragged) {
  const v = S.vari,
    run = ++R.run,
    i = base + 1,
    m = extend(v, choice.uci);
  R.state = 'judge';
  show({ move: m, dragged });
  try {
    await book;
    await assess(v, base);
    await assess(v, i);
  } catch {
    return run === R.run && stuck();
  }
  if (run !== R.run) return;
  if (!v.evals[base] || !v.evals[i]) return stuck();
  const mark = judge(m, v.fens[base], v.evals[base], v.evals[i], {
    last: v.moves[base - 1],
    book: opening(v.fens.slice(0, i + 1)).plies >= i,
  });
  // Le coup déjà reconnu comme une faute reste une faute, même si ce calcul-ci est plus indulgent.
  if (choice.uci === item().played && !isFaultKind(mark.k)) mark.k = item().kind;
  v.marks[i] = mark;
  R.report = { move: m, mark, before: v.evals[base], after: v.evals[i], fen: v.fens[i] };
  R.tries++;
  if (!isFaultKind(mark.k)) close(true);
  else if (R.tries < TRIES) R.state = 'retry';
  else close(false);
  show();
}
/** Fin d'une position : la réponse est enregistrée aussitôt, pour survivre à une page fermée. */
function close(found) {
  const success = found && !R.hint;
  R.state = found ? 'right' : 'wrong';
  R.seen++;
  if (success) R.good++;
  if (!game) saveAgenda(answer(agenda(), item().id, success, today()));
}
function retry() {
  const v = S.vari;
  v.at = base;
  v.moves.length = base;
  v.fens.length = v.evals.length = v.marks.length = base + 1;
  R.report = null;
  R.state = 'find';
  show();
}
function next() {
  R.at++;
  begin();
}
function drop() {
  saveAgenda(forget(agenda(), item().id));
  R.list = R.list.filter(x => x !== item());
  begin();
}

/* ---------- Affichage ---------- */
function show(anim) {
  if (R.state !== 'end') drawBoard(anim);
  show.light();
}
show.light = () => {
  const v = S.vari,
    best = v?.evals[base]?.pv[0],
    end = R.state === 'end';
  if (!end) {
    const missed = R.report && best !== uciOf(R.report.move);
    v.arrow =
      R.state === 'wrong' || (R.state === 'right' && missed)
        ? best
        : R.state === 'find' && R.hint && best
          ? best.slice(0, 2)
          : null;
    drawEval();
  }
  $('gauge').hidden = true; // elle donnerait la réponse
  const empty = end && !v; // aucune position : le message occupe seul la page
  document.querySelector('.board-col').hidden = empty;
  document.body.classList.toggle('alone', empty);
  $('forget').parentElement.hidden = $('flip').hidden = end;
  $('forget').disabled = R.state === 'judge';
  $('progress').textContent = end || !R.list.length ? '' : `Position ${R.at + 1} sur ${R.list.length}`;
  const wide = $('wide'),
    last = R.at >= R.list.length - 1;
  wide.textContent =
    {
      find: 'Un indice',
      judge: 'Un indice',
      retry: 'Réessayer',
      stuck: 'Un indice',
      end: "Aller à l'entraînement",
    }[R.state] ?? (last ? 'Voir le résultat' : 'Position suivante');
  wide.disabled = R.state === 'judge' || R.state === 'stuck' || (R.state === 'find' && R.hint);
  for (const [box, top] of [
    [$('pTop'), true],
    [$('pBot'), false],
  ]) {
    const white = S.flip === top;
    box.replaceChildren(el('i', white ? '' : 'b'), el('b', '', top ? 'Adversaire' : S.user || 'Toi'));
  }
  panel();
};
const when = () => {
  const n = daysToNext(agenda(), today());
  return n === null ? '' : `Prochaine révision ${n === 1 ? 'demain' : `dans ${n} jours`}.`;
};
function panel() {
  const out = [],
    p = (text, cls) => out.push(el('p', cls, text)),
    r = R.report,
    v = S.vari;
  if (R.state === 'end') {
    out.push(el('h2', '', R.seen ? `${R.good} sur ${R.seen}` : "Rien à revoir aujourd'hui"));
    if (game && R.seen) p('Ces positions reviendront demain, pour vérifier que tu les as retenues.');
    else p(when() || 'Analyse une partie : tes fautes viendront ici.');
    if (!v) {
      const acts = el('p', 'acts'),
        link = el('a', 'main', 'Analyser une partie');
      link.href = '../';
      acts.append(link);
      out.push(acts);
    }
  } else if (R.state === 'stuck') {
    out.push(el('h2', 'bad', 'Le moteur ne répond pas'));
    p('Recharge la page, ou essaie un navigateur à jour.');
  } else if (R.state === 'find' || R.state === 'judge') {
    const played = replay(v.fens[base], [item().played], 1)[0];
    out.push(el('h2', '', `Tu as joué ${moveNo(v.fens[base])} ${san(played.san)} ici. Trouve mieux.`));
    if (R.state === 'judge') p('Stockfish regarde ton coup.');
    else {
      p(`Tu as les ${played.color === 'w' ? 'Blancs' : 'Noirs'}.${R.tries ? " C'est ton dernier essai." : ''}`);
      if (R.hint)
        p(
          v.evals[base]
            ? 'La pièce à jouer est entourée. Avec un indice, la position compte comme ratée.'
            : 'Stockfish réfléchit…',
        );
    }
  } else {
    const K = KIND[r.mark.k],
      best = replay(v.fens[base], r.before.pv, 1)[0],
      h = el('h2', K[2], `${moveNo(v.fens[base])} ${san(r.move.san)}${K[1]}`);
    h.append(`  ${K[0]}`);
    out.push(h);
    const joke = S.fun && remark({ kind: r.mark.k, mine: true, ply: base + R.tries, mates: r.move.san.endsWith('#') });
    if (joke) p(joke, 'pen');
    if (R.state === 'right') {
      p(R.hint ? 'Trouvé, mais avec un indice : elle reviendra demain.' : 'Bien mieux.');
      if (best && best.san !== r.move.san)
        p(`Stockfish préférait ${san(best.san)} (flèche bleue), avec peu de différence.`);
    } else {
      // Au premier échec, on explique sans donner le coup.
      if (R.state === 'retry' && r.mark.had) p('Il y avait un mat forcé.');
      else whyBad(r.move, r.fen, r.mark, r.before, r.after, san).forEach(t => p(t));
      if (R.state === 'wrong' && best && !r.mark.had) p(`Il fallait jouer ${san(best.san)} (flèche bleue).`);
      if (R.state === 'wrong') p('Elle reviendra demain.');
    }
  }
  $('say').replaceChildren(...out);
}

/* ---------- Commandes ---------- */
$('wide').onclick = () => {
  if (R.state === 'end') location.href = '../entrainement/';
  else if (R.state === 'retry') retry();
  else if (R.state === 'find') {
    R.hint = true;
    show.light();
  } else next();
};
$('flip').onclick = () => {
  S.flip = !S.flip;
  show();
};
$('forget').onclick = drop;
initInput({ movesFrom, play });
initSound();
document.body.classList.toggle('serious', !S.fun);
showCount();
begin();
