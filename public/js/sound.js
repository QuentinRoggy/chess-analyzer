// Sons des coups, calculés ici : aucun fichier audio. Silencieux tant que « Sons » n'est pas coché.
import { $, S, store } from './state.js';

const GAP = 60; // ms au moins entre deux sons, pour parcourir vite une partie
const LATE = 300; // ms : un son que le navigateur a retenu plus longtemps n'est plus joué
/* Un choc de bois : une note grave qui s'éteint vite, et un peu de souffle à l'attaque. */
const TONES = {
  move: { ms: 80, from: 230, to: 150, fade: 0.016, noise: 0.5, level: 0.3 },
  capture: { ms: 120, from: 260, to: 130, fade: 0.024, noise: 0.9, level: 0.55 },
  fault: { ms: 190, from: 165, to: 95, fade: 0.06, noise: 0, level: 0.5 },
};

/** Échantillons d'un son, entre -1 et 1. Il part de zéro et y revient, sinon le haut-parleur craque. */
export function render(kind, rate) {
  const { ms, from, to, fade, noise, level } = TONES[kind],
    n = Math.floor((ms / 1000) * rate),
    out = new Float32Array(n),
    end = (n - 1) / rate,
    soft = 1 - Math.exp((-2 * Math.PI * 1400) / rate); // filtre du souffle
  let phase = 0,
    air = 0,
    seed = 1,
    peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (from + (to - from) * (t / end))) / rate;
    seed = (seed * 16807) % 2147483647;
    air += soft * ((seed / 2147483647) * 2 - 1 - air);
    const body = Math.sin(phase) + 0.35 * Math.sin(2 * phase), // l'harmonique s'entend sur un téléphone
      edges = Math.min(1, t / 0.004) * Math.min(1, (end - t) / 0.015);
    out[i] = edges * (body * Math.exp(-t / fade) + 3 * noise * air * Math.exp(-t / 0.008));
    peak = Math.max(peak, Math.abs(out[i]));
  }
  return out.map(x => (x * level) / peak);
}

let ctx = null,
  last = -Infinity;
const buffers = {};

/** Les navigateurs n'autorisent le son qu'après un geste, et le coupent parfois en arrière-plan. */
function wake() {
  if (!S.sound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch {
    ctx = null; // pas d'audio ici : le site reste silencieux
  }
}
function emit(kind) {
  if (!buffers[kind]) {
    const samples = render(kind, ctx.sampleRate);
    buffers[kind] = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffers[kind].copyToChannel(samples, 0);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffers[kind];
  source.connect(ctx.destination);
  source.start();
}
function play(kind) {
  const now = performance.now();
  if (!S.sound || !ctx || now - last < GAP) return;
  last = now;
  try {
    if (ctx.state === 'running') emit(kind);
    else
      ctx
        .resume()
        .then(() => performance.now() - now < LATE && emit(kind))
        .catch(() => {});
  } catch {
    /* un son manqué ne doit rien casser */
  }
}
export const moveSound = move => play(move.captured ? 'capture' : 'move');
export const faultSound = () => play('fault');

export function initSound() {
  $('sound').checked = S.sound;
  $('sound').onchange = e => {
    S.sound = e.target.checked;
    store.set('sound', S.sound);
    wake();
  };
  // Avant les autres écouteurs : le premier coup joué doit déjà s'entendre.
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, wake, true);
}
