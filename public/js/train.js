// Entraînement : jouer une position contre Stockfish, avec un avis après chaque coup.
import { Chess } from '../vendor/chess-1.4.0.js';
import { $, el, S, store } from './state.js';
import { fetchMonth, fetchMonths } from './chesscom.js';
import { evaluateLive, stopLive } from './engine.js';
import { judge, KIND, winning } from './judge.js';
import { loadBook, opening } from './book.js';
import { fromPgn } from './pgn.js';
import { remark } from './humour.js';
import { replay, whyBad } from './explain.js';
import { createRepertoire, inSlices, key, pickWeighted, pointsText, uciOf } from './repertoire.js';
import { evalOf, moveNo, san } from './view.js';
import { drawBoard, drawEval } from './board.js';
import { initInput } from './input.js';
import { faultSound, initSound } from './sound.js';
import { extend, gameOver, newLine } from './variation.js';
import { addFault, dueToday } from './revision.js';
import { agenda, saveAgenda, showCount, today } from './agenda.js';

const START = new Chess().fen();
const CLASSICS = [
  ['Gambit dame', 'w', 'd2d4 d7d5 c2c4'],
  ['Système de Londres', 'w', 'd2d4 d7d5 c1f4'],
  ['Partie italienne', 'w', 'e2e4 e7e5 g1f3 b8c6 f1c4'],
  ['Partie espagnole', 'w', 'e2e4 e7e5 g1f3 b8c6 f1b5'],
  ['Partie anglaise', 'w', 'c2c4'],
  ['Défense française', 'b', 'e2e4 e7e6'],
  ['Défense sicilienne', 'b', 'e2e4 c7c5'],
  ['Défense Caro-Kann', 'b', 'e2e4 c7c6'],
  ['Défense scandinave', 'b', 'e2e4 d7d5'],
  ['Défense slave', 'b', 'd2d4 d7d5 c2c4 c7c6'],
  ['Défense est-indienne', 'b', 'd2d4 g8f6 c2c4 g7g6'],
];
const wait = ms => new Promise(r => setTimeout(r, ms));

const T = {
  phase: 'setup', // 'setup' : on prépare la position ; 'play' : on joue
  state: 'me', // en jeu : 'me', 'judge', 'pause', 'opp', 'over', 'stuck'
  color: 'w',
  foe: store.get('foe', 'mine'),
  always: store.get('always', false), // flèche visible avant de jouer
  from: 0, // nombre de coups de préparation
  run: 0, // change à chaque action, pour ignorer les réponses en retard
  report: null, // avis sur mon dernier coup
  source: '', // d'où vient la réponse adverse
  hint: 0,
  good: 0, // coups corrects, sur `all` coups jugés, essais compris
  all: 0,
  seen: new Map(), // réponses déjà proposées, pour varier
  demo: null, // variante mise de côté pendant une démonstration
  rep: { replies: new Map(), openings: [] },
  loading: false,
};
const line = () => T.demo ?? S.vari;
const turn = (v = S.vari) => v.fens[v.at].split(' ')[1];
const setLine = (ucis, at = ucis.length) => {
  S.vari = Object.assign(newLine(START, ucis), { arrow: null, allBadges: true });
  S.vari.at = Math.min(at, S.vari.moves.length);
};

/** Oublie tout ce qui suit la position affichée. */
function cut(v) {
  v.moves.length = v.at;
  v.fens.length = v.evals.length = v.marks.length = v.at + 1;
}

/* ---------- Évaluation ---------- */
let pending = null; // { fen, job } : évite de relancer ou d'annuler un calcul utile
async function assess(v, i) {
  if (v.evals[i]) return true;
  const fen = v.fens[i],
    over = gameOver(fen);
  if (over) v.evals[i] = { over, pv: [] };
  else {
    if (pending?.fen !== fen) pending = { fen, job: evaluateLive(fen, () => {}, { depth: 18, ms: 1300 }) };
    const r = await pending.job;
    if (pending?.fen === fen) pending = null;
    if (!r || v.fens[i] !== fen) return false;
    v.evals[i] = r;
  }
  return true;
}
function halt() {
  T.run++;
  pending = null;
  stopLive();
  endDemo();
}

