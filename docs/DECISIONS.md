# Décisions

Pourquoi le projet est fait ainsi. Ajouter une entrée quand un choix engage la suite ; ne pas réécrire les anciennes.

## 1. L'analyse tourne chez le visiteur

Stockfish est exécuté dans des Web Workers. Le serveur n'envoie que des fichiers : son coût ne dépend pas du nombre d'analyses. En contrepartie, la vitesse dépend de l'appareil, et on utilise la version légère du moteur (1,8 Mo).

## 2. Un relais nginx vers chess.com, sans backend

chess.com refuse les appels faits par une page web et demande aux programmes de s'identifier. nginx relaie donc deux adresses, avec cache de 5 minutes et limite par visiteur. Un backend ne se justifiera que pour des comptes ou des données partagées.

## 3. Ni framework ni build

Deux pages et des modules natifs suffisent. On le reverra si l'état partagé entre écrans devient difficile à suivre.

## 4. Classement des coups

`judge.js` compare les chances de gain avant et après le coup (formule publique de Lichess). Une seconde courbe, plus douce, distingue encore les coups quand la partie est déjà décidée. Un coup brillant est un vrai sacrifice, bon et nouveau ; « très bon » est le seul coup qui tient la position.

## 5. Niveau estimé

chess.com ne publie pas sa formule. La nôtre part de la perte moyenne par coup et la rapproche du classement connu quand il y a peu de coups. Elle n'est pas calibrée sur des données : elle est présentée comme indicative.

## 6. L'entraînement est une page à part

`/entrainement/` partage les modules, pas l'écran, pour ne pas surcharger l'analyse. L'adversaire par défaut rejoue les coups vus dans les parties du joueur : être perdu vient des coups inattendus, pas des meilleurs.

## 7. Tests de navigateur avec le vrai moteur

Les tests utilisent Stockfish et un faux chess.com. Les évaluations varient un peu d'une machine à l'autre : on vérifie des faits stables (une dame perdue, un mat en 1), jamais un score exact.

## 8. Révision des fautes

Les fautes reviennent après 1, 3, 7, 16 et 35 jours. Ce sont des valeurs usuelles de répétition espacée, choisies sans mesure sur nos joueurs. Cinq positions par jour au plus, pour que la séance reste courte. La séance proposée juste après l'analyse ne compte pas dans le calendrier : retrouver un coup qu'on vient de voir ne prouve pas qu'on l'a retenu. Rejouer le coup de la partie est toujours un échec, même si ce calcul-ci est plus indulgent que l'analyse.

## 9. Point faible d'une ouverture

C'est un constat sur les résultats, pas un avis du moteur : la position, juste après un coup adverse, où le joueur perd le plus de points par rapport au reste de l'ouverture. Il faut au moins 4 parties, un score de 40 % au plus et 15 points d'écart. Ces seuils sont choisis, pas mesurés : quelques parties peuvent relever du hasard, c'est pourquoi le nombre de parties est toujours affiché. Les parties sans résultat ne comptent pas.

## 10. Temps passé sur les fautes

Le temps d'un coup vient des horloges du PGN, relues à chaque ouverture : rien de plus n'est enregistré, et les analyses déjà faites en profitent. La phrase du résumé demande au moins 3 fautes, dont 60 % jouées en moins de 5 secondes. Ces seuils sont choisis, pas mesurés. Une faute dont le temps est inconnu reste comptée dans le total, mais jamais comme rapide.

## 11. Un accueil dans la page, pas par-dessus

Sans pseudo ni partie importée, « Mes parties » montre ce que fait le site et un seul champ, à la place des commandes. Pas de visite guidée ni de fenêtre à fermer. Un pseudo saisi à l'accueil n'est retenu qu'une fois ses parties trouvées : une faute de frappe ne poursuit pas le visiteur.

## 12. Carte à partager

L'image est dessinée dans le navigateur et n'est envoyée nulle part : pas d'hébergement, pas de lien public. `card.js` choisit les textes et n'y met jamais le nom de l'adversaire, qui n'a rien demandé ; `share.js` ne dessine que ce qu'il reçoit. L'image garde les couleurs claires même en mode sombre, car elle est vue hors du site. Elle est prête avant le clic : certains navigateurs refusent d'ouvrir le menu de partage si l'on attend.

## 13. Installable, mais pas hors ligne

Un manifeste et des icônes suffisent pour installer Patzer sur un téléphone. Il n'y a pas de service worker : un cache mal géré servirait une vieille version après chaque mise en ligne. Les icônes PNG viennent de `icon.svg`, avec `node tools/build-icons.mjs`.

## 14. Des sons calculés, éteints au départ

`sound.js` fabrique les trois sons : aucun fichier à charger, aucune licence à suivre. Le site reste silencieux tant que « Sons » n'est pas coché. L'audio n'est créé qu'après un geste, comme les navigateurs l'exigent. `drawBoard` est le seul point d'accroche des coups : un déplacement fait donc un son partout où il est animé.

## 15. Lichess, en direct

Lichess autorise les appels depuis une page web : pas de relais, qui mettrait tous les visiteurs sur la même limite. La politique de sécurité autorise donc `https://lichess.org`, et rien d'autre. Lichess refuse deux téléchargements simultanés : un verrou du navigateur (`navigator.locks`) les met en file, même entre deux onglets. Il envoie 25 parties par seconde : les réponses sont lues au fil de l'eau. Un seul site à la fois, sans mélange, car les classements ne sont pas sur la même échelle.
