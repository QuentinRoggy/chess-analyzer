// Échiquier, flèche du meilleur coup, jauge et noms des joueurs.
import { Chess } from '../vendor/chess-1.4.0.js';
import { $, el, S } from './state.js';
import { KIND, winning } from './judge.js';
import { isFault, num, san, whiteCp } from './view.js';
import { PIECES } from './pieces.js';

const xy = sq => {
  let x = sq.charCodeAt(0) - 97,
    y = 8 - sq[1];
  return S.flip ? [7 - x, 7 - y] : [x, y];
};
export function drawBoard(from) {
  const g = S.game,
    i = S.ply,
    c = new Chess(g.fens[i]),
    m = g.moves[i - 1],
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
  $('squares').replaceChildren(...sqs);
  $('pieces').replaceChildren(...ps);
  // À la dernière position, le roi du perdant se couche.
  const loser = i === g.moves.length && { '1-0': 'b', '0-1': 'w' }[g.result];
  if (loser && S.fun) {
    const king = c.findPiece({ type: 'k', color: loser })[0];
    ps.find(s => s.dataset.sq === king)?.classList.add('fallen');
  }
  const mv = from === i - 1 ? m : from === i + 1 ? g.moves[i] : null;
  if (mv && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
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
    const back = from === i + 1,
      pairs = [[mv.from, mv.to]],
      rk = mv.from[1];
    if (mv.isKingsideCastle()) pairs.push(['h' + rk, 'f' + rk]);
    if (mv.isQueensideCastle()) pairs.push(['a' + rk, 'd' + rk]);
    pairs.forEach(([a, b]) => (back ? slide(b, a) : slide(a, b)));
  }
  const best = S.evals[i - 1]?.pv?.[0],
    svg = $('arrow');
  svg.innerHTML = '';
  if (isFault(i) && best) {
    const [ax, ay] = xy(best.slice(0, 2)),
      [bx, by] = xy(best.slice(2, 4)),
      dx = bx - ax,
      dy = by - ay,
      L = Math.hypot(dx, dy),
      ux = dx / L,
      uy = dy / L,
      tx = bx + 0.5 - ux * 0.12,
      ty = by + 0.5 - uy * 0.12,
      hx = tx - ux * 0.42,
      hy = ty - uy * 0.42;
    svg.innerHTML = `<g fill="#1f3bd6" stroke="#fff" stroke-width=".05" opacity=".9"><path d="M${ax + 0.5 - uy * 0.09 + ux * 0.2} ${ay + 0.5 + ux * 0.09 + uy * 0.2}L${hx - uy * 0.09} ${hy + ux * 0.09}L${hx - uy * 0.27} ${hy + ux * 0.27}L${tx} ${ty}L${hx + uy * 0.27} ${hy - ux * 0.27}L${hx + uy * 0.09} ${hy - ux * 0.09}L${ax + 0.5 + uy * 0.09 + ux * 0.2} ${ay + 0.5 - ux * 0.09 + uy * 0.2}Z"/></g>`;
  }
  const bd = $('badge');
  const badge = isFault(i) || ['brill', 'top'].includes(S.marks[i]?.k);
  bd.hidden = !badge;
  if (badge) {
    const [x, y] = xy(m.to);
    bd.textContent = KIND[S.marks[i].k][4];
    bd.className = 'k-' + S.marks[i].k;
    bd.style.left = Math.min(96, (x + 1) * 12.5) + '%';
    bd.style.top = Math.max(3, y * 12.5) + '%';
  }
  $('board').setAttribute(
    'aria-label',
    m ? `Échiquier après ${num(i)} ${san(m.san)}` : 'Échiquier, position de départ',
  );
  const e = S.evals[i];
  $('gauge').hidden = !S.evals.length;
  if (e) {
    $('gauge').firstElementChild.style.height = winning(whiteCp(i)) + '%';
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