/* ---------- Déroulement ---------- */
function begin() {
  halt();
  T.phase = 'play';
  T.from = S.vari.at;
  cut(S.vari);
  S.vari.marks = [];
  T.good = T.all = 0;
  T.report = null;
  T.source = '';
  S.flip = T.color === 'b';
  next();
}
/** Passe la main à celui dont c'est le tour. */
function next(anim) {
  const v = S.vari;
  T.hint = 0;
  v.arrow = null;
  if (gameOver(v.fens[v.at])) {
    v.evals[v.at] = { over: gameOver(v.fens[v.at]), pv: [] };
    T.state = 'over';
    return show(anim);
  }
  if (turn() !== T.color) return reply(anim);
  T.state = 'me';
  show(anim);
  const run = T.run;
  assess(v, v.at)
    .then(() => run === T.run && show.light())
    .catch(() => run === T.run && stuck());
}
function stuck() {
  T.state = 'stuck';
  show();
}
/** Mon coup vient d'être joué : on l'évalue, puis l'adversaire répond, sauf en cas de vraie faute. */
async function myMove(move, dragged) {
  const v = S.vari;
  if (T.demo) endDemo();
  // Un calcul en cours sur la position de départ reste utile ; seul un retour en arrière l'annule.
  const run = ++T.run,
    i = v.at + 1;
  const m = extend(v, move.uci);
  if (!m) return;
  T.state = 'judge';
  T.report = null;
  T.source = '';
  T.hint = 0;
  v.arrow = null;
  show({ move: m, dragged });
  try {
    if (!(await assess(v, i - 1)) && !(await assess(v, i - 1))) return;
    if (run !== T.run || !(await assess(v, i)) || run !== T.run) return;
  } catch {
    return run === T.run && stuck();
  }
  const book = opening(v.fens.slice(0, i + 1));
  v.marks[i] = judge(m, v.fens[i - 1], v.evals[i - 1], v.evals[i], {
    last: v.moves[i - 2],
    beforeLast: v.evals[i - 2],
    book: book.plies >= i,
  });
  T.all++;
  if (!['inacc', 'err', 'blun', 'miss'].includes(v.marks[i].k)) T.good++;
  T.report = {
    i,
    move: m,
    mark: v.marks[i],
    name: book.name,
    before: v.evals[i - 1],
    after: v.evals[i],
    fen: v.fens[i],
  };
  if (['err', 'blun', 'miss'].includes(v.marks[i].k)) {
    T.state = 'pause';
    faultSound();
    const ucis = v.moves
      .slice(0, i - 1)
      .map(uciOf)
      .join(' ');
    saveAgenda(addFault(agenda(), { id: key(v.fens[i - 1]), ucis, played: uciOf(m), kind: v.marks[i].k }, today()));
    return show();
  }
  if (v.evals[i].over) return next();
  T.state = 'opp';
  show();
  await wait(arrowNow() ? 1900 : 1100); // le temps de voir le verdict sur l'échiquier
  if (run === T.run) reply();
}
/** Coup de l'adversaire, selon le style choisi. */
async function reply(anim) {
  const v = S.vari,
    run = T.run,
    fen = v.fens[v.at],
    k = key(fen);
  T.state = 'opp';
  show(anim);
  let uci;
  const seen = T.seen.get(k) ?? {};
  try {
    const known = T.foe === 'mine' && T.rep.replies.get(k);
    if (known) {
      uci = pickWeighted(
        Object.entries(known).map(([uci, w]) => ({ uci, w })),
        seen,
      );
      const all = Object.values(known).reduce((a, b) => a + b, 0),
        n = known[uci];
      T.source =
        all === 1
          ? 'Réponse vue dans ta seule partie arrivée ici.'
          : `Réponse vue dans ${n} de tes ${all} parties arrivées ici.`;
      await wait(500);
    } else if (T.foe === 'best') {
      await assess(v, v.at);
      uci = v.evals[v.at]?.pv[0];
      T.source = 'Réponse de Stockfish, au maximum.';
    } else {
      pending = null;
      const r = await evaluateLive(fen, () => {}, { depth: 14, ms: 900, multi: 6 });
      if (run !== T.run || !r) return;
      uci = plausible(r.lines, fen, seen);
      T.source =
        T.foe === 'mine' && T.rep.replies.size
          ? 'Tes adversaires ne sont jamais allés ici : Stockfish improvise.'
          : 'Réponse au choix de Stockfish, pas forcément la meilleure.';
    }
  } catch {
    return run === T.run && stuck();
  }
  if (run !== T.run || !uci) return;
  T.seen.set(k, { ...seen, [uci]: (seen[uci] || 0) + 1 });
  const m = extend(v, uci);
  if (m) next({ move: m });
}
/* Un coup correct parmi les meilleurs, au hasard : les moins bons sortent moins souvent. */
function plausible(lines, fen, seen) {
  const white = fen.split(' ')[1] === 'w',
    chance = l => {
      const w = winning(l.mate != null ? Math.sign(l.mate) * 2000 : l.cp);
      return white ? w : 100 - w;
    };
  const best = Math.max(...lines.map(chance));
  return pickWeighted(
    lines.filter(l => best - chance(l) <= 9).map(l => ({ uci: l.pv[0], w: Math.exp((chance(l) - best) / 5) })),
    seen,
  );
}
/** Revient juste avant mon dernier coup. */
function retake() {
  const i = T.report?.i;
  if (!i) return;
  halt();
  S.vari.at = i - 1;
  cut(S.vari);
  T.report = null;
  T.source = 'Coup repris. À toi de jouer.';
  next();
}
function goOn() {
  T.run++;
  reply();
}
function restart() {
  halt();
  S.vari.at = T.from;
  begin();
}
function toSetup() {
  halt();
  S.vari.at = T.from;
  setLine(S.vari.moves.slice(0, T.from).map(uciOf));
  T.phase = 'setup';
  show();
}
/** Joue sur l'échiquier ce que permet mon coup, puis revient. */
let demoTimer;
function demo() {
  const r = T.report;
  if (!r || T.demo) return;
  T.demo = S.vari;
  S.vari = Object.assign(newLine(r.fen, r.after.pv.slice(0, 8)), { arrow: null, last: r.move });
  const step = () => {
    demoTimer = setTimeout(() => {
      const v = S.vari;
      if (!T.demo || v.at >= v.moves.length) return;
      v.at++;
      show({ move: v.moves[v.at - 1] });
      step();
    }, 950);
  };
  show();
  step();
}
function endDemo() {
  clearTimeout(demoTimer);
  if (!T.demo) return;
  S.vari = T.demo;
  T.demo = null;
}
function hint() {
  if (T.state !== 'me') return;
  T.hint = Math.min(2, T.hint + 1);
  show.light();
}

