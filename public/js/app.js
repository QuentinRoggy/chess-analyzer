// Point d'entrée : relie l'interface, les parties du joueur et Stockfish.
import { $, el, S, savedUser, saveUser, store } from './state.js';
import { fromPgn, parseMoves, splitPgn } from './pgn.js';
import { apiGames } from './chesscom.js';
import { site } from './sites.js';
import { evaluate, stopEngines } from './engine.js';
import { accuracy, estimateRating, judge, KIND, winning } from './judge.js';
import { averageTime, hasteText, timeText } from './clock.js';
import { loadBook, opening } from './book.js';
import { gradeOf, remark } from './humour.js';
import { evalText, foe, isFault, isMine, line, lineText, meBlack, num, outcome, san, whiteCp } from './view.js';
import { drawBoard, drawPlayers } from './board.js';
import { dropVariation, explore, goTo, leave, movesFrom, sayVariation, setHooks, tryMove } from './explore.js';
import { initInput } from './input.js';
import { initSound } from './sound.js';
import { whyBad } from './explain.js';
import { cardOf } from './card.js';
import { initCard, openCard } from './share.js';
import { uciOf } from './repertoire.js';
import { addGame, faultsOf, ofGame } from './revision.js';
import { agenda, saveAgenda, showCount, today } from './agenda.js';

