// Déplacement des pièces sur l'échiquier : glisser, ou toucher la pièce puis la case.
import { $, el, S } from './state.js';
import { PIECES } from './pieces.js';

let picked = null; // { sq, moves, piece }
const at = e => {
  const r = $('board').getBoundingClientRect();
  let x = Math.floor(((e.clientX - r.left) / r.width) * 8),
    y = Math.floor(((e.clientY - r.top) / r.height) * 8);
  if (x < 0 || y < 0 || x > 7 || y > 7) return null;
  if (S.flip) [x, y] = [7 - x, 7 - y];
  return 'abcdefgh'[x] + (8 - y);
};
export function clearPick() {
  picked = null;
  $('hints').replaceChildren();
}
function choose(sq, moves) {
  clearPick();
  if (!moves.length) return;
  picked = { sq, moves, piece: document.querySelector(`#pieces [data-sq="${sq}"]`) };
  const spot = (s, cls) => {
    let x = s.charCodeAt(0) - 97,
      y = 8 - s[1];
    if (S.flip) [x, y] = [7 - x, 7 - y];
    const d = el('i', cls);
    d.style.left = x * 12.5 + '%';
    d.style.top = y * 12.5 + '%';
    return d;
  };
  const targets = new Map(moves.map(m => [m.to, m]));
  $('hints').append(spot(sq, 'from'), ...[...targets.values()].map(m => spot(m.to, m.capture ? 'take' : 'to')));
}
/** Branche l'échiquier. `movesFrom(case)` donne les coups possibles, `play(coup, glissé)` les joue. */
export function initInput({ movesFrom, play }) {
  const board = $('board');
  let drag = null;
  const finish = (sq, dragged) => {
    const options = picked.moves.filter(m => m.to === sq);
    if (options.length > 1) return promote(options, m => play(m, dragged));
    clearPick();
    play(options[0], dragged);
  };
  board.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('#promo')) return;
    const sq = at(e);
    if (picked?.moves.some(m => m.to === sq)) {
      e.preventDefault();
      return finish(sq, false);
    }
    const again = picked?.sq === sq;
    choose(sq, movesFrom(sq));
    if (!picked) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, again, on: false };
    board.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', e => {
    if (!drag || !picked?.piece) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.on && Math.hypot(dx, dy) < 5) return;
    drag.on = true;
    picked.piece.classList.add('held');
    picked.piece.style.transform = `translate(${dx}px,${dy}px) scale(1.12)`;
  });
  const end = e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!picked) return;
    const sq = e.type === 'pointerup' ? at(e) : null;
    if (d.on) {
      if (picked.moves.some(m => m.to === sq)) return finish(sq, true);
      picked.piece.classList.remove('held');
      picked.piece.style.transform = '';
      clearPick();
    } else if (d.again) clearPick();
  };
  board.addEventListener('pointerup', end);
  board.addEventListener('pointercancel', end);
  // Une pièce jouable se glisse au doigt ; ailleurs, le doigt fait défiler la page.
  board.addEventListener(
    'touchstart',
    e => {
      const t = e.touches[0];
      if (e.touches.length === 1 && (drag || movesFrom(at(t) ?? '').length)) e.preventDefault();
    },
    { passive: false },
  );
}
function promote(options, done) {
  const box = el('div'),
    names = { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier' },
    white = options[0].uci[3] === '8';
  box.id = 'promo';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Promotion du pion');
  for (const type of 'qrbn') {
    const m = options.find(o => o.promotion === type),
      b = el('button');
    b.setAttribute('aria-label', names[type]);
    b.innerHTML = `<svg viewBox="0 0 45 45" aria-hidden="true">${PIECES[white ? type.toUpperCase() : type]}</svg>`;
    b.onclick = () => {
      box.remove();
      clearPick();
      done(m);
    };
    box.append(b);
  }
  $('board').append(box);
  box.firstChild.focus({ preventScroll: true });
}