/* ---------- Échiquier ---------- */
function movesFrom(sq) {
  const v = S.vari;
  if (T.demo) return [];
  if (T.phase === 'play' && (turn() !== T.color || v.at < T.from || T.state === 'judge' || T.state === 'opp'))
    return [];
  return new Chess(v.fens[v.at])
    .moves({ square: sq, verbose: true })
    .map(m => ({ uci: uciOf(m), to: m.to, capture: !!m.captured, promotion: m.promotion }));
}
function play(move, dragged) {
  if (T.phase === 'play') return myMove(move, dragged);
  const m = extend(S.vari, move.uci);
  show(m && { move: m, dragged });
}
function step(d) {
  const v = S.vari;
  if (T.state === 'judge' || T.state === 'opp') return;
  const at = Math.max(0, Math.min(v.moves.length, v.at + d));
  if (at === v.at) return;
  clearTimeout(demoTimer);
  const back = at < v.at,
    move = v.moves[back ? at : at - 1];
  v.at = at;
  if (!T.demo) v.arrow = null;
  T.hint = 0;
  show({ move, back });
}

/* ---------- Affichage ---------- */
/** Flèche à montrer : le coup qu'il fallait jouer, ou celui à jouer si on l'a demandé. */
function arrowNow() {
  const v = S.vari,
    r = T.report;
  if (T.phase !== 'play' || T.demo) return null;
  if (r && r.i === v.at) {
    // Je viens de jouer : on montre mieux, s'il y avait mieux.
    const best = r.before.pv[0];
    return ['best', 'only', 'book', 'brill', 'top'].includes(r.mark.k) || best === uciOf(r.move) ? null : best;
  }
  if (T.state !== 'me' || v.at < v.moves.length) return null;
  const best = v.evals[v.at]?.pv[0];
  if (!best) return null;
  return T.always || T.hint === 2 ? best : T.hint === 1 ? best.slice(0, 2) : null;
}
function show(anim) {
  drawBoard(anim);
  show.light();
}
show.light = () => {
  S.vari.arrow = arrowNow();
  drawEval();
  if (T.phase === 'setup') $('gauge').hidden = true;
  players();
  const held = document.activeElement?.closest?.('.sheet [data-act]')?.dataset.act;
  $('setup').hidden = T.phase !== 'setup';
  const due = dueToday(agenda(), today()).length;
  $('review').hidden = T.phase !== 'setup' || !due;
  $('review').firstElementChild.textContent = `À revoir aujourd'hui : ${due} position${due > 1 ? 's' : ''}`;
  $('played').hidden = T.phase === 'setup';
  if (T.phase === 'setup') setupPanel();
  else playPanel();
  if (held) document.querySelector(`.sheet [data-act="${held}"]`)?.focus({ preventScroll: true });
  const wide = $('wide');
  const [label, off] =
    T.phase === 'setup'
      ? ['Commencer', false]
      : T.demo
        ? ['Fin de la démo', false]
        : T.state === 'pause'
          ? ['Reprendre mon coup', false]
          : T.state === 'over'
            ? ['Recommencer', false]
            : [
                T.hint ? 'Montrer le coup' : 'Un indice',
                T.state !== 'me' || T.always || T.hint > 1 || S.vari.at < S.vari.moves.length,
              ];
  wide.textContent = label;
  wide.disabled = off;
};
function players() {
  const names = { mine: 'Comme tes adversaires', wild: 'Imprévisible', best: 'Sans pitié' };
  for (const [box, color] of [
    [$('pTop'), S.flip ? 'w' : 'b'],
    [$('pBot'), S.flip ? 'b' : 'w'],
  ])
    box.replaceChildren(
      el('i', color === 'w' ? '' : 'b'),
      el('b', '', color === T.color ? S.user || 'Toi' : 'Stockfish'),
      el('span', '', color === T.color ? '' : names[T.foe]),
    );
}
const button = (label, act, fn, cls) => {
  const b = el('button', cls, label);
  b.type = 'button';
  b.dataset.act = act;
  b.onclick = fn;
  return b;
};
const names = v => opening(v.fens.slice(0, v.at + 1)).name;
function moveRow(v, from = 0) {
  const row = el('p', 'line');
  v.moves.forEach((m, j) => {
    const i = j + 1,
      k = v.marks[i]?.k,
      white = m.color === 'w';
    const b = button(
      (white || !j ? moveNo(v.fens[j]) + ' ' : '') + san(m.san) + (KIND[k]?.[1] || ''),
      'm' + i,
      () => step(i - S.vari.at),
      [i === v.at && 'on', i <= from && 'prep', KIND[k]?.[2]].filter(Boolean).join(' '),
    );
    if (i === v.at) b.setAttribute('aria-current', 'true');
    row.append(b);
  });
  return row;
}