// « Partie de l'Opéra », Paris, 1858.
const EXAMPLE = fromPgn(`[White "Paul Morphy"]
[Black "Duc de Brunswick et comte Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`);

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/* ---------- Accueil : ni pseudo ni partie importée ---------- */
let welcome = !savedUser('chesscom') && !savedUser('lichess') && !store.get('imported', []).length;
function closeWelcome() {
  welcome = false;
  document.body.classList.remove('welcome');
}
const cleanName = text =>
  text
    .trim()
    .replace(/^.*\/(member|@)\//, '')
    .replace(/^@/, '');
document.body.classList.toggle('welcome', welcome);
$('hello').onsubmit = async e => {
  e.preventDefault();
  const user = cleanName($('first').value),
    b = $('enter');
  if (!user) return $('first').focus();
  S.user = user;
  b.disabled = true;
  b.textContent = 'Chargement…';
  const found = await loadUser();
  b.disabled = false;
  b.textContent = 'Voir mes parties';
  if (found === undefined) return; // un autre pseudo a été demandé entre-temps
  if (!found) {
    S.user = '';
    $('first').focus();
    return;
  }
  saveUser(user);
  $('user').value = user;
  document.body.classList.add('known');
};
$('example').onclick = () => {
  closeWelcome();
  select(EXAMPLE);
  if (!S.marks.length) analyse();
  scrollTo({ top: 0 });
};
$('helloImport').onclick = openImport;

/* ---------- Chargement des parties ---------- */
function addGames(list) {
  const seen = new Set(S.games.map(g => g.id));
  S.games.push(...list.filter(g => !seen.has(g.id) && seen.add(g.id)));
  S.games.sort((a, b) => b.date - a.date);
}
let loadId = 0;
/** Renvoie vrai si des parties ont été trouvées, rien si une autre demande a pris la suite. */
async function loadUser() {
  const id = ++loadId,
    user = S.user,
    from = site(),
    fresh = [];
  note();
  S.archives = [];
  $('load').disabled = true;
  $('load').textContent = 'Chargement…';
  try {
    const more = await from.first(user, fresh);
    if (id !== loadId) return;
    S.archives = more;
    if (!fresh.length) note(`Aucune partie publique trouvée pour ${user}.`, importBtn());
  } catch (e) {
    if (id !== loadId) return;
    if (e.status === 404) note(`Le joueur « ${user} » n'existe pas sur ${from.name}. Vérifie le pseudo.`);
    else if (e.status === 429)
      note(
        S.site === 'lichess'
          ? 'Lichess demande une pause : trop de demandes en peu de temps. Attends une minute, puis réessaie.'
          : 'Trop de demandes en peu de temps. Attends une minute, puis actualise.',
      );
    else
      note(
        `${from.name} ne répond pas pour l'instant${e.status ? ` (erreur ${e.status})` : ''}. Réessaie plus tard, ou importe un PGN.`,
        importBtn(),
      );
  }
  $('load').disabled = false;
  $('load').textContent = 'Actualiser';
  addGames(fresh);
  fillList();
  if (fresh.length && !S.busy) {
    closeWelcome();
    select(S.games[0]);
  }
  return fresh.length > 0;
}
async function loadOlder() {
  const b = $('older'),
    from = site(),
    id = loadId;
  b.disabled = true;
  b.textContent = 'Chargement…';
  try {
    const { games, more } = await from.next(S.user, S.archives);
    if (id === loadId) {
      S.archives = more;
      addGames(games);
    }
    b.textContent = site().older;
  } catch (e) {
    b.textContent =
      id !== loadId
        ? site().older
        : S.site === 'lichess' && e.status === 429
          ? 'Lichess demande une pause. Réessaie dans une minute'
          : 'Échec du chargement. Réessayer';
  }
  b.disabled = false;
  fillList(true);
}
function importBtn() {
  const b = el('button', '', 'Importer un PGN');
  b.onclick = openImport;
  return b;
}
function note(text, ...extra) {
  const n = $('note');
  n.hidden = !text;
  n.replaceChildren(...(text ? [text, ...extra] : []));
}

/* ---------- Menu des parties ---------- */
const day = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long' }),
  dayY = new Intl.DateTimeFormat('fr', { day: 'numeric', month: 'long', year: 'numeric' }),
  hour = new Intl.DateTimeFormat('fr', { hour: '2-digit', minute: '2-digit' });
function when(ms) {
  if (!ms) return '';
  const d = new Date(ms),
    n = new Date(),
    y = new Date(n);
  y.setDate(n.getDate() - 1);
  if (d.toDateString() === n.toDateString()) return `aujourd'hui à ${hour.format(d)}`;
  if (d.toDateString() === y.toDateString()) return `hier à ${hour.format(d)}`;
  return (d.getFullYear() === n.getFullYear() ? day : dayY).format(d);
}
function gameLabel(g) {
  const o = outcome(g),
    m = el('span', 'mark ' + o, { w: '1', l: '0', d: '½', x: '·' }[o]);
  m.setAttribute('role', 'img');
  m.setAttribute('aria-label', { w: 'Victoire', l: 'Défaite', d: 'Nulle', x: 'Résultat inconnu' }[o]);
  const w = el('span', 'who'),
    f = foe(g);
  if (!isMine(g)) {
    w.append(
      el('b', '', `${g.white.name} – ${g.black.name}`),
      el('small', '', g.id === EXAMPLE.id ? "partie d'exemple" : when(g.date) || 'partie importée'),
    );
    m.textContent = '·';
    m.className = 'mark';
    m.setAttribute('aria-label', 'Partie');
    return [m, w];
  }
  w.append(
    el('b', '', f.name + (f.rating ? ` (${f.rating})` : '')),
    el(
      'small',
      '',
      [meBlack(g) ? 'avec les Noirs' : 'avec les Blancs', g.speed, when(g.date)].filter(Boolean).join(', '),
    ),
  );
  return [m, w];
}
const touch = matchMedia('(pointer:coarse)').matches;
let shown = [],
  act = 0;
function fillList(keep) {
  const q = $('find').value.trim().toLowerCase(),
    done = store.get('done2', []);
  shown = S.games.filter(g => `${g.white.name} ${g.black.name}`.toLowerCase().includes(q));
  if (!keep) act = Math.max(0, shown.indexOf(S.game));
  $('games').replaceChildren(
    ...shown.map((g, i) => {
      const li = el('li');
      li.id = 'g' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', g === S.game);
      li.append(...gameLabel(g));
      if (done.some(k => k.startsWith(g.id + '|'))) li.append(el('span', 'done', 'analysée'));
      li.onclick = () => {
        closePop();
        select(g);
      };
      li.onpointermove = () => {
        if (act !== i) {
          act = i;
          hilite(false);
        }
      };
      return li;
    }),
  );
  if (!shown.length)
    $('games').append(
      el('li', 'none', q ? 'Aucun adversaire à ce nom dans les parties chargées.' : 'Aucune partie chargée.'),
    );
  $('older').hidden = !S.archives.length;
  hilite(!keep);
}
function hilite(scroll) {
  [...$('games').children].forEach((li, i) => li.classList.toggle('on', i === act && shown.length > 0));
  $('find').setAttribute('aria-activedescendant', shown.length ? 'g' + act : '');
  if (scroll) $('games').children[act]?.scrollIntoView({ block: 'nearest' });
}
function openPop() {
  $('pop').hidden = false;
  $('pick').setAttribute('aria-expanded', 'true');
  $('find').value = '';
  fillList();
  if (!touch) $('find').focus({ preventScroll: true });
}
function closePop(focus) {
  $('pop').hidden = true;
  $('pick').setAttribute('aria-expanded', 'false');
  if (focus) $('pick').focus();
}
$('pick').onclick = () => ($('pop').hidden ? openPop() : closePop());
$('find').oninput = () => {
  act = 0;
  fillList(true);
};
$('find').onkeydown = e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    act = Math.max(0, Math.min(shown.length - 1, act + (e.key === 'ArrowDown' ? 1 : -1)));
    hilite(true);
  } else if (e.key === 'Enter' && shown[act]) {
    closePop(true);
    select(shown[act]);
  }
};
$('pop').onkeydown = e => {
  if (e.key === 'Escape') closePop(true);
};
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.picker')) closePop();
});
$('older').onclick = loadOlder;

