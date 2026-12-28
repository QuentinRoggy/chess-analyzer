// État partagé, réglages mémorisés et petits outils DOM.
export const $ = id => document.getElementById(id);
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
export const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('debrief.' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('debrief.' + k, JSON.stringify(v));
    } catch {
      /* stockage indisponible */
    }
  },
  del(k) {
    try {
      localStorage.removeItem('debrief.' + k);
    } catch {
      /* stockage indisponible */
    }
  },
};
export const S = {
  user: store.get('user', ''),
  level: store.get('level', 'normal'),
  fr: store.get('fr', true),
  games: [],
  archives: [],
  game: null,
  ply: 0,
  flip: false,
  evals: [],
  marks: [],
  book: { plies: 0, name: '' },
  run: 0,
  busy: false,
};
