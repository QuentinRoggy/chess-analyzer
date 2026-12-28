// Ouvertures connues : nom de l'ouverture et coups de théorie.
let book = { names: [], pos: {} },
  loading;
/** Charge la liste une seule fois. Sans elle, le site fonctionne, mais sans la catégorie « Théorie ». */
export const loadBook = () =>
  (loading ??= fetch(new URL('../vendor/openings.json', import.meta.url))
    .then(r => (r.ok ? r.json() : book))
    .then(b => {
      book = b;
    })
    .catch(() => {}));

// Familles les plus jouées ; les autres gardent leur nom anglais.
const FR = {
  'Sicilian Defense': 'Défense sicilienne',
  'French Defense': 'Défense française',
  'Caro-Kann Defense': 'Défense Caro-Kann',
  'Scandinavian Defense': 'Défense scandinave',
  'Pirc Defense': 'Défense Pirc',
  'Modern Defense': 'Défense moderne',
  'Alekhine Defense': 'Défense Alekhine',
  'Philidor Defense': 'Défense Philidor',
  "Petrov's Defense": 'Défense Petrov',
  'Italian Game': 'Partie italienne',
  'Ruy Lopez': 'Partie espagnole',
  'Scotch Game': 'Partie écossaise',
  'Vienna Game': 'Partie viennoise',
  'Four Knights Game': 'Partie des quatre cavaliers',
  'Three Knights Opening': 'Partie des trois cavaliers',
  "Bishop's Opening": 'Ouverture du fou',
  'Center Game': 'Partie du centre',
  "King's Gambit": 'Gambit roi',
  "King's Gambit Accepted": 'Gambit roi accepté',
  "King's Gambit Declined": 'Gambit roi refusé',
  "King's Pawn Game": 'Partie du pion roi',
  "King's Knight Opening": 'Ouverture du cavalier roi',
  "Queen's Gambit": 'Gambit dame',
  "Queen's Gambit Accepted": 'Gambit dame accepté',
  "Queen's Gambit Declined": 'Gambit dame refusé',
  "Queen's Pawn Game": 'Partie du pion dame',
  'Slav Defense': 'Défense slave',
  'Semi-Slav Defense': 'Défense semi-slave',
  'Tarrasch Defense': 'Défense Tarrasch',
  'Nimzo-Indian Defense': 'Défense nimzo-indienne',
  "Queen's Indian Defense": 'Défense ouest-indienne',
  "King's Indian Defense": 'Défense est-indienne',
  'Indian Defense': 'Défense indienne',
  'Grünfeld Defense': 'Défense Grünfeld',
  'Benoni Defense': 'Défense Benoni',
  'Dutch Defense': 'Défense hollandaise',
  'English Opening': 'Partie anglaise',
  'London System': 'Système de Londres',
  'Catalan Opening': 'Ouverture catalane',
  'Zukertort Opening': 'Ouverture Zukertort',
  'Bird Opening': 'Ouverture Bird',
  'Nimzo-Larsen Attack': 'Attaque Nimzo-Larsen',
  "King's Indian Attack": 'Attaque est-indienne',
  'Danish Gambit': 'Gambit danois',
  'Ponziani Opening': 'Ouverture Ponziani',
  'Nimzowitsch Defense': 'Défense Nimzowitsch',
  'Trompowsky Attack': 'Attaque Trompowsky',
  'Horwitz Defense': 'Défense Horwitz',
};
/** Pour une suite de positions : { plies: nombre de coups de théorie, name: nom de l'ouverture }. */
export function opening(fens) {
  let plies = 0,
    name = '';
  for (let i = 1; i < fens.length; i++) {
    const at = book.pos[fens[i].split(' ').slice(0, 4).join(' ')];
    if (at === undefined) break;
    plies = i;
    if (at >= 0) name = book.names[at];
  }
  const family = name.slice(4).split(':')[0];
  return { plies, name: FR[family] ?? family };
}