/* ---------- Analyse ---------- */
async function analyse() {
  if (S.busy) {
    cancel();
    return;
  }
  if (S.vari) leave();
  const run = ++S.run,
    g = S.game,
    key = g.id + '|' + S.level,
    active = () => run === S.run;
  S.busy = true;
  S.evals = [];
  S.marks = [];
  note();
  refresh();
  progress(0);
  const total = g.fens.length;
  let done = 0;
  const got = (i, r) => {
    S.evals[i] = r;
    progress(++done / total, done, total);
    grade();
    refresh();
  };
  await loadBook();
  if (!active()) return;
  S.book = opening(g.fens);
  if (g.over) got(total - 1, { over: g.over, pv: [] });
  try {
    await evaluate(g.over ? g.fens.slice(0, -1) : g.fens, S.level, got, active);
  } catch (e) {
    if (active()) {
      cancel();
      note(`${e.message} Recharge la page, ou essaie un navigateur à jour.`);
    }
    return;
  }
  if (!active()) return;
  S.busy = false;
  save(key);
  if (isMine(g) && g.fens[0] === START) {
    const faults = faultsOf(g.moves, g.fens, S.marks, meBlack(g) ? 'b' : 'w');
    saveAgenda(addGame(agenda(), faults, g.id, today()));
  }
  tab('report');
  refresh();
  fillList(true);
  if (S.ply) go(S.ply);
  else say();
}
function grade() {
  const { moves, fens } = S.game;
  moves.forEach((m, i) => {
    if (!S.evals[i] || !S.evals[i + 1] || (i && !S.evals[i - 1])) return;
    S.marks[i + 1] ??= judge(m, fens[i], S.evals[i], S.evals[i + 1], {
      last: moves[i - 1],
      beforeLast: S.evals[i - 1],
      book: i < S.book.plies,
    });
  });
}
function cancel() {
  S.run++;
  S.busy = false;
  stopEngines();
  S.evals = [];
  S.marks = [];
  refresh();
}
function save(key) {
  let done = store.get('done2', []).filter(k => k !== key);
  done.push(key);
  while (done.length > 40) store.del('b.' + done.shift());
  store.set('b.' + key, S.evals);
  store.set('done2', done);
}
function progress(f, done, total) {
  $('fill').style.transform = `scaleX(${f})`;
  $('goText').textContent = done ? `Arrêter ${done}/${total}` : 'Démarrage…';
}

/* ---------- Commentaires ---------- */
/** « 8… c6??  Gaffe » */
function titleOf(i) {
  const K = KIND[S.marks[i]?.k];
  return `${num(i)} ${san(S.game.moves[i - 1].san)}${K ? `${K[1]}  ${K[0]}` : ''}`;
}
/** Remarque du correcteur sur le coup i, ou null. */
function remarkOf(i) {
  const m = S.game.moves[i - 1],
    k = S.marks[i],
    reply = line(i, 1)[0];
  return remark({
    kind: k.k,
    mine: (m.color === 'b') === meBlack(S.game),
    ply: i,
    queenLost: isFault(i) && reply?.captured === 'q' && m.captured !== 'q',
    mateMissed: k.k === 'miss' && k.had,
    mates: m.san.endsWith('#'),
  });
}

/** Sous le grade : rejouer ses fautes, s'il y en a, et partager. */
function summaryActions(row) {
  const g = S.game,
    mistakes = ofGame(agenda(), g.id).length,
    share = el('button', '', 'Partager ma partie');
  if (mistakes) {
    const b = el('button', 'main', mistakes > 1 ? `Rejouer mes ${mistakes} fautes` : 'Rejouer ma faute');
    b.onclick = () => {
      store.set('replay', g.id);
      location.href = 'revision/#partie';
    };
    row.append(b);
  }
  share.id = 'share';
  share.onclick = shareGame;
  row.append(share);
}

