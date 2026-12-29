// État partagé, réglages mémorisés et petits outils DOM.
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
// Reprend les réglages et analyses enregistrés sous l'ancien nom du site.
try {
  for (const k of Object.keys(localStorage).filter(k => k.startsWith('debrief.'))) {
    localStorage.setItem(k.replace('debrief.', 'patzer.'), localStorage.getItem(k));
    localStorage.removeItem(k);
  }
} catch {
  /* stockage indisponible */
}
export const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('patzer.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('patzer.' + k, JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  },
  del(k) {
    try {
      localStorage.removeItem('patzer.' + k);
    } catch {
      /* stockage indisponible */
    }
  },
};
/* Un pseudo par site. « user » reste celui de chess.com, comme avant l'arrivée de Lichess. */
const USER = { chesscom: 'user', lichess: 'userLichess' };
export const savedUser = site => store.get(USER[site], '');
export const saveUser = user => store.set(USER[S.site], user);
const startSite = store.get('site') === 'lichess' ? 'lichess' : 'chesscom';

export const S = {
  site: startSite,
  user: savedUser(startSite),
  level: store.get('level', 'normal'),
  fr: store.get('fr', true),
  fun: store.get('fun', true),
  sound: store.get('sound', false),
  games: [],
  archives: [],
  game: null,
  ply: 0,
  flip: false,
  evals: [],
  marks: [],
  vari: null, // variante en cours d'exploration, voir explore.js
  book: { plies: 0, name: '' },
  run: 0,
  busy: false,
};
