// Carte à partager : aperçu, dessin dans un canvas, partage ou téléchargement. Rien n'est envoyé au serveur.
import { Chess } from '../vendor/chess-1.4.0.js';
import { $ } from './state.js';
import { arrowPath } from './board.js';
import { KIND } from './judge.js';
import { PIECES } from './pieces.js';

const W = 1080,
  H = 1350,
  PAD = 60;
// Thème clair de style.css, même en mode sombre : l'image est vue hors du site.
const C = {
  bg: '#f3dc6b',
  paper: '#fffdf3',
  ink: '#17204d',
  red: '#c8202f',
  light: '#e9edfb',
  dark: '#7089d6',
  coord: '#4a63b5',
  lastLight: '#f0cb45', // plus soutenu que le fond, sinon la case semble trouée
  lastDark: '#e0c23e',
  arrow: '#1f3bd6',
};
const sans = (size, weight = 700) => `${weight} ${size}px Familjen, system-ui, sans-serif`,
  pen = size => `400 ${size}px Grace, cursive`;

/** Écrit un texte sur une ligne, réduit s'il dépasse `max`. Renvoie sa largeur. */
function write(ctx, text, x, y, { font, size, max, color = C.ink, align = 'left' }) {
  ctx.font = font(size);
  const wide = ctx.measureText(text).width;
  if (wide > max) ctx.font = font(Math.floor((size * max) / wide));
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  return ctx.measureText(text).width;
}

const images = new Map();
/** Image d'une pièce. La taille est donnée dans le SVG, pour un dessin net. */
function pieceImage(name) {
  if (!images.has(name)) {
    const img = new Image();
    img.src =
      'data:image/svg+xml,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 45 45">${PIECES[name]}</svg>`,
      );
    images.set(
      name,
      img.decode().then(() => img),
    );
  }
  return images.get(name);
}

async function drawPosition(ctx, card, left, top, size) {
  const c = new Chess(card.fen),
    s = size / 8,
    xy = sq => {
      const x = sq.charCodeAt(0) - 97,
        y = 8 - sq[1];
      return card.flip ? [7 - x, 7 - y] : [x, y];
    };
  const pieces = await Promise.all(
    c
      .board()
      .flat()
      .filter(Boolean)
      .map(async p => [xy(p.square), await pieceImage(p.color === 'w' ? p.type.toUpperCase() : p.type)]),
  );
  ctx.save();
  ctx.translate(left, top);
  ctx.fillStyle = C.ink;
  ctx.fillRect(-4, -4, size + 8, size + 8);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const sq = 'abcdefgh'[card.flip ? 7 - x : x] + (card.flip ? y + 1 : 8 - y),
        dark = (x + y) % 2,
        last = sq === card.move.from || sq === card.move.to;
      ctx.fillStyle = last ? (dark ? C.lastDark : C.lastLight) : dark ? C.dark : C.light;
      ctx.fillRect(x * s, y * s, s, s);
      const label = { font: sans, size: 18, max: s, color: last ? C.ink : dark ? '#fff' : C.coord };
      if (!x) write(ctx, sq[1], 6, y * s + 20, label);
      if (y === 7) write(ctx, sq[0], (x + 1) * s - 6, size - 7, { ...label, align: 'right' });
    }
  for (const [[x, y], img] of pieces) ctx.drawImage(img, x * s, y * s, s, s);
  if (card.best) {
    ctx.save();
    ctx.scale(s, s);
    const arrow = new Path2D(arrowPath(xy(card.best.slice(0, 2)), xy(card.best.slice(2, 4))));
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = C.arrow;
    ctx.fill(arrow);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.05;
    ctx.stroke(arrow);
    ctx.restore();
  }
  if (card.kind) {
    const [x, y] = xy(card.move.to),
      r = 27,
      cx = Math.min(size - r, (x + 1) * s - 8),
      cy = Math.max(r, y * s + 8);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 7);
    ctx.fillStyle = getComputedStyle($('cardImg')).getPropertyValue('--k');
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    write(ctx, KIND[card.kind][4], cx, cy + 2, { font: sans, size: 30, max: 40, color: '#fff', align: 'center' });
  }
  ctx.restore();
}

