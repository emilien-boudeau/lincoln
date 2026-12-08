# Lincoln

L'actu de tes actions en 30 secondes. Chaque matin à 7 h (Paris), Lincoln lit les titres de presse des 16 dernières heures sur les entreprises de sa bibliothèque, garde les vraies nouvelles, les résume en une phrase et leur donne une note sur **100** : 50 = neutre, plus on s'approche de 100, plus la nouvelle est bonne pour le cours. Chaque visiteur choisit les actions qu'il suit ; s'il n'y a rien de neuf sur elles, rien ne s'affiche.

## Comment ça marche

- `scripts/brief.py` tourne chaque matin à 7 h, heure de Paris, via GitHub Actions (`.github/workflows/brief.yml`) :
  - titres des 16 dernières heures : flux RSS Google Actualités ;
  - cours et variation : Yahoo Finance ;
  - tri, résumé et note : API Claude (modèle réglable avec la variable `LINCOLN_MODELE`, par défaut `claude-haiku-5-5`, soit quelques centimes par mois).
  Il écrit `data/jours/AAAA-MM-JJ.json` (60 jours gardés) et `data/index.json`, puis les commite.
- Les nouvelles du matin restent dans « Ma bourse du jour » jusqu'au brief du lendemain, puis passent dans l'historique. Une nouvelle par action et par jour au maximum.
- `scripts/fiches.py` rédige la fiche de chaque entreprise (`data/fiches/<id>.json` : secteur, activité, offre, création de valeur, opportunités, menaces) ; une fiche est refaite tous les 90 jours.
- Le site (`index.html`, `style.css`, `app.js`) est statique, publié par GitHub Pages. Les actions choisies sont enregistrées dans le navigateur (localStorage), sans compte.

## Bibliothèque

`data/catalogue.json` : une entrée par entreprise.

```json
{"id": "MC.PA", "nom": "LVMH", "code": "MC", "place": "Euronext Paris", "couleur": "#2e4e7e", "recherche": "LVMH"}
```

- `id` : symbole Yahoo Finance (`.PA` pour Paris, rien pour les États-Unis, `.DE` pour Francfort…) ;
- `recherche` : texte cherché dans Google Actualités ;
- `code` et `couleur` : la pastille affichée dans l'appli.
- `requete` (facultatif) : recherche Google Actualités sur mesure, pour les noms ambigus (Visa, Orange…) ;
- `langue` (facultatif) : `en` pour chercher dans l'édition anglophone (sociétés peu couvertes en français).

## Mise en route

1. Ajouter le secret `ANTHROPIC_API_KEY` : Settings → Secrets and variables → Actions → New repository secret.
2. Passer le dépôt en public, puis Settings → Pages → Deploy from a branch → `main` / `(root)`.
3. Lancer un premier brief : Actions → Brief du matin → Run workflow.

Test local sans IA (collecte seule) : `python scripts/brief.py --sans-ia`.

Lincoln est un outil d'information, pas un conseil en investissement.
