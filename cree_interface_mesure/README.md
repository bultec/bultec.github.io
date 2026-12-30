# Interface web — Créateur d'interface de mesure

Reproduction en HTML, CSS et JavaScript de l'interface utilisateur du
programme Tkinter `source/cree_interface_mesure.py`, avec la génération
réelle des fichiers.

La page reprend les onglets, les champs, les notes, les lignes dynamiques
et les aperçus de la version Python. Elle produit :

- l'esquisse Arduino `.ino` avec la configuration JSON embarquée et les
  zones utilisateur (**Générer le fichier Arduino**) ;
- la configuration JSON seule (**Fichier → Enregistrer la configuration…**),
  destinée à être chargée dans `source/interface_web` ;
- l'ancienne page HTML autonome, en insérant le JavaScript `my_init` dans
  le modèle `source/web_sciences_complet.html` (**Générer l'ancienne page
  HTML**). Cette sortie reste disponible pendant la transition sous
  l'appellation « ancienne page ».

L'affichage des mesures est assuré par `source/interface_web` :
voir son README pour le chargement d'un `.json` ou d'une esquisse `.ino`
et pour la liaison Web Serial. Le pied de page de `interface_web` contient
un lien **Créer une configuration…** vers ce générateur ; il est masqué
lorsque l'interface est intégrée dans une page du notebook.

## Versions en ligne