/** Dessine la carte dans un nouveau canvas : un aperçu en retard ne peut pas écraser le bon. */
async function render(card) {
  await Promise.all([document.fonts.load(sans(40)), document.fonts.load(sans(40, 400)), document.fonts.load(pen(40))]);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d'),
    wide = W - 2 * PAD;
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const logo = write(ctx, 'Patzer', PAD, 116, { font: sans, size: 76, max: 400 });
  if (card.fun) {
    ctx.save();
    ctx.translate(PAD + logo + 6, 106);
    ctx.rotate(0.14);
    write(ctx, '?!', 0, 0, { font: pen, size: 88, max: 90, color: C.red });
    ctx.restore();
  }
  if (card.player)
    write(ctx, card.player, W - PAD, 110, { font: sans, size: 40, max: wide - logo - 110, align: 'right' });

  let top = 158;
  if (card.grade) {
    // Le grade, entouré au feutre, légèrement penché.
    const [title, text] = card.grade;
    ctx.save();
    ctx.translate(PAD + 24, 232);
    ctx.rotate(-0.02);
    const w = write(ctx, title, 0, 0, { font: pen, size: 92, max: wide - 60, color: C.red });
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(w / 2, -28, w / 2 + 30, 56, 0, 0.3, 6.75);
    ctx.stroke();
    ctx.restore();
    write(ctx, text, PAD, 322, { font: pen, size: 52, max: wide, color: C.red });
    top = 350;
  }
  const captionY = card.remark ? 1146 : 1196,
    size = Math.floor(Math.min(wide, captionY - 54 - top) / 8) * 8;
  await drawPosition(ctx, card, (W - size) / 2, top, size);
  write(ctx, card.caption, W / 2, captionY, { font: sans, size: 42, max: wide, align: 'center' });
  if (card.remark)
    write(ctx, card.remark, W / 2, captionY + 58, { font: pen, size: 54, max: wide, color: C.red, align: 'center' });

  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 1232, W, H - 1232);
  const site = write(ctx, 'patzer.fr', W - PAD, 1308, {
    font: sans,
    size: 48,
    max: 300,
    color: C.bg,
    align: 'right',
  });
  const room = wide - site - 40;
  write(ctx, card.accuracy, PAD, 1286, { font: sans, size: 40, max: room, color: C.paper });
  write(ctx, card.result, PAD, 1328, { font: s => sans(s, 400), size: 30, max: room, color: C.paper });
  return canvas;
}

let current = 0, // numéro du dernier aperçu demandé
  file = null,
  text = '',
  cards = null; // avec le pseudo, et sans
const canShare = f => !!navigator.canShare?.({ files: [f] });

async function preview() {
  const id = ++current,
    card = $('cardName').checked ? cards.named : cards.unnamed,
    send = $('cardSend');
  file = null;
  send.disabled = true;
  $('cardErr').textContent = '';
  $('cardImg').className = card.kind ? 'k-' + card.kind : '';
  try {
    const canvas = await render(card),
      // Prête avant le clic : le menu de partage doit s'ouvrir aussitôt.
      blob = await new Promise(done => canvas.toBlob(done, 'image/png'));
    if (id !== current) return;
    if (!blob) throw new Error('image vide');
    $('cardImg').replaceChildren(canvas);
    $('cardImg').setAttribute(
      'aria-label',
      ['Aperçu', card.player, card.grade?.join('. '), card.caption, card.remark, card.accuracy, card.result]
        .filter(Boolean)
        .join('. '),
    );
    file = new File([blob], 'patzer.png', { type: 'image/png' });
    text = card.share;
    send.textContent = canShare(file) ? "Partager l'image" : "Télécharger l'image";
    send.disabled = false;
  } catch {
    if (id === current) $('cardErr').textContent = "L'image n'a pas pu être créée. Ferme cette fenêtre et réessaie.";
  }
}
function download() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/** Ouvre l'aperçu. `make(named)` renvoie le contenu de la carte, avec ou sans le pseudo. */
export function openCard(make) {
  cards = { named: make(true), unnamed: make(false) };
  $('cardName').checked = true;
  $('cardImg').replaceChildren();
  $('card').showModal();
  preview();
}
export function initCard() {
  $('cardName').onchange = preview;
  $('cardCancel').onclick = () => $('card').close();
  $('card').onclose = () => {
    current++;
    file = null;
    $('share')?.focus({ preventScroll: true }); // Safari ne le fait pas seul après un clic
  };
  $('cardSend').onclick = async () => {
    if (!file) return;
    if (!canShare(file)) return download();
    try {
      await navigator.share({ files: [file], text });
    } catch (e) {
      // Fermer le menu de partage n'est pas une erreur. Sinon, on garde l'image.
      if (e.name !== 'AbortError' && file) download();
    }
  };
}
