# DUL · Espace projet

Outil interne de l'équipe du projet BIM du lycée Dumont d'Urville-Laplace (Caen) : planification et suivi du relevé au scanner **Trimble X9**, documents du projet, équipe.

**Adresse : https://dul.kmauger.com**. Le site n'a aucune fiche sur kmauger.com : seule l'adresse est partagée.

L'accès est réservé aux membres inscrits dans la page **Équipe**. Le dépôt est public, mais il ne contient ni données ni plans : la géométrie des plans, les stations et les documents sont dans Firebase, protégés par les règles de `firestore.rules`.

## Pages

| Page | Rôle |
|---|---|
| Tableau de bord | Avancement global, temps de scan restant, avancement par bâtiment, activité récente |
| Plan de scan | Placement des stations, champ de vision, couverture des parois, proposition automatique, trajet entre stations |
| Avancement | Liste à cocher de toutes les stations, filtrable par bâtiment, statut et campagne, à utiliser sur le terrain |
| Documents | Liens (Drive, Nextcloud…) et, en formule Blaze seulement, fichiers envoyés |
| Équipe | Membres et rôles (administrateur ou membre) |
| Réglages | Compte, import des plans, réglages du scanner (partagés avec l'équipe) |
| Aide | Navigation dans les plans et méthode de calcul |

### Changer de plan

- Le bouton **Extérieurs**, toujours en haut à gauche du plan, ramène au plan masse (touche `Début`).
- La colonne de gauche liste les bâtiments ; un clic ouvre le rez-de-chaussée, les étages s'affichent dessous.
- On peut aussi **double-cliquer un bâtiment** sur le plan extérieur.
- Les flèches ▲ ▼ (ou `Page préc.` / `Page suiv.`) changent d'étage.
- Le fil d'Ariane « Extérieurs › Bât. C › R+1 » est cliquable.
- Chaque plan a son adresse, par exemple `#/plan/C-N01`.

## Mise en route (une seule fois)

### 1. Projet Firebase (formule Spark, gratuite)

1. Sur https://console.firebase.google.com, créez un projet, par exemple `dul-lycee`. Google Analytics n'est pas utile.
2. **Projet créé : `dul-espace-projet`.** **Paramètres du projet › Général › Vos applications › Web (`</>`)** : créez une application Web. Copiez l'objet `firebaseConfig` dans `firebase-config.js`.
3. **Authentication › Commencer › Méthode de connexion** : activez **Adresse e-mail/Mot de passe** (pas de connexion Google).
4. **Authentication › Paramètres › Domaines autorisés** : ajoutez `dul.kmauger.com`.
5. **Firestore Database › Créer une base de données** : choisissez le mode production et la région `europe-west9` (Paris).
6. **Firestore › Règles** : collez le contenu de `firestore.rules`, puis **Publier**.

Avec la Firebase CLI, l'étape 6 se fait avec `firebase deploy --only firestore:rules`.

### 2. GitHub Pages

Dans **Settings › Pages** du dépôt : *Deploy from a branch*, branche `main`, dossier `/ (root)`.

Comme le compte GitHub sert déjà `kmauger.com`, le domaine `dul.kmauger.com` est déclaré par le fichier `CNAME`. Le DNS pointe déjà vers GitHub Pages.

### 3. Premier accès

1. Ouvrez `https://dul.kmauger.com` et cliquez sur « Première connexion : créer mon mot de passe », puis confirmez l'adresse e-mail avec le lien reçu.
2. Comme aucun administrateur n'existe encore, l'écran propose **Devenir administrateur**. Faites-le tout de suite.
3. Dans **Réglages › Plans du lycée**, importez `plans_DUL.json`, qui se trouve dans le dossier Drive du projet (`05 WEB`).
4. Dans **Équipe**, ajoutez l'adresse e-mail de chaque membre. Il crée ensuite son mot de passe avec cette même adresse.

## Données (Firestore)

| Collection | Contenu |
|---|---|
| `membres/{email}` | `nom`, `role` (`admin` ou `membre`) |
| `plans/{id}` | Géométrie DWG convertie, en JSON. `index` liste les niveaux, `site` est le plan masse, les autres documents sont les niveaux (ex. `C-N01`) |
| `stations/{id}` | `plan`, `x`, `y`, `h`, `nom`, `statut`, `campagne`, `note`, `faitLe`, `faitPar`… |
| `chemins/{plan}` | Trajet calculé entre les stations d'un plan |
| `reglages/projet` | Réglages du scanner partagés |
| `documents/{id}` | `titre`, `url`, `cat`, `par`, `le`, et `path` pour un fichier Storage |
| `journal/{id}` | Activité : stations cochées, documents, équipe. On peut ajouter une entrée, pas la modifier |
| `meta/init` | Marque l'initialisation : un seul premier administrateur |

Les coordonnées sont celles des DWG : X ≈ 403 700, Y ≈ 169 700, probablement Lambert I Nord, à confirmer. Le décalage d'origine est (403 500, 169 500).

## Fichiers (Cloud Storage)

Cloud Storage for Firebase demande la formule **Blaze**, même avec un usage gratuit. En Spark, les documents s'ajoutent par lien.

Pour activer l'envoi de fichiers après un passage en Blaze :

1. Mettez `useStorage = true` dans `firebase-config.js`.
2. Créez le bucket dans la console.
3. Publiez `storage.rules`. Les fichiers sont réservés aux membres et limités à 200 Mo.

Les nuages de points restent sur le disque du projet : partagez seulement le lien de leur dossier.

## Structure

```
index.html            écrans d'accès + application
firebase-config.js    configuration Firebase (clés publiques)
js/app.js             accès, navigation, pages
js/fb.js              Firebase (Auth, Firestore, Storage) et adaptateur de données
js/engine.js          moteur de planification X9 (champ de vision, couverture, proposition, trajet)
css/                  charte (bleu capri #455C98, framboise #DF0D46, Montserrat / Public Sans)
assets/               logo DUL Jumeau numérique
firestore.rules       règles d'accès Firestore
storage.rules         règles d'accès Storage (Blaze)
```

Le site est statique : pas de compilation, et les modules Firebase sont chargés depuis `gstatic.com`. Pour le tester en local, lancez `python3 -m http.server` puis ouvrez `http://localhost:8000`. Pensez à ajouter `localhost` aux domaines autorisés si besoin ; il y est par défaut.