Le générateur est publié avec le site Web-Sciences à l'adresse
[https://www.web-sciences.fr/cree_interface_mesure/](https://www.web-sciences.fr/cree_interface_mesure/).

L'interface d'affichage des mesures est publiée à l'adresse
[https://www.web-sciences.fr/interface_web/](https://www.web-sciences.fr/interface_web/).

Les deux dossiers sont copiés côte à côte à la racine du dépôt du site.
Le lien **Créer une configuration…** du pied de page de l'interface vers
ce générateur fonctionne donc aussi en ligne.

## Lancer le générateur en local

Ouvrir directement `index.html` dans un navigateur récent
(Chrome, Edge, Firefox…). Aucune installation, aucun serveur et aucune
dépendance externe ne sont nécessaires.

L'ancienne page générée utilise Chart.js depuis un CDN : une connexion
Internet est nécessaire pour afficher son graphique. `source/interface_web`
embarque Chart.js localement et fonctionne sans réseau.

## Structure

```
source/cree_interface_mesure/
├── index.html              fenêtre, menus, onglets et formulaires
├── css/
│   └── style.css           thème harmonisé avec interface_web, responsive
├── js/
│   ├── donnees.js          libellés, notes et types de mesure
│   ├── modele-page.js      copie encodée de web_sciences_complet.html
│   ├── apercu.js           construction et coloration des aperçus
│   ├── generation.js       validation, génération, import/export, disque
│   └── app.js              interactions de l'interface
├── outils/
│   └── encoder_modele.js   régénère js/modele-page.js depuis le modèle
└── README.md
```

Le modèle HTML est embarqué dans `js/modele-page.js` pour rester utilisable
depuis un fichier local (`file://`), où `fetch` est bloqué. Après une
modification de `source/web_sciences_complet.html`, régénérer la copie :

```
node source/cree_interface_mesure/outils/encoder_modele.js
```

`modele-page.js`, `web_sciences_complet.html` et `encoder_modele.js` ne
concernent que l'ancienne page HTML ; ils seront supprimés à la fin de la
transition.

## Écrans reproduits

- **Barre de titre** et menu **Fichier** (nouvelle configuration,
  chargement JSON/esquisse, enregistrement, quitter).
- **Sortie** : nom de sortie et bouton « Parcourir… » (dossier de sortie
  dans le navigateur, chemin de fichier dans la version Tkinter).
- **Expérience** : modes par point / temporel / commande, titre du
  graphique, précision, caractères par ligne, options de copie et options
  liées au mode.
- **Commandes** : lignes texte du bouton (ou titre de la carte pour une
  commande paramétrée) / commande Arduino, case
  **Périodique** et intervalle en millisecondes (désactivé si la case est
  décochée), ajout et suppression. En mode commande, chaque commande donne
  une fonction `action_<commande>()` à compléter dans l'esquisse Arduino.
  Une commande `unique` exécute l'action, acquiert les tuiles, publie leurs
  valeurs puis `end`. Une commande périodique répète l'acquisition et la
  publication toutes les `intervalle_ms` millisecondes (50 à 60000, défaut
  1000) jusqu'à l'envoi de `stop`. Une seule commande périodique peut être
  active : toute nouvelle commande reconnue arrête d'abord la précédente.
  Hors mode commande, la case **Périodique** et son intervalle sont
  désactivés.
  - Case **Avec paramètre** (mode commande uniquement) : ajoute un champ
    numérique au bouton. La commande est alors forcément `unique` (case
    **Périodique** décochée et désactivée) et reçoit un paramètre
    `parametre` dans la configuration : `libelle`, `variable` (identifiant
    C de la variable globale), `type` (`nombre` uniquement), `unite`,
    `defaut`, et facultativement `min`, `max` et `pas`. L'esquisse déclare
    `float <variable> = <defaut>;` avant les fonctions et zones
    `lire_<cle>()` / `calculer_<cle>()`, qui peuvent l'utiliser. Le code
    Arduino envoie `<code>:<valeur>` (par exemple `cal:1.25`) ; la carte
    met à jour la variable et répond `parametre recu`, sans `end` ni
    mesure. Une valeur non numérique, hors bornes ou un code inconnu
    répond `parametre invalide`. Sans acquisition périodique active, la
    commande acquiert les mesures sans rien publier ; avec une acquisition
    périodique active, le cycle suivant utilise la nouvelle valeur sans
    publication immédiate. Le champ texte de la commande est alors présenté
    comme le **titre de la carte** (le bouton de la carte reste **Envoyer**).
    Les commandes paramétrées sont des cartes dans
    l'onglet **Tuiles** de `source/interface_web`, pas des boutons de la
    barre supérieure.
- **Séries** : lignes grandeur / unité, ajout et suppression, synchronisées
  avec l'onglet Arduino. Une broche vide marque une série **calculée** :
  aucune constante `PIN_SERIE_n` n'est générée et la valeur est produite par
  la fonction `calculer_serie_n()` de l'esquisse.
- **Axes** : grandeur et unité de X et Y, copie de la première série sur Y.
- **Tuiles** : onglet désactivé hors mode commande, lignes
  clé, type, titre, grandeur, unité, voie, **mesure**, minimum et maximum
  (jauge), **valeur initiale**, ajout et suppression. Chaque tuile est
  enregistrée dans la configuration JSON et dans le bloc `CONFIG_JSON` de
  l'esquisse pour que `source/interface_web` l'affiche. Les types
  d'affichage sont `valeur`, `jauge`, `voyant`, `texte` et `graphe`. La
  colonne **Valeur initiale** est éditable pour `valeur`, `jauge`, `voyant`
  et `texte` ; elle est masquée pour `graphe`, tout en conservant une
  éventuelle valeur importée. La colonne **Mesure** choisit le mode de
  lecture de la voie : `Auto` (défaut), `tension`, `brut`, `numerique` ou
  `duree`. `Auto` retient `tension` lorsque la voie est vide ou commence
  par `A`, et `numerique` sinon ; pour un `voyant`, `Auto` privilégie
  `numerique` lorsqu'une voie est renseignée. Au changement de type, une
  tuile passée en `texte` vide et désactive sa voie et sa mesure ; un
  `voyant` sans voie désactive la mesure, et un `voyant` avec voie choisit
  `numerique` si la mesure était sur `Auto`. Les champs désactivés ou
  masqués conservent l'alignement des colonnes. Ce choix n'a d'effet que
  sur l'esquisse Arduino ; l'affichage des tuiles l'ignore.
- **Arduino** : nom de l'esquisse, tension de référence, ADC,
  broches et types des séries, abscisse envoyée par Arduino, acquisition
  temporelle et déclenchement par front (broche et sens du front). Ces
  réglages sont toujours actifs selon le mode ; l'esquisse est générée par
  **Générer le fichier Arduino**.
  Une broche de série vide, ou une abscisse vide en mode point lorsque
  l'abscisse n'est pas saisie, produit une mesure calculée plutôt qu'une
  lecture physique.
- **Aperçu Arduino** : esquisse générée, code coloré, actualisé à la saisie.
- **Configuration JSON** : onglet le plus à droite ; aperçu du JSON exporté
  par **Enregistrer la configuration…**, identique à l'état courant du
  formulaire, actualisé à la saisie.
- **Barre de statut** avec les boutons **Générer l'ancienne page HTML**,
  **Quitter** et **Générer le fichier Arduino**.

## Génération

Le bouton **Générer le fichier Arduino** valide la configuration et les
réglages Arduino, puis produit l'esquisse `<esquisse>.ino` dans un dossier
portant le nom de l'esquisse (`<sortie>/<esquisse>/`). L'esquisse embarque
la configuration dans son bloc `CONFIG_JSON` et conserve les zones
utilisateur si une esquisse a été chargée.

Le bouton **Générer l'ancienne page HTML** produit uniquement la page HTML
autonome historique. Les réglages Arduino ne sont pas validés pour cette
sortie. Pour l'affichage avec `source/interface_web`, utiliser plutôt
**Générer le fichier Arduino** ou **Enregistrer la configuration…**.

La génération applique les mêmes validations que la version Python :

- mode valide ;
- en modes point et temporel : au moins une série, au moins une commande,
  grandeur des axes X et Y renseignée ;
- tuiles (sur l'enregistrement JSON et la génération) : identifiant unique,
  clé requise et conforme à `[A-Za-z0-9_]{1,8}`, type connu, `min < max`
  pour une jauge, `points_max` entre 10 et 5000 pour un graphe, précision
  entre 0 et 10 ; un mode commande sans tuile reste accepté ;
- nature des tuiles : `valeur`, `jauge` et `graphe` sont numériques,
  `voyant` désigne un état et `texte` une chaîne. Une même clé ne peut pas
  mélanger ces natures (les tuiles numériques peuvent partager une clé
  entre elles, plusieurs voyants une clé d'état, plusieurs textes une clé
  texte). Une tuile `texte` ne peut avoir ni voie physique `arduino_pin` ni
  `type_mesure` : cette configuration est refusée ;
- en mode commande avec au moins une tuile ou une commande paramétrée : le
  code `stop` est réservé à l'arrêt et les codes de commande doivent être
  uniques ;
- commandes paramétrées (`parametre` présent) : le mode doit être `unique`
  (`mode` absent ou `null` équivaut à `unique`), le code Arduino est requis,
  sans `:` et différent de `stop` ; `type` vaut `nombre` (vide ou absent
  accepté) ; `variable` est un identifiant C `[A-Za-z_][A-Za-z0-9_]*`, ni
  un mot réservé C, ni déjà utilisé par une autre commande ; `defaut` est
  un nombre requis (virgule décimale acceptée) et, s'ils sont fournis,
  `min`/`max`/`pas` sont des nombres, `pas > 0`, `min <= max` et
  `min <= defaut <= max` ;
- commandes périodiques : intervalle requis et compris entre 50 et
  60000 ms ;
- nom d'esquisse valide et broches valides pour les séries et pour
  l'abscisse non saisie en mode point (esquisse Arduino). Une broche vide
  est acceptée et produit une série ou une abscisse calculée ; une broche
  non vide doit respecter `[A-Za-z0-9_]+` ;
- déclenchement par front activé en mode temporel : broche de déclenchement
  requise et conforme à `[A-Za-z0-9_]+`, sens du front `montant` ou
  `descendant`.

Le nom de sortie est utilisé sans extension pour l'esquisse et la
configuration JSON (le nom de l'esquisse sert de repli). Lors de la
génération de l'ancienne page HTML, l'extension `.html` est ajoutée si
nécessaire (`essai` → `essai.html`). Les erreurs sont affichées dans une
boîte de dialogue.

Selon le navigateur, l'écriture se fait de deux façons :

- **Chrome / Edge** : « Parcourir… » choisit un dossier. Les fichiers sont
  écrits dans ce dossier : l'esquisse dans le sous-dossier `<esquisse>/`
  (`<esquisse>.ino`), comme avec la version Python ; l'ancienne page HTML à
  la racine du dossier.
- **Autres navigateurs** : les fichiers sont téléchargés séparément. Le
  dossier de l'esquisse est alors recréé par l'utilisateur dans l'IDE
  Arduino.

## Configuration et esquisse

- **L'esquisse Arduino** embarquée contient la même configuration dans un
  commentaire de bloc copiable tel quel :
  ```
  /*
  CONFIG_JSON_BEGIN
  {
    "version": 2,
    ...
  }
  CONFIG_JSON_END
  */
  ```
- **Enregistrer la configuration…** produit un JSON portant le même nom
  que la sortie, sans son éventuelle extension HTML (`essai` ou
  `essai.html` → `essai.json`). C'est le format attendu par
  `source/interface_web`, seul ou via le bloc
  `CONFIG_JSON` de l'esquisse. L'onglet **Configuration JSON** montre ce
  même contenu avant l'enregistrement : il peut être copié tel quel dans
  `get_interface` du notebook.
- La configuration générée contient toujours `"arduino": {"actif": true,
  ...}` pour rester compatible avec `source/interface_web`. Les anciens
  fichiers contenant `ouvrir_apres` ou `"actif": false` restent chargeables :
  `ouvrir_apres` est ignoré et l'esquisse est considérée comme active.
- **Charger une configuration JSON…** restaure tous les champs (tuiles et
  commandes périodiques ou paramétrées comprises), sans le code Arduino.
  Les clés JSON
  inconnues sont conservées de façon best-effort : clés racine inconnues
  et champs inconnus par tuile (mémorisés par `id`) sont réémis à
  l'export suivant. Un champ géré homonyme est écrasé, une tuile supprimée
  perd ses champs inconnus et l'ordre des clés racine peut changer. Cette
  mémoire est réinitialisée à chaque nouvelle configuration ou import.
- **Charger une esquisse Arduino…** relit le bloc `CONFIG_JSON_BEGIN` /
  `CONFIG_JSON_END`, restaure le formulaire et conserve les corps de code
  encadrés par les marqueurs `ZONE UTILISATEUR`.
- La zone `setup` reçoit les initialisations matérielles (`pinMode`, etc.)
  entre `Serial.begin(9600);` et `delay(1);`. Son contenu est conservé lors
  du rechargement et des générations suivantes. Une esquisse plus ancienne,
  sans marqueurs dans `setup()`, est aussi relue en récupérant les lignes
  personnalisées ajoutées dans cette fonction.
- Les constantes `VREF`, `ADC_MAX`, `PIN_SERIE_n`, `PIN_ABSCISSE`,
  `DUREE_MS`, `N_POINTS`, `pin_declenchement` et `PIN_<cle>` des tuiles,
  ainsi que les expressions de lecture par défaut, sont relues dans
  l'esquisse pour mettre le formulaire à jour. Le sens du front est déduit
  de la condition de détection présente dans `attendre_declenchement()`.
- Les lectures générées sont optimisées : chaque voie physique affecte sa
  variable de mesure puis la renvoie, par exemple
  `mesure_serie_1 = analogRead(PIN_SERIE_1) * VREF / ADC_MAX;` suivi de
  `return mesure_serie_1;`. Les variables `float mesure_serie_n = NAN;` et,
  en mode point, `float mesure_abscisse = NAN;` sont déclarées une fois pour
  toutes. Elles suivent automatiquement la broche du formulaire, même après
  la suppression ou la réorganisation des séries.
- Une série dont la broche est vide n'émet pas de `PIN_SERIE_n` : elle
  définit une fonction `calculer_serie_n()` dans une zone utilisateur. En
  mode point sans abscisse saisie, une abscisse vide définit de même
  `calculer_abscisse()`. Le corps par défaut renvoie `NAN` et un commentaire
  liste les `mesure_*` déjà disponibles. `acquerir_mesures()` lit d'abord
  l'abscisse et les séries physiques, puis calcule l'abscisse et les séries
  sans broche, dans cet ordre.
- Lors d'une génération suivante, le code utilisateur est réinjecté par
  indice (`lire_serie_1`, `calculer_serie_1`, `lire_abscisse`,
  `calculer_abscisse`, …) ou par nom de fonction (`setup`,
  `attendre_declenchement`, `action_allume_rouge`, `action_eteindre`, …) et
  l'aperçu Arduino affiche ce code conservé. Si le nombre de séries ou de
  commandes a changé, une confirmation est demandée. Une zone de lecture
  restée au défaut voit sa broche mise à jour vers la constante
  `PIN_SERIE_n` (ou `PIN_ABSCISSE`) ; les commentaires et l'indentation sont
  conservés. Les deux formes de lecture par défaut, `return ...;` et
  `mesure_... = ...; return mesure_...;`, sont reconnues au rechargement.
  Un corps personnalisé n'est jamais modifié.
- En mode commande sans tuile ni commande paramétrée, la boucle `loop()`
  conserve le comportement manuel : elle lit une commande avec
  `lire_commande()` et appelle la fonction `action_<commande>()`
  correspondante. Le corps de chaque fonction est une zone utilisateur ;
  il envoie par défaut `OK`, puis reste modifiable pour ajouter l'action
  matérielle.
- En mode commande avec au moins une tuile ou une commande paramétrée,
  l'esquisse est construite à partir de celles-ci. Chaque tuile numérique ou
  `voyant` portant une voie définit une fonction `lire_<cle>()` (zone
  utilisateur) et une variable `float mesure_<cle> = NAN;`. Par défaut, la
  fonction affecte `mesure_<cle>` puis la renvoie
  (`mesure_<cle> = ...; return mesure_<cle>;`). Pour un `voyant` avec voie,
  le type de mesure par défaut est `numerique` ; les fonctions restent
  numériques (`float lire_*()` / `calculer_*()`) et les zones utilisateur
  sont conservées. La première tuile d'une voie est lue ; les tuiles ou clés
  partageant cette voie réutilisent la mesure
  (`return mesure_<proprietaire>;`), donc chaque voie physique n'est lue
  qu'une fois par cycle. Une tuile numérique ou `voyant` sans voie définit
  une fonction `float calculer_<cle>()` dont la zone utilisateur renvoie
  `NAN` par défaut : la clé n'est pas publiée tant que le calcul n'est pas
  écrit. Le commentaire de la zone liste les `mesure_<cle>` disponibles.
  Plusieurs tuiles partageant une clé ne produisent qu'une fonction et
  qu'une ligne de publication.
- Une tuile `texte` ne porte jamais de voie : elle déclare
  `String mesure_<cle> = "";` et une fonction `String calculer_<cle>()`
  (zone utilisateur) qui renvoie `""` par défaut. Sa publication appelle
  `publier_texte(cle, valeur)` sans test `isfinite` ; ce helper remplace les
  retours ligne par des espaces avant d'envoyer `CLÉ=texte`. Les clés texte
  ne génèrent ni `PIN_<cle>` ni `lire_<cle>()`.
- Lors d'une reprise d'esquisse, une ancienne tuile texte dont la fonction
  `calculer_<cle>()` était numérique (`float`) est migrée : si son corps est
  resté le modèle `return NAN;`, il est remplacé par le modèle `String`
  (`return "";`) ; si le corps a été personnalisé, il est conservé et un
  avertissement signale que le type de retour devient `String`.
- Le cycle de mesure est alors non bloquant : la commande est détectée par
  un silence de 100 ms après le dernier caractère, sans fin de ligne. Après
  l'action, l'esquisse acquiert toutes les tuiles, publie les valeurs
  numériques finies sous la forme `CLÉ=valeur` (point décimal, trois
  décimales), les voyants sous la forme `0`/`1`/`2` traduite en
  `arret`/`marche`/`alerte` (les autres nombres restant au format décimal) et
  les textes sous la forme `CLÉ=texte`, puis termine une commande `unique`
  par `end`. Une commande périodique répète l'acquisition et la publication
  à intervalle régulier, sans `end` entre les cycles ; `stop` arrête la
  répétition, appelle `arreter_mesure()` (zone utilisateur) puis publie
  `end`.
- Les zones `lire_<cle>`, `calculer_<cle>` et `arreter_mesure` sont
  conservées au rechargement. Une zone de lecture restée au défaut voit sa
  broche remplacée par la constante `PIN_<cle>` ; un corps personnalisé
  n'est jamais modifié.
- Chaque commande paramétrée ajoute une variable globale
  `float <variable> = <defaut>;` (commentée par son libellé et son unité),
  déclarée avant les fonctions `lire_<cle>()` et `calculer_<cle>()`, un
  parseur strict `lire_nombre()` (signe facultatif, un seul point décimal,
  au moins un chiffre ; pas de virgule ni de notation scientifique) et,
  dans `traiter_commande()`, une branche `commande.startsWith("<code>:")`
  testée avant les commandes simples. La branche applique les bornes,
  affecte la variable, appelle `acquerir_mesures()` seulement si aucune
  acquisition périodique n'est active (`!periodique_active`), répond
  `parametre recu`, puis appelle `action_<code>()` (zone utilisateur) avant
  de rendre la main ; elle n'émet jamais `end`, `publier_mesures()` ni
  d'arrêt périodique. Une valeur illisible ou hors bornes répond
  `parametre invalide`, sans appeler l'action. Aucune branche simple
  `<code>` n'est générée pour cette commande. Les commandes simples
  conservent leur branche ; s'il n'y en a aucune, le `else` final est omis
  tout en gardant `commande non reconnue`.
- En modes point et temporel, les séries avec broche sont lues par
  `lire_serie_n()` et affectent `mesure_serie_n` ; les séries sans broche
  sont calculées par `calculer_serie_n()`. En mode point, l'abscisse Arduino
  est lue par `lire_abscisse()` ou calculée par `calculer_abscisse()`. Les
  fonctions d'envoi (`envoyer_mesure()` et `faire_acquisition()`) publient
  les variables `mesure_*`, ce qui permet à une série calculée de réutiliser
  les mesures du même cycle. Une valeur de série non finie est affichée
  comme absente par `source/interface_web`.
- L'option **Déclenchement par front** (mode temporel) ajoute une fonction
  `bool attendre_declenchement()` avec sa zone utilisateur et affiche les
  réglages **Broche de déclenchement** (par défaut `2`) et **Sens du front**
  (`montant` 0 → 1 ou `descendant` 1 → 0). Le code généré configure l'entrée
  en `INPUT`, sans pull-up interne : le niveau au repos est fixé par le
  montage extérieur. Il mémorise l'état précédent et attend le front choisi
  avant de lancer l'acquisition. La page affiche automatiquement un bouton
  **Stop**, et un clic sur ce bouton met la variable `ok` à `false` pour
  interrompre l'attente et terminer proprement la mesure.
- En **acquisition rapide**, l'horodatage utilise `micros()` plutôt que
  `millis()` : les mesures sont stockées en RAM sans écriture série, donc
  les temps restent précis même avec des intervalles courts (par exemple
  100 points sur 120 ms). L'intervalle est calculé en microsecondes
  (`INTERVALLE_US = DUREE_MS * 1000 / N_POINTS`) pour ne pas tronquer les
  durées inférieures à la milliseconde. En acquisition classique, chaque
  point est envoyé immédiatement sur le port série, dont la durée domine le
  rythme : le mode reste en `millis()`, mais l'échéance est convertie depuis
  l'intervalle en µs après multiplication par l'indice, sans cumuler
  l'arrondi.

## Transition vers la nouvelle interface

La sortie HTML reste disponible le temps de la transition, sous
l'appellation « ancienne page ». La cible est l'export de la configuration
JSON, seule ou via l'esquisse `.ino` qui l'embarque, puis son chargement
dans `source/interface_web`. Cette interface propose déjà la copie des
mesures aux formats Python et tableur (Regressi), sans dépendre du champ
`tableur` de la configuration.

L'onglet d'aperçu du code `my_init` a été retiré : la génération de
l'ancienne page reste accessible par la barre de statut.

Une fois la parité de fonctions assurée, le modèle
`source/web_sciences_complet.html`, `js/modele-page.js`,
`outils/encoder_modele.js` et la génération de `my_init` seront retirés,
dans cette version web comme dans `source/cree_interface_mesure.py`. Les
pages HTML déjà générées restent autonomes.

## Interactions

- Navigation entre les onglets au clic et au clavier (flèches, début, fin).
- Champs Arduino toujours actifs selon le mode ; masquage contextuel des
  blocs Arduino (abscisse, acquisition temporelle).
- Ajout/suppression de commandes, de tuiles et de séries, mise à jour des
  broches ; champs min/max affichés seulement pour une jauge et case
  périodique activant ou désactivant l'intervalle.
- Réinitialisation de la configuration via le menu Fichier.
- Aperçu de la configuration JSON et aperçu Arduino générés en direct,
  avec la coloration syntaxique de la version Tkinter.
- Notifications discrètes et boîte de dialogue pour les erreurs.

## Limites connues

- Le sélecteur « Parcourir… » choisit un **dossier**, pas un fichier : les
  navigateurs ne permettent pas d'écrire un chemin arbitraire.
- Sans l'API File System Access, les fichiers (esquisse, JSON et ancienne
  page HTML) sont téléchargés séparément ; le dossier de l'esquisse doit
  être recréé à la main.
