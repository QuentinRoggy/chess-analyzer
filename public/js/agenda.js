// Lien entre la révision et le navigateur : enregistrement, date du jour, nombre affiché dans le menu.
import { $, el, store } from './state.js';
import { dayOf, dueToday, load } from './revision.js';

export const today = () => dayOf(new Date());
let memory = null; // sert si le stockage est indisponible
export const agenda = () => (memory = load(store.get('revisions', memory)));
export function saveAgenda(data) {
  memory = data;
  store.set('revisions', data);
  showCount();
}
/** Ajoute au lien « Entraînement » le nombre de positions à revoir. */
export function showCount() {
  const n = dueToday(agenda(), today()).length,
    link = $('toTrain');
  link.querySelector('.count')?.remove();
  if (!n) return;
  const b = el('b', 'count', n);
  b.append(el('span', 'sr', ` position${n > 1 ? 's' : ''} à revoir`));
  link.append(b);
}