function setupPanel() {
  const v = S.vari,
    say = $('say');
  say.replaceChildren(
    el('h2', '', v.at ? names(v) || 'Ta position' : 'Quelle position veux-tu travailler ?'),
    el(
      'p',
      '',
      v.at
        ? `Tu joueras les ${T.color === 'w' ? 'Blancs' : 'Noirs'}. Continue sur l'échiquier pour aller plus loin, ou commence.`
        : "Choisis une ouverture, ou joue les coups des deux camps sur l'échiquier.",
    ),
  );
  if (v.moves.length) say.append(moveRow(v));
  const acts = el('p', 'acts');
  if (v.at) {
    const id = v.moves.slice(0, v.at).map(uciOf).join(' '),
      kept = store.get('positions', []).some(p => p.ucis === id && p.color === T.color);
    const keep = button(kept ? 'Position gardée' : 'Garder cette position', 'keep', () => keepPosition());
    keep.disabled = kept;
    acts.append(
      keep,
      button('Effacer', 'clear', () => {
        setLine([]);
        show();
      }),
    );
    say.append(acts);
  }
  document.querySelectorAll('[name=color]').forEach(r => (r.checked = r.value === T.color));
  document.querySelectorAll('[name=foe]').forEach(r => (r.checked = r.value === T.foe));
  const games = [...T.rep.replies.values()].length;
  $('foeNote').textContent = T.loading
    ? 'Lecture de tes parties…'
    : games
      ? 'Rejoue les coups que tes adversaires ont vraiment joués, puis improvise.'
      : S.user
        ? 'Aucune partie trouvée : Stockfish improvisera.'
        : 'Indique ton pseudo dans « Mes parties » pour en profiter. Sinon, Stockfish improvise.';
  const list = (box, items) => {
    $(box).hidden = !items.length;
    $(box).lastElementChild.replaceChildren(...items);
  };
  const load = (color, ucis) => {
    T.color = color;
    S.flip = color === 'b';
    setLine(ucis);
    show();
    if (matchMedia('(max-width:860px)').matches) scrollTo({ top: 0 });
  };
  const choice = (name, color, ucis, detail, act) => {
    const b = button('', act, () => load(color, ucis));
    b.append(el('i', color === 'w' ? '' : 'b'), el('b', '', name));
    if (detail) b.append(el('small', '', detail));
    return b;
  };
  /** Une ouverture jouée et, s'il existe, l'endroit où elle fait perdre le plus de points. */
  const played = (o, i) => {
    const b = choice(o.name, o.color, o.ucis, `${o.games} parties, ${o.won} gagnée${o.won > 1 ? 's' : ''}`, 'o' + i);
    if (!o.weak) return b;
    const { ucis, games, points, before } = o.weak,
      after = `${moveNo(before)} ${san(o.weak.san)}`,
      row = el('div', 'played'),
      weak = el('p', 'weak'),
      go = button("S'entraîner là", 'w' + i, () => {
        T.foe = 'mine';
        load(o.color, ucis);
      });
    go.setAttribute('aria-label', `S'entraîner là : ${o.name}, après ${after}`);
    weak.append(el('span', '', `Point faible : après ${after}, ${pointsText(points)} sur ${games} parties.`), go);
    row.append(b, weak);
    return row;
  };
  list(
    'kept',
    store.get('positions', []).map((p, i) => {
      const row = el('span', 'keep'),
        x = button('✕\uFE0E', 'x' + i, () => {
          store.set(
            'positions',
            store.get('positions', []).filter((_, j) => j !== i),
          );
          show.light();
        });
      x.setAttribute('aria-label', `Oublier ${p.name}`);
      row.append(choice(p.name, p.color, p.ucis.split(' '), '', 'k' + i), x);
      return row;
    }),
  );
  list(
    'mine',
    T.rep.openings
      .filter(o => o.games > 1)
      .slice(0, 6)
      .map(played),
  );
  list(
    'classics',
    CLASSICS.map(([name, color, ucis], i) => choice(name, color, ucis.split(' '), '', 'c' + i)),
  );
}
function keepPosition() {
  const v = T.phase === 'setup' ? S.vari : line(),
    at = v.at,
    m = v.moves[at - 1];
  if (!m) return;
  const name = `${names(v) || 'Position'}, après ${moveNo(v.fens[at - 1])} ${san(m.san)}`,
    ucis = v.moves.slice(0, at).map(uciOf).join(' ');
  store.set(
    'positions',
    [
      { name, color: T.color, ucis },
      ...store.get('positions', []).filter(p => p.ucis !== ucis || p.color !== T.color),
    ].slice(0, 40),
  );
  show.light();
}

