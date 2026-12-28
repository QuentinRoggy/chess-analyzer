# Faire travailler un agent depuis une issue

## Le parcours d'une issue

| Étiquette         | Sens                                                     | Qui la pose      |
| ----------------- | -------------------------------------------------------- | ---------------- |
| `spec-a-valider`  | spécification écrite, à relire                           | l'auteur         |
| `ready-for-agent` | validée : un agent peut commencer                        | toi seulement    |
| `agent-en-cours`  | un agent y travaille                                     | l'automatisation |
| `humain`          | réservé à une personne (secrets, serveur, choix produit) | l'auteur         |

Une issue est prête quand quelqu'un qui ne connaît pas le projet pourrait dire, critère par critère, si c'est fait.

## Lancer un agent à la main

Dans Claude, avec le dépôt connecté : « Traite l'issue #12 de QuentinRoggy/chess-analyzer en suivant AGENTS.md, puis ouvre la pull request. » Rien à configurer.

## Lancer un agent en posant l'étiquette

`.github/workflows/agent.yml` est prêt mais **éteint**. Pour l'allumer :

1. Installe l'application GitHub Claude sur le dépôt : https://github.com/apps/claude
2. Sur ton ordinateur, lance `claude setup-token` et enregistre le résultat dans le secret `CLAUDE_CODE_OAUTH_TOKEN`. Les exécutions consomment alors ton abonnement Claude. (Autre possibilité : une clé d'API dans `ANTHROPIC_API_KEY`, facturée à l'usage ; adapter alors la ligne correspondante du fichier.)
3. Settings > Actions > General > Workflow permissions : coche « Allow GitHub Actions to create and approve pull requests ».
4. Crée la variable `AGENT` avec la valeur `oui`.

Pour l'éteindre, supprime la variable.

## Garde-fous

- Seul le propriétaire du dépôt déclenche l'agent, une issue à la fois, 60 minutes au plus.
- Une branche d'agent qui touche à `.github/` ou `nginx/` n'est pas testée automatiquement et n'ouvre pas de pull request : elle attend une relecture.
- L'agent n'a pas accès aux secrets du VPS, et ne fusionne jamais.
- Si le dépôt est public, n'importe qui peut écrire une issue ou un commentaire. **Relis tout, commentaires compris, avant de poser `ready-for-agent`** : l'agent les lira.
