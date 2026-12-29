# Règles du projet Patzer

Patzer (patzer.fr) analyse des parties d'échecs avec Stockfish, dans le navigateur. Ce fichier s'adresse à toute personne ou IA qui modifie le code. Pour l'installation, voir `README.md`. Pour les raisons des choix, voir `docs/DECISIONS.md`.

**Fusionner dans `main` met le site en ligne.** Rien ne se fusionne sans relecture humaine.

## Vérifier son travail

```
npm ci
npx playwright install chromium   # une seule fois ; ou CHROME_PATH=/chemin/vers/chrome
npm run check                     # format, lint, tests unitaires, tests de navigateur
```

- `npm run dev` ouvre http://localhost:8080. `CHESS_API=http://127.0.0.1:9912/pub/ npm run dev`, avec `node test/e2e/fake-chesscom.mjs` à côté, donne des parties fixes au pseudo `Testeur`.
- Les tests de navigateur écrivent des captures dans `test-results/captures/`. **Regarde-les** après tout changement visible, sur téléphone et en mode sombre.
- Un test qui échoue signale un problème : corrige le code. Ne supprime, n'affaiblis ou ne saute jamais un test pour passer.

## Où se trouve quoi

| Zone                                       | Fichiers                                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page « Mes parties »                       | `public/index.html`, `public/js/app.js`, `explore.js` (variantes), `share.js` (carte à partager)                                                                                      |
| Page « Entraînement »                      | `public/entrainement/index.html`, `public/js/train.js`                                                                                                                                |
| Page « Révision »                          | `public/revision/index.html`, `public/js/review.js`, `agenda.js` (enregistrement, nombre du menu)                                                                                     |
| Logique sans DOM, testée dans `test/unit/` | `pgn.js`, `judge.js`, `explain.js`, `humour.js`, `repertoire.js`, `variation.js`, `clock.js` (temps par coup), `card.js` (contenu de la carte à partager), `revision.js` (calendrier) |
| Affichage partagé                          | `board.js`, `input.js`, `view.js`, `state.js`, `sound.js` (sons des coups)                                                                                                            |
| Extérieur                                  | `chesscom.js` et `lichess.js` (parties), `sites.js` (site choisi), `engine.js` (Stockfish), `book.js` (ouvertures)                                                                    |
| Serveur                                    | `nginx/debrief.conf` ; `dev-server.mjs` l'imite en local                                                                                                                              |

Toute règle de calcul va dans un module sans DOM, avec ses tests unitaires. `app.js` et `train.js` ne font qu'assembler.

## Invariants

1. **Aucune dépendance dans le navigateur, aucun build.** `public/` est servi tel quel. Les dépendances npm servent aux tests et au format.
2. **Politique de sécurité stricte** (CSP dans `nginx/debrief.conf`) : ni style ou script dans le HTML, ni ressource d'un autre domaine. Seule exception : l'API de `https://lichess.org`. Utiliser `element.style` ou une classe.
3. **`nginx/debrief.conf` n'est pas déployé automatiquement.** Un changement ici doit être signalé en tête de la pull request, avec les commandes à lancer sur le VPS. `/var/www/debrief` et `debrief.conf` gardent leur nom.
4. **Pas de compte ni de données personnelles sur le serveur.** Tout reste dans le navigateur, sous les clés `patzer.*` de `localStorage`, via `store`. Changer le format d'une clé impose de relire l'ancien.
5. **Textes venus de chess.com, de Lichess ou d'un PGN** : toujours `textContent`, jamais `innerHTML`.
6. **API de chess.com** : seulement les deux adresses du relais, une demande à la fois. **API de Lichess** : en direct depuis le navigateur, une demande à la fois tous onglets confondus, et une minute de pause après un 429.
7. **`public/vendor/`** ne se modifie pas à la main. Toute nouveauté y est notée dans `THIRD_PARTY.md`, avec une licence compatible GPL-3.0.
8. **Pas de vrai pseudo, d'adresse ou de secret** dans le code, les tests ou les captures. Utiliser `Testeur`.

## Interface et textes

- Français, tutoiement, phrases courtes. Un bouton dit ce qu'il fait.
- **L'humour rit avec le joueur, jamais de sa personne**, et se limite à `humour.js`. Il disparaît quand « Remarques du correcteur » est décoché. Il ne remplace jamais une information.
- Ne rien affirmer que le moteur n'a pas établi : pas de plan stratégique inventé.
- Couleurs et polices : les variables en tête de `style.css`. Le feutre rouge (`.pen`) est réservé au correcteur.
- Tout marche au doigt, à la souris et au clavier, de 360 px à l'ordinateur, en clair et en sombre. Une information n'est jamais donnée par la couleur seule. Cibles d'au moins 40 px au doigt.

## Travailler sur une issue

1. Lire l'issue en entier. Si un critère est ambigu ou contredit ce fichier, **poser la question en commentaire et s'arrêter**.
2. Une issue, une branche, une pull request. Rien en dehors du périmètre ; signaler le reste en commentaire.
3. Ne pas toucher à `.github/` ni à `nginx/`, sauf si l'issue le demande.
4. Écrire les tests des critères d'acceptation, puis le code.
5. Remplir le modèle de pull request : critères cochés avec leur preuve, ce qui n'a pas été vérifié, captures.

## Terminé veut dire

- [ ] chaque critère de l'issue est rempli et couvert par un test, ou sa vérification manuelle est décrite ;
- [ ] `npm run check` passe ;
- [ ] captures relues : ordinateur et téléphone, clair et sombre ;
- [ ] aucune régression du hors périmètre ;
- [ ] `README.md`, `docs/DECISIONS.md` et ce fichier à jour si le changement les rend faux.
