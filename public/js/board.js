// Échiquier, flèche du meilleur coup, jauge et noms des joueurs.
import { Chess } from '../vendor/chess-1.4.0.js';
import { moveSound } from './sound.js';
import { $, el, S } from './state.js';
import { centipawns, isFaultKind, KIND, winning } from './judge.js';
import { position, san } from './view.js';
import { clearPick } from './input.js';
import { PIECES } from './pieces.js';

const xy = sq => {
  let x = sq.charCodeAt(0) - 97,
    y = 8 - sq[1];
  return S.flip ? [7 - x, 7 - y] : [x, y];
};
/** Dessine la position affichée. `anim` : { move, back } pour faire glisser la pièce jouée ou reprise. */
export function drawBoard(anim) {
  const g = S.game,
    { fen, move: m } = position(),
    c = new Chess(fen),
    sqs = [],
    ps = [];
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const x = S.flip ? 7 - f : f,
        y = S.flip ? 7 - r : r,
        sq = 'abcdefgh'[x] + (8 - y),
        d = el('div', (x + y) % 2 ? 'd' : '');
      if (m && (sq === m.from || sq === m.to)) d.classList.add('last');
      if (!f) d.append(el('span', '', 8 - y));
      if (r === 7) d.append(el('em', '', 'abcdefgh'[x]));
      const p = c.get(sq);
      if (p) {
        if (p.type === 'k' && p.color === c.turn() && c.isCheck()) d.classList.add('chk');
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 45 45');
        s.innerHTML = PIECES[p.color === 'w' ? p.type.toUpperCase() : p.type];
        s.style.left = f * 12.5 + '%';
        s.style.top = r * 12.5 + '%';
        s.dataset.sq = sq;
        ps.push(s);
      }
      sqs.push(d);
    }
  clearPick();
  $('promo')?.remove();
  $('squares').replaceChildren(...sqs);
  $('pieces').replaceChildren(...ps);
  // À la dernière position, le roi du perdant se couche.
  const loser = !S.vari && S.ply === g.moves.length && { '1-0': 'b', '0-1': 'w' }[g.result];
  if (loser && S.fun) {
    const king = c.findPiece({ type: 'k', color: loser })[0];
    ps.find(s => s.dataset.sq === king)?.classList.add('fallen');
  }
  const mv = anim?.move;
  if (mv) moveSound(mv);
  // Une pièce glissée est déjà à sa place : le son, sans l'animation.
  if (mv && !anim.dragged && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const slide = (a, b) => {
      const p = ps.find(s => s.dataset.sq === b);
      if (!p) return;
      const [ax, ay] = xy(a),
        [bx, by] = xy(b);
      p.style.zIndex = 2;
      p.animate([{ transform: `translate(${(ax - bx) * 100}%,${(ay - by) * 100}%)` }, { transform: 'none' }], {
        duration: 160,
        easing: 'ease-out',
      });
    };
    const back = anim.back,
      pairs = [[mv.from, mv.to]],
      rk = mv.from[1];
    if (mv.isKingsideCastle()) pairs.push(['h' + rk, 'f' + rk]);
    if (mv.isQueensideCastle()) pairs.push(['a' + rk, 'd' + rk]);
    pairs.forEach(([a, b]) => (back ? slide(b, a) : slide(a, b)));
  }
  $('board').setAttribute('aria-label', m ? `Échiquier après ${san(m.san)}` : 'Échiquier, position de départ');
  drawEval();
}
/** Contour de la flèche entre deux cases, en unités de case (attribut `d` d'un tracé SVG). */
export function arrowPath([ax, ay], [bx, by]) {
  const dx = bx - ax,
    dy = by - ay,
    L = Math.hypot(dx, dy),
    ux = dx / L,
    uy = dy / L,
    tx = bx + 0.5 - ux * 0.12,
    ty = by + 0.5 - uy * 0.12,
    hx = tx - ux * 0.42,
    hy = ty - uy * 0.42;
  return `M${ax + 0.5 - uy * 0.09 + ux * 0.2} ${ay + 0.5 + ux * 0.09 + uy * 0.2}L${hx - uy * 0.09} ${hy + ux * 0.09}L${hx - uy * 0.27} ${hy + ux * 0.27}L${tx} ${ty}L${hx + uy * 0.27} ${hy - ux * 0.27}L${hx + uy * 0.09} ${hy - ux * 0.09}L${ax + 0.5 + uy * 0.09 + ux * 0.2} ${ay + 0.5 - ux * 0.09 + uy * 0.2}Z`;
}
/** Met à jour la flèche, le symbole du coup et la jauge, sans toucher aux pièces. */
export function drawEval() {
  const { move: m, eval: e, best, mark } = position(),
    svg = $('arrow');
  svg.innerHTML = '';
  if (best?.length === 2) {
    // Une case seule : on entoure la pièce à jouer, sans donner le coup.
    const [x, y] = xy(best);
    svg.innerHTML = `<circle cx="${x + 0.5}" cy="${y + 0.5}" r=".43" fill="none" stroke="#fff" stroke-width=".16"/><circle cx="${x + 0.5}" cy="${y + 0.5}" r=".43" fill="none" stroke="#1f3bd6" stroke-width=".1"/>`;
  } else if (best) {
    const [ax, ay] = xy(best.slice(0, 2)),
      [bx, by] = xy(best.slice(2, 4));
    svg.innerHTML = `<g fill="#1f3bd6" stroke="#fff" stroke-width=".05" opacity=".9"><path d="${arrowPath([ax, ay], [bx, by])}"/></g>`;
  }
  const bd = $('badge');
  const badge =
    isFaultKind(mark?.k) || ['brill', 'top'].includes(mark?.k) || (S.vari?.allBadges && !!KIND[mark?.k]?.[4]);
  bd.hidden = !badge;
  if (badge) {
    const [x, y] = xy(m.to);
    bd.textContent = KIND[mark.k][4];
    bd.className = 'k-' + mark.k;
    bd.style.left = Math.min(96, (x + 1) * 12.5) + '%';
    bd.style.top = Math.max(3, y * 12.5) + '%';
  }
  $('gauge').hidden = !S.evals.length && !S.vari;
  if (e) {
    $('gauge').firstElementChild.style.height = winning(centipawns(e, m?.color)) + '%';
  }
  $('gauge').classList.toggle('flip', S.flip);
}
export function drawPlayers() {
  const g = S.game,
    put = (box, white) => {
      const p = white ? g.white : g.black,
        r = { '1-0': ['1', '0'], '0-1': ['0', '1'], '1/2-1/2': ['½', '½'] }[g.result];
      box.replaceChildren(
        el('i', white ? '' : 'b'),
        el('b', '', p.name),
        el('span', '', p.rating || ''),
        el('em', '', r ? r[white ? 0 : 1] : ''),
      );
    };
  put($('pTop'), S.flip);
  put($('pBot'), !S.flip);
}