function say() {
  const box = $('say'),
    i = S.ply,
    g = S.game;
  if (welcome) return; // le texte d'accueil est dans la page
  if (g && S.vari) return sayVariation(box);
  box.replaceChildren();
  if (!g) return;
  const p = (t, c) => {
    const e = el('p', c, t);
    box.append(e);
    return e;
  };
  if (!i) {
    const mineGame = isMine(g),
      o = outcome(g),
      h = { w: 'Tu as gagné', l: 'Tu as perdu', d: 'Partie nulle', x: 'Partie importée' }[o];
    box.append(el('h2', '', mineGame ? `${h} contre ${foe(g).name}` : `${g.white.name} contre ${g.black.name}`));
    if (S.busy)
      p(
        S.fun
          ? "Stockfish relit la partie. On l'entend soupirer."
          : 'Stockfish relit la partie. Les annotations arrivent au fur et à mesure.',
      );
    else if (!S.marks.length) p("Lance l'analyse pour voir où la partie s'est jouée.");
    else {
      const me = meBlack(g) ? 'b' : 'w',
        ms = g.moves.map((m, j) => m.color === me && S.marks[j + 1]).filter(Boolean),
        missed = ms.filter(m => m.k === 'miss').length;
      const rank = S.fun && mineGame && gradeOf(ms);
      if (rank) {
        const e = p('', 'pen grade');
        e.append(el('b', '', rank[0]), ' ' + rank[1]);
      }
      if (mineGame) summaryActions(p('', 'acts mine'));
      const turn = S.marks.reduce((b, m, j) => (isFault(j) && m.loss > (S.marks[b]?.loss ?? 0) ? j : b), 0);
      if (!turn) p("Aucune faute notable, d'un côté comme de l'autre.");
      else {
        const e = p((S.book.name ? S.book.name + '. ' : '') + 'Le tournant : '),
          b = el('button', '', `${num(turn)} ${san(g.moves[turn - 1].san)}`);
        b.onclick = () => go(turn);
        const black = g.moves[turn - 1].color === 'b',
          mine = mineGame && black === meBlack(g);
        e.append(
          b,
          (mine ? ', ta faute la plus coûteuse.' : `, la plus grosse faute de ${(black ? g.black : g.white).name}.`) +
            (mineGame && missed
              ? missed > 1
                ? ` Tu as manqué ${missed} occasions.`
                : ' Tu as manqué une occasion.'
              : ''),
        );
      }
      const haste =
        mineGame &&
        hasteText(g.times.filter((_, j) => g.moves[j].color === me && isFault(j + 1) && S.marks[j + 1].k !== 'inacc'));
      if (haste) p(haste);
    }
    return;
  }
  const m = g.moves[i - 1],
    k = S.marks[i],
    K = k && KIND[k.k];
  box.append(el('h2', K?.[2] || '', titleOf(i)));
  if (!k) {
    p(S.busy ? 'Analyse de ce coup en cours.' : 'Pas encore analysé.');
    return;
  }
  const bl = line(i - 1),
    best = bl[0] && san(bl[0].san);
  if (S.fun && isMine(g)) {
    const note = remarkOf(i);
    if (note) p(note, 'pen');
  }
  if (isFault(i)) {
    whyBad(m, g.fens[i], k, S.evals[i - 1], S.evals[i], san).forEach(t => p(t));
    if (best && !k.had) p(`Il fallait jouer ${best} (flèche bleue).`);
    if (bl.length > 1) p(`Suite conseillée : ${lineText(i - 1, bl)}`, 'ln');
  } else if (k.k === 'brill') p('Un sacrifice qui fonctionne : du matériel offert pour une bonne position.');
  else if (k.k === 'top') p('Le seul bon coup : les autres étaient nettement moins bons.');
  else if (k.k === 'book') p(S.book.name ? `Coup connu, ${S.book.name}.` : 'Coup connu de la théorie.');
  else if (k.k === 'only') p("C'était le seul coup légal.");
  else if (k.k === 'best') p(m.san.endsWith('#') ? 'Échec et mat.' : "C'est aussi le choix de Stockfish.");
  else if (best) p(`Stockfish préférait ${best}, avec peu de différence.`);
  if (!S.evals[i].over) p(`Évaluation : ${evalText(i)}`, 'ln');
  const time = g.times[i - 1];
  if (time != null && isFault(i) && isMine(g) && (m.color === 'b') === meBlack(g)) p(`Joué en ${timeText(time)}.`);
  if (!S.busy && bl[0] && bl[0].san !== m.san) {
    const acts = p('', 'acts'),
      see = el('button', 'main', 'Voir la suite'),
      take = el('button', '', 'Reprendre la main');
    see.onclick = () => {
      explore(i - 1, { ucis: S.evals[i - 1].pv, auto: true });
      showBoard();
    };
    take.onclick = () => {
      explore(i - 1);
      showBoard();
    };
    acts.append(see, take);
  }
}