function playPanel() {
  const say = $('say'),
    v = S.vari,
    r = T.report,
    out = [],
    p = (text, cls) => out.push(el('p', cls, text)),
    acts = el('p', 'acts');
  if (T.demo) {
    out.push(el('h2', '', `Ce que permet ${san(r.move.san)}`));
    out.push(moveRow(v));
    if (v.at === v.moves.length) p(`Évaluation au bout du compte : ${evalOf(r.after)}.`);
    acts.append(button('Fin de la démo', 'demo', stopDemo, 'main'));
  } else if (T.state === 'stuck') {
    out.push(el('h2', 'bad', 'Le moteur ne répond pas'));
    p('Recharge la page, ou essaie un navigateur à jour.');
  } else if (T.state !== 'over' && v.at < v.moves.length) {
    out.push(el('h2', '', 'Retour en arrière'));
    p(
      v.at >= T.from && turn() === T.color
        ? "Joue un autre coup pour repartir d'ici."
        : "Avance ou recule jusqu'à un de tes coups pour en essayer un autre.",
    );
  } else {
    if (r) {
      const K = KIND[r.mark.k],
        h = el('h2', K[2], `${moveNo(r.move.before)} ${san(r.move.san)}${K[1]}`),
        bad = ['inacc', 'err', 'blun', 'miss'].includes(r.mark.k),
        best = replay(r.move.before, r.before.pv, 1)[0];
      h.append(`  ${K[0]}`);
      out.push(h);
      const joke =
        S.fun &&
        remark({
          kind: r.mark.k,
          mine: true,
          ply: r.i,
          queenLost: bad && replay(r.fen, r.after.pv, 1)[0]?.captured === 'q' && r.move.captured !== 'q',
          mateMissed: r.mark.k === 'miss' && r.mark.had,
          mates: r.move.san.endsWith('#'),
        });
      if (joke) p(joke, 'pen');
      if (bad) {
        if (T.state === 'pause' && best && !r.mark.had) p(`Il fallait jouer ${san(best.san)} (flèche bleue).`);
        whyBad(r.move, r.fen, r.mark, r.before, r.after, san).forEach(t => p(t));
        if (T.state !== 'pause' && best) p(`${san(best.san)} était plus précis.`);
      } else if (r.mark.k === 'book') p(r.name ? `Coup connu, ${r.name}.` : 'Coup connu de la théorie.');
      else if (r.mark.k === 'brill') p('Un sacrifice qui fonctionne : du matériel offert pour une bonne position.');
      else if (r.mark.k === 'top') p('Le seul bon coup : les autres étaient nettement moins bons.');
      else if (r.mark.k === 'only') p("C'était le seul coup légal.");
      else if (r.mark.k === 'best') p("C'est aussi le choix de Stockfish.");
      else if (best) p(`Ça tient. Stockfish préférait ${san(best.san)}, avec peu de différence.`);
      if (T.state === 'pause') {
        p("Reprends ton coup, ou continue pour voir comment t'en sortir.");
        acts.append(button('Reprendre mon coup', 'retake', retake, 'main'));
        if (r.after.pv.length) acts.append(button('Voir pourquoi', 'why', demo));
        acts.append(button('Continuer', 'on', goOn));
      } else if (T.state === 'me') acts.append(button('Reprendre mon coup', 'retake', retake));
    } else if (T.state === 'judge') out.push(el('h2', '', `${san(v.moves[v.at - 1].san)}…`));
    else if (!v.moves.length || v.at === T.from) out.push(el('h2', '', names(v) || "C'est parti"));
    else out.push(el('h2', '', 'À toi de jouer'));

    if (T.state === 'judge') p('Stockfish regarde ton coup.');
    else if (T.state === 'opp') p("L'adversaire réfléchit.");
    else if (T.state === 'over') {
      const over = gameOver(v.fens[v.at]);
      if (over === 'mate')
        p(turn() === T.color ? 'Échec et mat. Tu connais la position maintenant.' : 'Échec et mat. Bien joué !');
      else p('Partie nulle.');
    } else if (T.state === 'me') {
      const last = v.moves[v.at - 1],
        e = v.evals[v.at];
      if (last && v.at > T.from && last.color !== T.color) p(`L'adversaire joue ${san(last.san)}. ${T.source}`, 'foe');
      else p(T.source || `Tu as les ${T.color === 'w' ? 'Blancs' : 'Noirs'}. À toi de jouer.`);
      if (T.hint && !e) p('Stockfish réfléchit…');
      else if (T.hint) {
        const m = replay(v.fens[v.at], e.pv, 1)[0],
          what = { p: 'un pion', n: 'un cavalier', b: 'un fou', r: 'une tour', q: 'ta dame', k: 'ton roi' };
        p(
          T.hint === 1
            ? `Indice : regarde du côté de ${what[m.piece]}.`.replace('de un', "d'un").replace('de une', "d'une")
            : `Stockfish jouerait ${san(m.san)} (flèche bleue).`,
        );
      }
    }
  }
  if (acts.children.length) out.push(acts);
  say.replaceChildren(...out);

  const full = line();
  $('score').textContent = T.all
    ? `${T.good} bon${T.good > 1 ? 's' : ''} coup${T.good > 1 ? 's' : ''} sur ${T.all}`
    : "Aucun coup joué pour l'instant";
  $('history').replaceChildren(...(T.demo ? [] : [moveRow(full, T.from)]));
}
function stopDemo() {
  endDemo();
  show();
}

