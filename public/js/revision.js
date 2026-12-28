// Révision des fautes à intervalles espacés. Sans DOM : la date du jour est toujours passée en paramètre.
import { isFaultKind } from './judge.js';
import { key, uciOf } from './repertoire.js';

export const INTERVALS = [1, 3, 7, 16, 35]; // jours d'attente après chaque réussite ; ensuite, c'est acquis
export const PER_DAY = 5;
export const PER_GAME = 3;
export const MAX = 200;

/** Jour local au format AAAA-MM-JJ. */
export const dayOf = date =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
// Calculs en UTC : un jour y dure toujours 24 heures, même aux changements d'heure.
const toMs = day => Date.parse(day + 'T00:00:00Z');
export const addDays = (day, n) => new Date(toMs(day) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / 864e5);

/**
 * Données enregistrées : { v, items, gone, today: { day, n } }.
 * Un élément : { id, ucis, played, kind, games, added, step, due, done }.
 * `gone` : positions oubliées, à ne jamais reprendre.
 */
export function load(raw) {
  const ok = raw?.v === 1 && Array.isArray(raw.items);
  return ok ? { gone: [], today: { day: '', n: 0 }, ...raw } : { v: 1, items: [], gone: [], today: { day: '', n: 0 } };
}

/** Fautes d'un camp dans une partie jugée ; `marks[i]` juge le i-ème coup, à partir de 1. */
export function faultsOf(moves, fens, marks, color) {
  const ucis = moves.map(uciOf);
  return moves.flatMap((m, j) => {
    const mark = marks[j + 1];
    if (m.color !== color || !isFaultKind(mark?.k) || mark.k === 'inacc') return [];
    return [{ id: key(fens[j]), ucis: ucis.slice(0, j).join(' '), played: ucis[j], kind: mark.k, loss: mark.loss }];
  });
}

/** Ajoute une faute. Déjà connue, elle repart à zéro, sauf si elle vient d'une partie déjà comptée. */
export function addFault(data, { id, ucis, played, kind }, today, game = null) {
  if (data.gone.includes(id)) return data;
  const known = data.items.find(x => x.id === id);
  if (known && game && known.games.includes(game)) return data;
  const games = [...(known?.games ?? []), ...(game ? [game] : [])].slice(-5);
  const item = { id, ucis, played, kind, games, added: today, step: 0, due: addDays(today, 1), done: false };
  return trim({ ...data, items: [...data.items.filter(x => x !== known), item] });
}
/** Ajoute les fautes les plus coûteuses d'une partie, sans dépasser PER_GAME même si on la réanalyse. */
export function addGame(data, faults, game, today) {
  let room = PER_GAME - data.items.filter(x => x.games.includes(game)).length;
  for (const f of [...faults].sort((a, b) => b.loss - a.loss)) {
    if (room <= 0) break;
    const next = addFault(data, f, today, game);
    if (next !== data) room--;
    data = next;
  }
  return data;
}
/* Garde MAX positions : retire d'abord les acquises, puis les autres, des plus anciennes aux plus récentes. */
function trim(data) {
  const extra = data.items.length - MAX;
  if (extra <= 0) return data;
  const order = [...data.items].sort((a, b) => b.done - a.done || a.added.localeCompare(b.added));
  const out = new Set(order.slice(0, extra));
  return { ...data, items: data.items.filter(x => !out.has(x)) };
}

const doneToday = (data, today) => (data.today.day === today ? data.today.n : 0);
/** Positions à revoir aujourd'hui, les plus en retard d'abord, dans la limite du jour. */
export function dueToday(data, today) {
  return data.items
    .filter(x => !x.done && x.due <= today)
    .sort((a, b) => a.due.localeCompare(b.due) || a.added.localeCompare(b.added))
    .slice(0, Math.max(0, PER_DAY - doneToday(data, today)));
}
export const ofGame = (data, game) => data.items.filter(x => x.games.includes(game));

/** Enregistre une réponse de la séance du jour et fixe la prochaine date. */
export function answer(data, id, success, today) {
  const items = data.items.map(x => {
    if (x.id !== id) return x;
    if (!success) return { ...x, step: 0, due: addDays(today, 1) };
    if (x.step >= INTERVALS.length) return { ...x, done: true };
    return { ...x, step: x.step + 1, due: addDays(today, INTERVALS[x.step]) };
  });
  return { ...data, items, today: { day: today, n: doneToday(data, today) + 1 } };
}
export function forget(data, id) {
  return { ...data, items: data.items.filter(x => x.id !== id), gone: [...data.gone, id].slice(-500) };
}
/** Nombre de jours avant la prochaine révision (au moins 1), ou null s'il n'y a plus rien. */
export function daysToNext(data, today) {
  const waiting = data.items.filter(x => !x.done).map(x => Math.max(1, daysBetween(today, x.due)));
  return waiting.length ? Math.min(...waiting) : null;
}