/* ---------- Feuille de partie ---------- */
const PEN = 'M12 26C2 12 30 1 62 3S104 17 92 30 34 44 12 33 4 13 40 5';
function drawMoves() {
  const g = S.game,
    rows = [];
  let row;
  g.moves.forEach((m, j) => {
    if (m.color === 'w' || !row) {
      row = el('div', 'mv');
      row.append(el('span', '', num(j + 1).replace('…', '.')));
      if (m.color === 'b') row.append(el('span'));
      rows.push(row);
    }
    const b = el('button');
    b.dataset.i = j + 1;
    b.onclick = () => go(j + 1);
    row.append(b);
  });
  $('moves').replaceChildren(...rows);
  btns = [...$('moves').querySelectorAll('button')];
}
let btns = [];
function tab(name) {
  for (const [id, box] of [
    ['tabReport', 'report'],
    ['tabMoves', 'moves'],
  ]) {
    $(id).setAttribute('aria-selected', box === name);
    $(id).tabIndex = box === name ? 0 : -1;
    $(box).hidden = box !== name;
  }
}
function drawReport() {
  const g = S.game,
    of = c => S.marks.map((m, i) => ({ ...m, i })).filter((m, i) => i && g.moves[i - 1].color === c),
    sides = [of('w'), of('b')],
    row = (label, cells, cls) => {
      const tr = el('tr', cls),
        th = el('th', '', label);
      th.scope = 'row';
      tr.append(th, ...cells);
      return tr;
    };
  const acc = sides.map(ms => el('td', '', ms.length ? accuracy(ms) + ' %' : '–'));
  const elo = sides.map((ms, i) =>
    el('td', '', estimateRating(ms, +(i ? g.black : g.white).rating || +(i ? g.white : g.black).rating || 0) ?? '–'),
  );
  const pace = ['w', 'b'].map(c => averageTime(g.times.filter((_, i) => g.moves[i].color === c))),
    paceCells = pace.map(t => el('td', '', t === null ? '–' : timeText(t)));
  const rows = Object.entries(KIND)
    .filter(([k]) => k !== 'only')
    .map(([k, [, , , plural, sign]]) => {
      const cells = sides.map((ms, side) => {
        const hits = ms.filter(m => m.k === k || (k === 'best' && m.k === 'only')).map(m => m.i),
          td = el('td'),
          b = el('button', '', hits.length);
        b.disabled = !hits.length;
        b.setAttribute('aria-label', `${plural}, ${(side ? g.black : g.white).name} : ${hits.length}`);
        b.onclick = () => {
          go(hits.find(i => i > S.ply) ?? hits[0]);
          showBoard();
        };
        td.append(b);
        return td;
      });
      const icon = el('td', 'mid'),
        i = el('i', 'ic k-' + k, sign);
      i.setAttribute('aria-hidden', 'true');
      icon.append(i);
      return row(plural, [cells[0], icon, cells[1]]);
    });
  $('nameW').textContent = g.white.name;
  $('nameB').textContent = g.black.name;
  $('tally').tBodies[0].replaceChildren(
    row('Précision', [acc[0], el('td'), acc[1]], 'big'),
    row('Niveau estimé', [elo[0], el('td'), elo[1]], 'big'),
    ...(pace.some(t => t !== null) ? [row('Temps moyen par coup', [paceCells[0], el('td'), paceCells[1]], 'big')] : []),
    ...rows,
  );
}
/** Sur petit écran, remonte l'échiquier et son commentaire s'ils sont hors de vue. */
function showBoard() {
  if (!matchMedia('(max-width:860px)').matches) return;
  const top = $('pTop').getBoundingClientRect().top;
  if (top < 0 || $('say').getBoundingClientRect().top > innerHeight - 190) $('pTop').scrollIntoView({ block: 'start' });
}
function refresh() {
  const g = S.game;
  if (!g) return;
  btns.forEach((b, j) => {
    const k = S.marks[j + 1]?.k || '',
      key = k + S.fr;
    if (b.dataset.k === key) return;
    const was = b.dataset.k?.startsWith(k) && k;
    b.dataset.k = key;
    b.textContent = san(g.moves[j].san) + (KIND[k]?.[1] || '');
    b.className =
      (['bad', 'inacc'].includes(KIND[k]?.[2]) ? KIND[k][2] : '') +
      (was || !S.busy ? ' seen' : '') +
      (S.ply === j + 1 ? ' on' : '');
    if (KIND[k]) b.title = KIND[k][0];
    else b.removeAttribute('title');
    if (KIND[k]?.[2] === 'bad')
      b.insertAdjacentHTML(
        'beforeend',
        `<svg viewBox="0 0 104 38" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="${PEN}"/></svg>`,
      );
  });
  const N = g.moves.length,
    have = S.evals.length > 0;
  $('curve').hidden = !have;
  $('scrub').max = N;
  if (have) {
    let d = '',
      last = 50,
      end = 0;
    for (let i = 0; i <= N; i++) {
      if (S.evals[i]) {
        last = winning(whiteCp(i));
        end = i;
      } else if (i > end) break;
      d += `L${i} ${100 - last}`;
    }
    $('area').setAttribute('viewBox', `0 0 ${N} 100`);
    $('area').innerHTML =
      `<path d="M0 100${d}L${end} 100Z" fill="#fff"/><path d="M0 50H${N}" stroke="#8d97c9" vector-effect="non-scaling-stroke" stroke-dasharray="3 4"/>`;
    $('dots').replaceChildren(
      ...S.marks
        .map((m, i) => {
          if (!['err', 'blun', 'miss', 'brill'].includes(m.k)) return null;
          const o = el('i', 'k-' + m.k);
          o.style.left = (i / N) * 100 + '%';
          o.style.top = Math.max(7, Math.min(93, 100 - winning(whiteCp(i)))) + '%';
          return o;
        })
        .filter(Boolean),
    );
  }
  const full = have && !S.busy;
  $('tabReport').disabled = !full;
  if (full) drawReport();
  else tab('moves');
  if (!S.vari) $('fault').disabled = !S.marks.some((_, i) => isFault(i));
  if (!S.busy) {
    $('fill').style.transform = 'scaleX(0)';
    $('goText').textContent = full ? 'Refaire' : 'Analyser';
  }
  $('go').disabled = false;
  $('cursor').style.left = (S.ply / N) * 100 + '%';
  if (S.busy) {
    say();
    if (S.evals[S.ply] && $('gauge').hidden) drawBoard();
  }
}
function go(i) {
  const g = S.game;
  if (!g) return;
  const from = S.vari ? NaN : S.ply;
  if (S.vari) dropVariation();
  S.ply = Math.max(0, Math.min(g.moves.length, i));
  drawBoard(
    S.ply === from + 1
      ? { move: g.moves[from] }
      : S.ply === from - 1
        ? { move: g.moves[S.ply], back: true }
        : undefined,
  );
  say();
  $('scrub').value = S.ply;
  $('cursor').style.left = (S.ply / g.moves.length) * 100 + '%';
  $('scrub').setAttribute('aria-valuetext', S.ply ? `${num(S.ply)} ${san(g.moves[S.ply - 1].san)}` : 'Début');
  btns.forEach((b, j) => {
    const on = j + 1 === S.ply;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
  const b = btns[S.ply - 1],
    box = $('moves');
  if (!b) box.scrollTop = 0;
  else {
    const t = b.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (t < 0 || t > box.clientHeight - 40) box.scrollTop += t - box.clientHeight / 2;
  }
}
function select(g) {
  if (!g) return;
  if (!g.moves)
    try {
      Object.assign(g, parseMoves(g.pgn));
    } catch (e) {
      note(`Cette partie est illisible. ${e.message}`);
      return;
    }
  if (S.busy) {
    S.run++;
    S.busy = false;
    stopEngines();
  }
  if (S.vari) dropVariation();
  S.game = g;
  S.ply = 0;
  S.flip = meBlack(g);
  S.evals = [];
  S.marks = [];
  S.book = opening(g.fens);
  tab('moves');
  showSaved();
  $('pickText').replaceChildren(...gameLabel(g));
  const a = $('link');
  a.hidden = !g.url;
  if (g.url) {
    a.href = g.url;
    a.textContent = g.url.startsWith('https://lichess.org/') ? 'Sur Lichess' : 'Sur chess.com';
  }
  $('train').disabled = g.fens[0] !== START;
  drawPlayers();
  drawMoves();
  refresh();
  go(0);
}
function showSaved() {
  const sv = store.get('b.' + S.game.id + '|' + S.level, null);
  if (sv?.length === S.game.fens.length && sv.every(Boolean)) {
    S.evals = sv;
    S.marks = [];
    grade();
    tab('report');
  }
}

/* ---------- Import ---------- */
function openImport() {
  $('impErr').textContent = '';
  $('dlg').showModal();
  $('pgn').focus();
}
function importText(text) {
  text = text
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .trim();
  if (!text) throw new Error('Colle un PGN ou choisis un fichier.');
  const link = /^https?:\/\/\S*(chess\.com|lichess\.org)\/\S+$/.exec(text);
  if (link) {
    const id = /lichess\.org\/(\w{8})/.exec(text)?.[1] ?? /(\d{6,})/.exec(text)?.[1],
      g = id && S.games.find(x => x.url.includes(id));
    if (g) return select(g);
    throw new Error(
      'Un lien ne contient pas les coups. Sur la page de la partie : Partager, onglet PGN, puis copie le texte.',
    );
  }
  let list;
  if (text[0] === '{') {
    try {
      list = apiGames(JSON.parse(text));
    } catch {
      throw new Error('Ce fichier JSON est illisible.');
    }
  } else list = splitPgn(text);
  if (!list.length) throw new Error('Aucune partie trouvée.');
  Object.assign(list[0], parseMoves(list[0].pgn)); // vérifie avant d'ajouter
  addGames(list);
  list.sort((a, b) => b.date - a.date);
  store.set(
    'imported',
    [...list.slice(0, 20).map(g => g.pgn), ...store.get('imported', [])]
      .filter((p, i, a) => a.indexOf(p) === i)
      .slice(0, 30),
  );
  closeWelcome();
  note(list.length > 1 ? `${list.length} parties importées.` : '');
  select(S.games.find(g => g.id === list[0].id));
  fillList();
}
$('openImport').onclick = openImport;
$('cancel').onclick = () => $('dlg').close();
$('impForm').onsubmit = e => {
  e.preventDefault();
  try {
    importText($('pgn').value);
    $('pgn').value = '';
    $('dlg').close();
  } catch (x) {
    $('impErr').textContent = x.message;
  }
};
const readFile = async f => {
  try {
    importText(await f.text());
    if ($('dlg').open) $('dlg').close();
  } catch (x) {
    if (!$('dlg').open) openImport();
    $('impErr').textContent = x.message;
  }
};
$('file').onchange = e => {
  if (e.target.files[0]) readFile(e.target.files[0]);
  e.target.value = '';
};
addEventListener('dragover', e => {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
    document.body.classList.add('drag');
  }
});
addEventListener('dragleave', e => {
  if (!e.relatedTarget) document.body.classList.remove('drag');
});
addEventListener('drop', e => {
  document.body.classList.remove('drag');
  if (e.dataTransfer.files[0]) {
    e.preventDefault();
    readFile(e.dataTransfer.files[0]);
  }
});

/* ---------- Partage ---------- */
initCard();
function shareGame() {
  const { game, marks, evals, fun } = S,
    color = meBlack(game) ? 'b' : 'w';
  openCard(named => cardOf({ game, marks, evals, color, named, fun, title: titleOf, remark: remarkOf }));
}

/* ---------- Commandes ---------- */
function command(a) {
  const n = S.game?.moves.length ?? 0,
    v = S.vari;
  if (v && a !== 'flip') {
    if (a === 'fault') return leave();
    return goTo({ first: 0, prev: v.at - 1, next: v.at + 1, last: v.moves.length }[a]);
  }
  if (a === 'first') go(0);
  else if (a === 'prev') go(S.ply - 1);
  else if (a === 'next') go(S.ply + 1);
  else if (a === 'last') go(n);
  else if (a === 'flip' && S.game) {
    S.flip = !S.flip;
    drawPlayers();
    drawBoard();
  } else if (a === 'fault') {
    for (let j = 1; j <= n; j++) {
      const i = ((S.ply + j - 1) % n) + 1;
      if (isFault(i)) return go(i);
    }
  }
}
document.querySelector('.nav').onclick = e => {
  const b = e.target.closest('button');
  if (b) {
    command(b.dataset.go);
    showBoard();
  }
};
$('scrub').oninput = e => go(+e.target.value);
setHooks({ say, go });
initInput({ movesFrom, play: tryMove });
initSound();
addEventListener('keydown', e => {
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    document.querySelector('dialog[open]') ||
    e.target.closest('input,textarea,#pop')
  )
    return;
  if (e.key === 'Escape' && S.vari) return leave();
  if (welcome) return;
  const a = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last', f: 'flip', n: 'fault' }[e.key];
  if (a) {
    e.preventDefault();
    command(a);
  }
});
$('go').onclick = analyse;
// Emmène la position affichée, variante comprise, dans l'entraînement.
$('train').onclick = () => {
  const g = S.game,
    v = S.vari,
    base = v ? g.fens.indexOf(v.fens[0]) : S.ply,
    ucis = [...g.moves.slice(0, base), ...(v ? v.moves.slice(0, v.at) : [])].map(uciOf);
  const turn = (v ? v.fens[v.at] : g.fens[S.ply]).split(' ')[1];
  store.set('train', { ucis, color: isMine(g) ? (meBlack(g) ? 'b' : 'w') : turn });
  location.href = 'entrainement/';
};
$('rename').onclick = () => {
  closePop();
  document.body.classList.remove('known');
  $('user').focus();
  $('user').select();
};
$('reload').onclick = () => {
  closePop();
  loadUser();
};
document.body.classList.toggle('known', !!S.user);
showCount();
$('fun').checked = S.fun;
$('fun').onchange = e => {
  S.fun = e.target.checked;
  store.set('fun', S.fun);
  document.body.classList.toggle('serious', !S.fun);
  drawBoard();
  say();
};
document.body.classList.toggle('serious', !S.fun);
$('fr').checked = S.fr;
$('fr').onchange = e => {
  S.fr = e.target.checked;
  store.set('fr', S.fr);
  refresh();
  say();
};
document.querySelectorAll('[name=lv]').forEach(r => {
  r.checked = r.value === S.level;
  r.onchange = () => {
    S.level = r.value;
    store.set('level', S.level);
    if (S.busy) cancel();
    if (S.vari) leave();
    if (S.game) {
      S.evals = [];
      S.marks = [];
      showSaved();
      refresh();
      go(S.ply);
    }
  };
});
$('user').value = S.user;
/** Met les textes et les deux sélecteurs (en-tête et accueil) au nom du site choisi. */
function drawSite() {
  $('site').value = S.site;
  document.querySelectorAll('[name=site]').forEach(r => (r.checked = r.value === S.site));
  $('user').placeholder = 'pseudo ' + site().name;
  if (welcome) $('firstLabel').textContent = 'Ton pseudo ' + site().name;
  $('older').textContent = site().older;
}
/** Change de site : chacun a son pseudo et sa liste, sans mélange. */
function changeSite(id) {
  if (S.busy) cancel();
  loadId++; // la réponse de l'autre site, si elle arrive encore, est ignorée
  S.site = id;
  store.set('site', id);
  S.user = savedUser(id);
  S.archives = [];
  drawSite();
  note();
  $('load').disabled = false;
  $('load').textContent = 'Charger';
  if (welcome) return;
  S.games = [];
  local();
  fillList();
  select(S.games[0]);
  $('user').value = S.user;
  document.body.classList.toggle('known', !!S.user);
  if (S.user) loadUser();
  else $('user').focus();
}
$('site').onchange = e => changeSite(e.target.value);
document.querySelectorAll('[name=site]').forEach(r => (r.onchange = () => changeSite(r.value)));
drawSite();
const local = () => addGames([...store.get('imported', []).map(fromPgn), EXAMPLE]);
$('who').onsubmit = e => {
  e.preventDefault();
  const u = cleanName($('user').value);
  if (!u) return $('user').focus();
  if (u !== S.user) {
    if (S.busy) cancel();
    S.user = u;
    saveUser(u);
    S.games = [];
    local();
  }
  $('user').value = u;
  $('user').blur();
  document.body.classList.add('known');
  loadUser();
};
$('tabReport').onclick = () => tab('report');
$('tabMoves').onclick = () => tab('moves');
document.querySelector('.tabs').onkeydown = e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.stopPropagation();
  const next = e.target.id === 'tabReport' ? 'tabMoves' : 'tabReport';
  if (!$(next).disabled) {
    $(next).click();
    $(next).focus();
  }
};
loadBook().then(() => {
  if (!S.game || S.busy) return;
  S.book = opening(S.game.fens);
  if (S.marks.length) {
    S.marks = [];
    grade();
  }
  refresh();
  go(S.ply);
});
local();
fillList();
select(S.games[0]);
if (welcome) go(S.game.moves.length); // la partie d'exemple, sur son mat
if (S.user) loadUser();
else if (!touch) $(welcome ? 'first' : 'user').focus({ preventScroll: true });
