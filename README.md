# Patzer

> **patzer**, n. m. : joueur d'échecs qui gaffe avec conviction.

Analyse tes parties chess.com ou Lichess avec Stockfish, directement dans le navigateur : précision, niveau estimé, bilan des coups (brillants, théorie, erreurs, occasions manquées, gaffes…) et meilleur coup à chaque faute.

Un correcteur au feutre rouge commente les gaffes et décerne un grade de patzer. Les remarques sont dans `public/js/humour.js`, et chacun peut les désactiver.

Site indépendant, non affilié à chess.com ni à Lichess.

## Comment ça marche

```
Navigateur                         VPS (nginx)                    chess.com
interface + Stockfish  ──────►  fichiers de public/
                       ──────►  /api/  relais, cache, limite  ──►  API publique
```

- **Pas d'étape de build** : `public/` est servi tel quel.
- **Pas de backend** : nginx relaie seulement deux adresses de l'API. Le relais est nécessaire, car chess.com bloque les appels venant d'une page web. Lichess les accepte : le navigateur l'interroge directement.
- **L'analyse tourne chez le visiteur**, dans 1 à 4 Web Workers. Les résultats restent dans son navigateur.

| Fichier                                                  | Rôle                                                             |
| -------------------------------------------------------- | ---------------------------------------------------------------- |
| `public/js/app.js`                                       | Interface : menu, analyse, feuille de partie, import             |
| `public/entrainement/`, `public/js/train.js`             | Entraînement : jouer une position avec un avis après chaque coup |
| `public/revision/`, `public/js/review.js`, `revision.js` | Révision des fautes à intervalles espacés                        |
| `public/js/repertoire.js`                                | Ouvertures et réponses adverses lues dans tes parties            |
| `public/js/explain.js`                                   | Pourquoi un coup est mauvais                                     |
| `public/js/board.js`                                     | Échiquier, flèche, jauge                                         |
| `public/js/view.js`                                      | Notation et textes communs                                       |
| `public/js/judge.js`                                     | Classement des coups et précision                                |
| `public/js/book.js`                                      | Ouvertures connues                                               |
| `public/js/humour.js`                                    | Remarques et grades                                              |
| `public/js/explore.js`, `variation.js`                   | Variantes : essayer d'autres coups, réponse en direct            |
| `public/js/input.js`                                     | Déplacement des pièces                                           |
| `public/js/engine.js`                                    | Pilotage de Stockfish                                            |
| `public/js/pgn.js`                                       | Lecture des PGN, notation française ou anglaise                  |
| `public/js/clock.js`                                     | Temps passé sur chaque coup, lu dans les horloges du PGN         |
| `public/js/card.js`, `share.js`                          | Carte à partager : contenu, puis dessin et partage               |
| `public/js/chesscom.js`                                  | Récupération des parties                                         |
| `nginx/debrief.conf`                                     | Site, relais, cache et sécurité                                  |

## Développer

Node 22 ou plus.

```
CHESS_USER=ton_pseudo npm run dev   # http://localhost:8080
npm ci                              # outils de test et de format
npm run check                       # tout vérifier
```

Les règles du projet sont dans `AGENTS.md`, les raisons des choix dans `docs/DECISIONS.md`, et le travail avec des agents dans `docs/AGENTS-GITHUB.md`.

## Installer sur un VPS (Ubuntu ou Debian)

**1. Vérifier que chess.com accepte ton VPS.** La commande doit afficher `200`.

```
curl -s -o /dev/null -w "%{http_code}\n" -A "Patzer/1.0 (username: TON_PSEUDO)" https://api.chess.com/pub/player/erik/games/archives
```

**2. Faire pointer ton domaine** vers l'adresse IP du VPS (enregistrement DNS de type A).

**3. Installer le site.**

```
sudo apt update && sudo apt install -y nginx git rsync certbot python3-certbot-nginx
git clone https://github.com/QuentinRoggy/chess-analyzer.git && cd chess-analyzer
sudo mkdir -p /var/www/debrief /var/cache/nginx
sudo rsync -r --delete public/ /var/www/debrief/
sudo cp nginx/debrief.conf /etc/nginx/conf.d/
sudo nano /etc/nginx/conf.d/debrief.conf   # domaine et pseudo de contact
sudo nginx -t && sudo systemctl reload nginx
```

**4. Activer HTTPS.**

```
sudo certbot --nginx -d TON_DOMAINE
```

Certbot modifie `/etc/nginx/conf.d/debrief.conf` : ne recopie pas le fichier du dépôt par-dessus ensuite.

## Mettre à jour

Automatiquement : le workflow GitHub Actions lance `npm test` sur les PR et les pushs vers `main`. Après un test réussi sur `main`, il copie `public/` sur le VPS puis compare le HTML et le JS publiés à ceux du commit. Un merge dans `main` déclenche le même déploiement. Il est aussi possible de le relancer depuis **Actions → Tests et mise en ligne → Run workflow** (branche `main`).

Configuration du VPS de production : compte SSH dédié `deploy-patzer`, clé limitée par `rrsync -wo -absolute /var/www/debrief` et droits d'écriture sur ce dossier seulement. Secrets GitHub Actions `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS` ; variable `DEPLOY=oui`. Les clés et la configuration nginx restent hors du dépôt. Désactiver les déploiements en passant `DEPLOY` à `non` ; les tests continuent de tourner.

À la main (en secours) : `git pull && sudo rsync -r --delete public/ /var/www/debrief/`.

La configuration nginx ne suit pas le déploiement. Après une mise à jour, compare la ligne `Content-Security-Policy` de ton serveur à celle de `nginx/debrief.conf` : l'installation sur téléphone demande `manifest-src 'self'`, et Lichess demande `connect-src 'self' https://lichess.org`. Trouve d'abord le fichier du site (`sudo grep -rl "server_name patzer.fr" /etc/nginx`, avec ton domaine) : son nom et son dossier dépendent de ton installation. Sauvegarde-le hors de `/etc/nginx`, corrige la ligne, puis lance `sudo nginx -t && sudo systemctl reload nginx`.

## Limites

- Les parties contre des bots s'importent en PGN : l'API de chess.com ne semble pas les fournir.
- Une partie terminée à l'instant peut mettre plusieurs minutes à apparaître.
- La précision diffère de celle de chess.com, dont la formule n'est pas publique.
- Le niveau estimé et les catégories suivent nos propres règles (voir `judge.js`), inspirées de celles que chess.com décrit : ils peuvent donner un résultat différent.

## Mettre à jour les ouvertures

`node tools/build-openings.mjs a.tsv b.tsv c.tsv d.tsv e.tsv`, avec les fichiers de https://github.com/lichess-org/chess-openings.

## Licence

GPL-3.0, comme Stockfish. Voir `THIRD_PARTY.md`.
