<p align="center"><img src="public/favicon.svg" width="72" alt="Logo V2Liv" /></p>

<h1 align="center">V2Liv</h1>

<p align="center">Le tableau de bord d'un coursier à vélo : revenus, créneaux, pourboires et adresses, lus directement sur ses captures d'écran.</p>

---

V2Liv remplace un tableur. Le coursier importe les captures d'écran de son historique de livraisons, l'app les lit **dans le navigateur**, les range dans Supabase, puis calcule ce qu'il a gagné, quand et où.

- **Un seul utilisateur**, connecté par mot de passe. L'inscription n'existe pas dans l'app.
- **Interface en français**, pensée d'abord pour le téléphone.
- **Aucun serveur maison** : un site statique (Netlify) et une base Supabase protégée par RLS.
- **Les images ne quittent jamais l'appareil**, et les adresses ne vont que dans Supabase : l'OCR et le placement sur la carte tournent en local.

> **Vous reprenez le projet ?** Lisez [Le métier](#le-métier), [Les données](#les-données) et [Pièges à connaître](#pièges-à-connaître) avant de toucher au code : la plupart des erreurs viennent de là.

## Sommaire

1. [Démarrer](#démarrer)
2. [Les pages](#les-pages)
3. [Le métier](#le-métier)
4. [Les données](#les-données)
5. [Architecture](#architecture)
6. [L'import des captures](#limport-des-captures)
7. [Les analyses](#les-analyses)
8. [La carte](#la-carte)
9. [La recherche](#la-recherche)
10. [Interface et thèmes](#interface-et-thèmes)
11. [Performances](#performances)
12. [Déploiement](#déploiement)
13. [Tests](#tests)
14. [Sécurité et vie privée](#sécurité-et-vie-privée)
15. [Pièges à connaître](#pièges-à-connaître)
16. [Où modifier quoi](#où-modifier-quoi)

## Démarrer

Développé avec Node 22.

```bash
npm install
cp .env.example .env   # puis renseigner les deux variables
npm run dev            # http://localhost:5173
```

| Variable | Contenu |
|---|---|
| `VITE_SUPABASE_URL` | URL du projet Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clé publique (`anon` ou `publishable`) |

Tout ce qui commence par `VITE_` finit dans le navigateur : **n'y mettez jamais une clé secrète**.

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement. Il relaie Supabase par `/supabase-proxy` (voir `vite.config.ts`) |
| `npm test` | Tests unitaires (`node --test`) |
| `npm run build` | Vérification TypeScript, puis build dans `dist/` |
| `npm run preview` | Sert le build |
| `npm run adresses` | Régénère la base d'adresses de la carte depuis la Base Adresse Nationale |

Pour une nouvelle base, voir [Les données](#les-données) et [SECURITY.md](./SECURITY.md).

## Les pages

La navigation passe par le hash de l'URL (`#/courses`) : le bouton retour et le rechargement gardent la page.

| Page | Route | Rôle |
|---|---|---|
| Accueil | `#/dashboard` | Semaine en cours jour par jour (gagné, prévu, captures manquantes), mois en cours et total, répartition des gains, graphique des revenus, historique des trajets et shifts, prochain shift, détail par période |
| Analyse | `#/analytics/…` | Sept onglets, décrits dans [Les analyses](#les-analyses) |
| Net et frais | `#/net` | Ce qu'il reste après l'Urssaf, l'impôt et les réparations, prochaine déclaration, simulation d'un montant. La première visite demande la situation du coursier |
| Planning | `#/planning` | Heures travaillées et prévues : ajout, modification, suppression |
| Courses | `#/courses` | Liste filtrable des commandes, modification, suppression |
| Restaurants | `#/restaurants` | Nombre de commandes, gains, distance et pourboires par restaurant |
| Carte | `#/map` | Adresses livrées, classées par livraisons ou par pourboires |
| Réglages | `#/settings` | Synchronisation, export CSV, mode clair ou sombre, palette, montants masqués, repères des graphiques, compte, situation déclarée à l'Urssaf |

Chaque page s'ouvre de la même façon que l'accueil : une réponse sur la carte de la couleur du thème, deux chiffres en tuiles, une seconde réponse sur la carte sombre (`Overview`, `HeroCard`, `NightCard` et `FigureTiles` dans `components/ui/overview.tsx`), puis les listes et graphiques. L'écart entre les cartes est toujours `--bento-gap`.

Les pages sont rangées en quatre groupes (Accueil, Revenus, Activité, Lieux), définis dans `components/navigation.ts` et communs à la barre latérale et au dock mobile. Les filtres vivent dans l'adresse (`q`, `periode`, `filtre`, `lieu` pour les courses, par exemple `#/courses?q=sushi&periode=2026-W50`, voir `lib/route.ts`) : le bouton retour les retrouve, avec la position de défilement. Pour ouvrir une page, passez par `navigate` (`lib/navigation.ts`).

Partout : **Importer des captures**, **Rechercher** (`⌘K` ou `Ctrl K`), masquage des montants. `⌘B` replie la barre latérale. Sur téléphone, le **+** de la barre du bas propose d'importer des captures ou d'ajouter un shift.

## Le métier

### Vocabulaire

| Terme | Sens |
|---|---|
| **Commande** | Une livraison à un client. **Une ligne de la table `livraisons`** |
| **Trajet** (`DeliveryRun`) | Une sortie du coursier : 1 commande (`Simple`), 2 (`Double`) ou 3 (`Triple`) |
| **Code course** | `XXX-999`. Le préfixe abrège le restaurant. **Les codes sont réutilisés au fil des mois** : seul le couple code + date identifie une commande |
| **Planning / shift** | Les heures d'une journée, sans heure de début ni de fin |
| **Créneau** | Une plage réservable (19:00–22:15…), déduite par l'app |
| **Prime** | Bonus fixe, ou supplément par kilomètre lors d'un événement |
| **Régularisation** | Ligne issue d'une facture : elle compte dans la paie, jamais comme trajet |

### Comment un trajet est payé

```
gain = 1 € × nombre de commandes
     + 0,70 € × km        (1,40 € du vendredi soir au dimanche et les jours fériés)
     + prime
     + pourboires
```

- À cela s'ajoute une **base horaire de 7,50 €** par heure de planning (`HOURLY_BASE_RATE`).
- **Pourboire** : 0,22 € de frais sont retenus sur chaque pourboire entier. 2 € donnés deviennent 1,78 €.
- Le pourboire et la prime sont **déjà inclus** dans le gain affiché : ne jamais les ajouter une seconde fois.
- Les distances affichées sont arrondies, d'où une tolérance de 4 centimes.

Ces règles sont dans `src/lib/pay.ts`. Elles servent aussi à repérer les montants mal lus. Pour les totaux, ce sont les factures qui font foi.

## Les données

### `livraisons` : une ligne par commande

| Colonne | Contenu |
|---|---|
| `id` | Ordre d'import, sert aussi au regroupement des trajets |
| `user_id` | Propriétaire, rempli par défaut avec `auth.uid()` |
| `Date` | **Texte `JJ/MM/AAAA`** |
| `Code Course` | `XXX-999`. Les plus anciennes lignes gardent un `#` devant |
| `Restaurant`, `Adresse restaurant`, `Adresse livraison` | Texte lu sur la carte |
| `Type` | `Simple`, `Double`, `Triple` ou `Régularisation` |
| `Gain affiché (€)`, `Distance affichée (km)` | Valeurs du **trajet entier**, répétées sur chacune de ses commandes |
| `Gain réel (€)`, `Distance réelle (km)` | **Part de la commande** : valeur affichée ÷ nombre de commandes |
| `Pourboire (€)`, `Prime (€)` | Part de la commande, incluse dans `Gain réel (€)` |
| `Heure livraison` | `HH:MM`, ou vide si la capture ne la montrait pas |
| `Distance calculée (km)` | Ancienne colonne, laissée vide par l'import |

Exemple fictif : un double de 2,75 km un mardi affiche 3,93 €. Les deux lignes portent `Gain affiché = 3.93` et `Gain réel = 1.965`. Pour additionner, utilisez **toujours** les colonnes « réel ».

### `planning` : les heures par jour

| Colonne | Contenu |
|---|---|
| `Date` | Texte `JJ/MM/AAAA` |
| `Heure` | Durée décimale : `3.25` = 3 h 15. 12 h au plus, par pas de 5 minutes |
| `TYPE` | `Semaine` ou `Week-End`. **Toujours déduit de la date** (`getDayType` dans `pay.ts`) : vendredi, samedi, dimanche et jours fériés sont `Week-End`. Les formulaires ne le demandent pas, `lib/supabase.ts` l'enregistre avec le shift. La valeur enregistrée est recalculée à la lecture (`withDayType`), car les anciens shifts étaient classés à la main |

**Un seul shift par jour et par utilisateur**, avec le total des heures de la journée : l'app l'explique dans une fenêtre, et un index unique le refuse dans la base. Les anciennes journées à plusieurs lignes ont été regroupées ; les lignes d'origine sont dans `planning_avant_regroupement`, inaccessible depuis l'app.

### `profil_fiscal` et `frais_reparation`

La situation déclarée (une ligne par utilisateur : statut, rythme de déclaration, impôt, Acre) et les réparations. Elles ne sont lues qu'à l'ouverture de la page Net et frais ou des Réglages ; la situation se modifie depuis les deux. **Leurs dates sont de vraies dates SQL** (`AAAA-MM-JJ`), contrairement aux autres tables.

Les calculs et les taux sont dans `src/lib/net.ts`. **Cette page suit la date du virement**, pas celle des courses : une semaine (lundi à dimanche) est payée le deuxième lundi qui suit (`PAYMENT_DELAY_DAYS`), et l'Urssaf se déclare sur l'argent reçu. Ses totaux diffèrent donc de ceux de l'accueil. Chaque mois est compté avec son propre taux, car l'Acre peut s'arrêter en cours d'année.

### `geocode_cache`

N'est plus utilisée par l'app : la carte calcule tout sur l'appareil. `SECURITY.sql` s'attend encore à la trouver.

### Scripts SQL (`supabase/`)

| Script | Effet |
|---|---|
| `SECURITY.sql` | Propriétaire des lignes, droits, RLS. Suivre [SECURITY.md](./SECURITY.md) |
| `ADD_POURBOIRE_PRIME.sql` | Colonnes `Pourboire (€)` et `Prime (€)` |
| `ADD_HEURE_LIVRAISON.sql` | Colonne `Heure livraison` |
| `ADD_NET_ET_SHIFT_UNIQUE.sql` | Regroupe les shifts d'une même journée, puis en impose un seul par jour ; tables `profil_fiscal` et `frais_reparation` avec leur RLS |

Ils complètent des tables existantes ; le dépôt ne contient pas leur création. Ils se lancent à la main dans l'éditeur SQL de Supabase.

## Architecture

| Domaine | Choix |
|---|---|
| Interface | React 19, TypeScript strict, Vite 6 |
| Style | Tailwind CSS 4, variables CSS, quelques composants Radix |
| Données | Supabase : `auth-js` et `postgrest-js` seulement |
| OCR | Tesseract.js, en français |
| Carte | Leaflet et OpenStreetMap |
| Graphiques | SVG maison (`PeriodBarChart`), sans bibliothèque |

```mermaid
flowchart LR
  A[Captures d'écran] -->|OCR local| B[Vérification par l'utilisateur]
  B --> C[(livraisons)]
  P[Page Planning] --> D[(planning)]
  C --> E[buildJoinedRuns<br/>commandes → trajets]
  D --> E
  E --> F[Vue générale]
  E --> G[Analytics]
  E --> H[Carte, Restaurants, Recherche]
```

`App.tsx` charge **toutes** les lignes au démarrage, les garde en mémoire et les passe aux pages. Il n'y a ni gestionnaire d'état, ni calcul côté serveur : tout est dérivé avec `useMemo`.

```
src/
├── App.tsx                  session, données, navigation, chargement des pages
├── components/
│   ├── *View.tsx            une page par fichier
│   ├── analytics/           les cinq onglets d'Analytics
│   ├── ScreenshotImportDialog.tsx   import, vérification, enregistrement
│   ├── CommandPalette.tsx   recherche
│   ├── PeriodBarChart.tsx   graphique commun à toute l'app
│   └── ui/                  boutons, cartes, onglets, champs…
├── lib/                     toute la logique, sans React (sauf lazyView)
├── types/database.ts        types partagés
├── assets/adresses-angers.txt   base d'adresses de la carte
├── index.css                styles et variables dérivées
└── palettes.css             couleurs de chaque palette
tests/                       un fichier par module de src/lib
scripts/                     génération de la base d'adresses
supabase/                    scripts SQL
```

**Principe à garder :** les calculs vivent dans `src/lib` sous forme de fonctions pures et testées. Les composants ne font qu'afficher.

### Des commandes aux trajets

La base ne stocke pas les trajets. `buildJoinedRuns` (`lib/analytics.ts`) les reconstitue : le même jour, les commandes de même type, même gain réel et même distance réelle sont réunies, jusqu'à 2 ou 3 selon le type. Modifier le gain d'une seule commande d'un double **casse donc le trajet**.

### Totaux

`buildPeriodSummaries` produit les résumés par jour, semaine ISO, mois ou année. Seuls les shifts **du jour ou passés, dont la date a des courses,** comptent dans les heures : une journée planifiée mais sans import ne fausse pas le taux horaire.

## L'import des captures

Les captures viennent de l'historique de l'app de livraison : des cartes rouges, séparées par jour. Toutes ont la même mise en page. Chaque texte est donc reconnu **par sa position**, pas par son contenu.

| Étape | Fichier | Rôle |
|---|---|---|
| 1. Préparer | `screenshotReader.ts` | Agrandit les captures réduites à 1 179 px, trouve les cartes et les titres de jour |
| 2. Découper | `cardLayout.ts` | Repère l'en-tête, les lignes, les épingles restaurant et client |
| 3. Lire | `cardReader.ts` | Lit chaque ligne seule, réessaie avec d'autres marges si le format est inattendu |
| 4. Nettoyer | `ocrText.ts` | Codes, adresses, montants, dates ; confusions comme `O`/`0` ou `I`/`1` |
| 5. Contrôler | `pay.ts` | Compare le gain à la formule de paie |
| 6. Assembler | `screenshotAssembly.ts` | Réunit les cartes coupées entre deux captures, propage les dates, retire les doublons |
| 7. Compléter | `missingTimes.ts` | Retrouve les heures manquantes des commandes déjà enregistrées |
| 8. Valider | `ScreenshotImportDialog.tsx` | L'utilisateur vérifie, corrige et enregistre |

Règles à respecter :

- **Ne jamais inventer.** Un code illisible reste vide, un montant incohérent est signalé, une date incertaine est demandée.
- **Ne jamais écraser sans accord.** Une commande existante (même code, même date) est seulement complétée. Remplacer une valeur demande une action de l'utilisateur.
- **La plus petite heure gagne.** L'app de livraison modifie parfois une heure après coup : entre deux captures, on garde la première heure.
- **Un pourboire doit être plausible** : un nombre entier d'euros moins 0,22 €.

Tesseract et son modèle français sont servis par l'app elle-même (`public/ocr`, copiés par `scripts/copy-ocr.mjs` avant `dev` et `build`), puis gardés par le navigateur. Les images, elles, ne quittent pas l'appareil.

## Les analyses

| Onglet | Route | Contenu |
|---|---|---|
| Résumé | `#/analytics` | Meilleur service de la semaine, meilleur créneau par type de jour, chiffres clés, meilleures périodes et plus creuses |
| Records | `#/analytics/records` | Records de gains, de rendement, de volume et séries, avec la moyenne ; dernier record battu ; semaine et mois en cours face au record |
| Leviers | `#/analytics/leviers` | Semaine et week-end séparés : ce qui va avec un bon service, composition d'une heure, rendement par type de trajet, distance et restaurant |
| Créneaux | `#/analytics/creneaux` | Classement des créneaux, semaine type, comparaisons |
| Évolution | `#/analytics/evolution` | Taux horaire dans le temps et par jour, records de journée, progression à conditions égales |
| Pourboires | `#/analytics/pourboires` | Pourboires, primes, meilleurs jours |
| Trajets | `#/analytics/trajets` | Simples, doubles, triples et records |

### Deux taux horaires différents

- **Rendement** (Résumé, Créneaux) : base + courses, **hors pourboires**. Il sert à comparer des moments, et un pourboire dépend du client, pas de l'heure.
- **Taux horaire** (Vue générale, Évolution) : total gagné, **pourboires compris**.

### Records et leviers

- `lib/services.ts` rattache les trajets aux services. Un trajet dure de la livraison précédente à la sienne, **attente comprise** ; au-delà de 60 min, ou pour le premier du service, la durée est inconnue et le trajet n'est pas compté.
- **Leviers** : les services d'un même tarif sont coupés à la médiane et les deux moitiés comparées. Un écart que le hasard pourrait expliquer (test de Welch, `t < 2`) est affiché comme non concluant. C'est un lien, pas une cause.
- **Restaurants** : chaque trajet est comparé à ce que son temps rapporte d'habitude au même tarif ; seuls les écarts nets (`t ≥ 2,5`) sont affichés.
- **À conditions égales** : 8 semaines contre les 8 d'avant, chaque type de service comparé à lui-même, avec les mêmes poids.
- `lib/records.ts` : une égalité ne bat pas un record, et il faut au moins 5 valeurs pour en avoir un.

### Retrouver les créneaux

Le planning ne donne qu'une durée par jour. `lib/shifts.ts` contient les créneaux réservables par type de jour (lundi–jeudi, vendredi, samedi, dimanche et fériés). `matchShifts` cherche la combinaison dont la durée correspond aux heures prévues et qui entoure le mieux les heures de livraison, avec au plus un créneau par service.

- Entre deux réponses équivalentes, la plus courte gagne, puis la plus habituelle. La journée est alors marquée incertaine.
- Une journée à plusieurs créneaux dont une commande n'a pas d'heure est écartée.
- Les créneaux se comparent **par type de jour** : le tarif du week-end fausserait un classement général.
- Un créneau doit avoir été travaillé au moins 3 fois pour être désigné meilleur (`MIN_SERVICES`).

Si l'app de livraison propose de nouveaux créneaux, mettez à jour `SHIFT_TEMPLATES`.

## La carte

`lib/geocoder.ts` place les adresses à partir d'un extrait de la Base Adresse Nationale (15 km autour d'Angers), livré avec l'app. Il tolère les abréviations, les fautes et les communes voisines. **Dans le doute, il ne place rien** : l'adresse apparaît dans « Adresses à vérifier ».

| Précision | Affichage |
|---|---|
| `numero` | Point plein : numéro exact |
| `estime` | Pointillé : entre deux numéros voisins |
| `rue` | Pointillé : milieu de la rue |

**Classement des pourboires** (`lib/tips.ts`) : par nombre ou par montant. Sur un trajet groupé, rien n'indique quelle adresse a donné. Le pourboire est donc partagé entre les adresses, compté pour chacune et signalé comme « partagé ».

Pour changer de ville : adapter `SOURCE`, `CENTER`, `ORIGIN` et `RADIUS_KM` dans `scripts/build-address-base.mjs`, reporter `ORIGIN` dans `geocoder.ts`, changer le centre de la carte dans `MapView.tsx`, puis lancer `npm run adresses`.

## La recherche

`lib/search.ts` comprend une période, une mesure et des mots libres dans la même phrase :

- `hier`, `12 juin`, `semaine 24`, `ce mois`, `juin 2026`
- `pourboires avril`, `km cette semaine`
- `meilleur vendredi`, `meilleur créneau`, `plus gros pourboire`
- un restaurant, un code ou une adresse

Les chiffres sont calculés par `buildStats`. Pour en ajouter un, complétez cette fonction, avec ses synonymes dans `keywords`.

## Interface et thèmes

- **Sept thèmes de caractère** (Ciel, le thème de départ, Royal, Braise, Flamant, Radar, Trame, Spectre), avec leurs couleurs et leur forme, **sept sobres** (Origine, Volt, Titane, Ambre, Billet, Signal, Cobalt) et une couleur libre, en clair et en sombre. Les couleurs sont dans `src/palettes.css` ; leur contraste est vérifié par les tests.
- **Toujours passer par les variables** : `--canvas`, `--surface`, `--surface-raised`, `--surface-muted`, `--ink`, `--muted`, `--line`, `--accent`, `--accent-ink`, `--accent-text`, `--chart-*`. Aucune couleur en dur dans un composant.
- Facultatif : `--pop` (boutons principaux, jour en cours), `--figure` (grands montants), `--rail-*` (barre latérale) et la forme (`--radius-*`, `--figure-*`, `--font-label`). Les valeurs par défaut sont en tête de `src/palettes.css`.
- La couleur sert à repérer, jamais à remplir un grand bloc de données : pastilles de date (`--tint`), type de trajet (`RunMark`), trois premiers d'un classement (`Rank`), mois en cours.
- `--accent-text` sert au texte coloré, `--accent` aux fonds : ils ne sont pas interchangeables.
- Le thème est appliqué dans `index.html` avant le premier affichage, pour éviter un flash.

Direction voulue : sobre, proche d'une app bancaire. Pas de tramage, pas de pastel, pas de décor gratuit. L'app doit rester utilisable de 320 px à un grand écran, au clavier comme au doigt.

Préférences gardées dans le navigateur (`localStorage`) :

| Clé | Contenu |
|---|---|
| `v2liv-sidebar-collapsed` | Barre latérale repliée |
| `v2liv-theme` | Clair, sombre (par défaut) ou système |
| `v2liv-base` | L’apparence de base (Ciel, sombre) a déjà été appliquée une fois |
| `v2liv-palette` | Palette et couleur libre |
| `v2liv-chart-preferences` | Moyenne, médiane, moyenne mobile, défilement |
| `v2liv-hide-amounts` | Montants masqués |

### Les listes

Toutes les listes se lisent de la même façon, avec les composants de `components/ui/list-row.tsx` (`LinkRow`, `ListRow`, `DateTile`) ou, dans un tableau, les classes `row-title`, `row-meta` et `row-value` : à gauche de quoi il s'agit, à droite combien, et sous chacun une seule ligne de détail en gris. Une estimation reste en gris (`soft`). Les heures s'écrivent « 3 h 30 » (`formatDuration`), les jours proches « Hier » ou « Demain » (`lib/display.ts`).

## Performances

- **Chaque page est un fichier séparé** (`lib/lazyView.ts`). La première arrive en même temps que les données, les autres suivent quand le navigateur est libre. La carte attend sa première visite.
- **Après un déploiement**, une page restée ouverte peut demander un fichier disparu : elle se recharge une fois. Si l'échec persiste, `LoadBoundary` affiche un message.
- **Les fichiers de `/assets`** portent une empreinte dans leur nom et sont gardés un an (`public/_headers`).
- Avant d'ajouter une dépendance, regardez son poids dans la sortie de `npm run build`.

## Déploiement

Site statique sur Netlify : commande `npm run build`, dossier `dist`, et les deux variables `VITE_*` à définir dans l'interface de Netlify.

`netlify.toml` **annule le déploiement** quand le push ne modifie rien de visible (documentation, tests, SQL). Si vous ajoutez un fichier qui influe sur le build hors de `src/` et `public/`, ajoutez-le à cette liste. Sur le plan gratuit, chaque mise en production consomme des crédits : mieux vaut regrouper les changements.

Les migrations SQL ne sont pas automatiques : lancez-les **avant** de déployer le code qui en dépend.

## Tests

```bash
npm test
```

Les tests couvrent la logique de `src/lib` sans navigateur. `tests/loadModule.mjs` compile les modules à la volée : un module testé ne doit donc utiliser ni `import.meta`, ni import propre à Vite (`?url`).

À vérifier à la main, car non couvert : la lecture d'images réelles, l'affichage et la connexion. Après une modification de l'OCR, relisez un lot de captures connues et comparez **tous** les champs. Essayez aussi des images réduites, comme celles envoyées par messagerie.

## Sécurité et vie privée

- Le dépôt est **public**. N'y mettez jamais de capture, d'export, de facture ni d'adresse réelle, y compris dans les tests.
- `photos/`, `05/`, `supabase/.temp/` et les fichiers `.env` sont ignorés par Git et doivent le rester.
- La clé publique est visible dans le navigateur : c'est la RLS qui protège les données. Les règles vérifient que `user_id = auth.uid()`.
- Avant toute écriture en masse dans la base : sauvegarder la table, vérifier que chaque ligne est bien celle attendue, écrire, puis tout relire.

La mise en place complète est dans [SECURITY.md](./SECURITY.md).

## Pièges à connaître

1. **Les dates sont du texte `JJ/MM/AAAA`.** Un tri SQL sur `Date` est faux. Passez par `parseFrenchDate`.
2. **Commandes ≠ trajets.** Compter les lignes donne les commandes. Les trajets viennent de `buildJoinedRuns`.
3. **« Affiché » ≠ « réel ».** Additionner les colonnes « affiché » compte les doubles deux fois et les triples trois fois.
4. **Pourboires et primes sont inclus** dans le gain.
5. **Le vendredi est payé en deux parties** : semaine avant 18 h, week-end à partir de 18 h (`EVENING_START`), selon l'heure de livraison. Un vendredi férié est entièrement au tarif week-end. `buildRateParts` fait ce partage pour les statistiques ; un vendredi impossible à partager est laissé de côté. Le planning, lui, garde un seul type par jour.
6. **Un code ne suffit pas** à identifier une commande : il faut la date.
7. **Les régularisations** comptent dans la paie mais pas dans les trajets. Filtrez avec `ADJUSTMENT_TYPE` ou `orderCount > 0`.
8. **Une colonne peut manquer.** L'import n'envoie `Heure livraison` que si les lignes chargées la contiennent.
9. **Supabase renvoie 1 000 lignes au plus** par requête : `fetchAll` pagine.
10. **La clé de session** `sb-<projet>-auth-token` est construite dans `lib/supabase.ts`. La changer déconnecte l'utilisateur.

## Où modifier quoi

| Besoin | Fichier |
|---|---|
| Tarif, prime, jours fériés | `src/lib/pay.ts` |
| Taux Urssaf, impôt, Acre (à revoir chaque année) | `REGIMES` et `RATES_YEAR` dans `src/lib/net.ts` |
| Base horaire | `HOURLY_BASE_RATE` dans `src/lib/analytics.ts` |
| Créneaux réservables | `SHIFT_TEMPLATES` dans `src/lib/shifts.ts` |
| Nouvelle mise en page des captures | `src/lib/cardLayout.ts` |
| Mot ou nom toujours mal lu | `src/lib/ocrText.ts` |
| Nouvelle colonne | script dans `supabase/`, `src/types/database.ts`, import, export CSV |
| Nouvelle page | `NavTab`, `components/navigation.ts`, `VIEWS` dans `App.tsx`, `CommandPalette.tsx` |
| Nouvel onglet d'Analytics | `src/components/analytics/sections.ts` et `AnalyticsView.tsx` |
| Nouvelle palette | `src/palettes.css` et `PALETTES` dans `src/lib/palette.ts` |
| Réponse de la recherche | `buildStats` dans `src/lib/search.ts` |

---

Adresses : [Base Adresse Nationale](https://adresse.data.gouv.fr), Licence Ouverte 2.0. Fond de carte : © contributeurs OpenStreetMap.