/* ---------- Mes parties ---------- */
async function loadGames() {
  const local = store.get('imported', []).map(fromPgn);
  let count = 0;
  await loadBook();
  show.light();
  if (!S.user) return;
  T.loading = true;
  const rep = createRepertoire(S.user, opening);
  const read = async games => {
    count += games.length;
    await inSlices(games, rep.add);
    T.rep = { replies: rep.replies, openings: rep.openings() };
    if (T.phase === 'setup') show.light();
  };
  await read(local);
  try {
    const months = (await fetchMonths(S.user)).slice(-6).reverse();
    for (const m of months) {
      if (count >= 300) break;
      await read(await fetchMonth(S.user, m));
    }
  } catch {
    /* on garde ce qui a pu être lu */
  }
  T.loading = false;
  if (T.phase === 'setup') show.light();
}

/* ---------- Commandes ---------- */
function command(a) {
  if (a === 'prev') step(-1);
  else if (a === 'next') step(1);
  else if (a === 'flip') {
    S.flip = !S.flip;
    show();
  } else if (a === 'wide') {
    if (T.phase === 'setup') begin();
    else if (T.demo) stopDemo();
    else if (T.state === 'pause') retake();
    else if (T.state === 'over') restart();
    else hint();
  }
}
document.querySelector('.nav').onclick = e => {
  const b = e.target.closest('button');
  if (b) command(b.dataset.go);
};
document.querySelectorAll('[name=color]').forEach(r => {
  r.onchange = () => {
    T.color = r.value;
    S.flip = T.color === 'b';
    show();
  };
});
document.querySelectorAll('[name=foe]').forEach(r => {
  r.onchange = () => {
    T.foe = r.value;
    store.set('foe', T.foe);
    players();
  };
});
$('always').checked = T.always;
$('always').onchange = e => {
  T.always = e.target.checked;
  store.set('always', T.always);
  show.light();
};
showCount();
$('restart').onclick = restart;
$('change').onclick = toSetup;
$('keepNow').onclick = () => {
  endDemo();
  keepPosition();
  $('keepNow').textContent = 'Position gardée';
  setTimeout(() => ($('keepNow').textContent = 'Garder la position'), 1800);
};
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input')) return;
  const a = { ArrowLeft: 'prev', ArrowRight: 'next', f: 'flip' }[e.key];
  if (a) {
    e.preventDefault();
    command(a);
  }
});
initInput({ movesFrom, play });
initSound();
document.body.classList.toggle('serious', !S.fun);

// Position envoyée par « S'entraîner d'ici ».
const sent = store.get('train', null);
store.del('train');
setLine(sent?.ucis ?? []);
if (sent) T.color = sent.color;
S.flip = T.color === 'b';
show();
loadGames();
