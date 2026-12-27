# Interface web d'affichage des mesures

Cette interface regroupe les étapes 1 à 4 du nouveau mode d'affichage des
pages générées par `cree_interface_mesure` : rendu autonome, chargement
d'une configuration, liaison série réelle avec Web Serial et configuration
intégrée au démarrage. Elle ajoute la copie des données aux formats Python
et tableur, y compris pour les graphes du mode `commande`.

## Versions en ligne

L'interface est publiée avec le site Web-Sciences à l'adresse
[https://www.web-sciences.fr/interface_web/](https://www.web-sciences.fr/interface_web/).

Le générateur de configuration est publié à l'adresse
[https://www.web-sciences.fr/cree_interface_mesure/](https://www.web-sciences.fr/cree_interface_mesure/).

Les deux dossiers sont copiés côte à côte à la racine du dépôt du site.
Le lien **Créer une configuration…** du pied de page fonctionne donc aussi
en ligne. Les chemins internes restent relatifs et Chart.js reste embarqué
localement : l'interface ne dépend d'aucun appel réseau.

## Étape 1 : affichage de démonstration

L'interface affiche :

- à gauche, les informations d'expérience : mode, séries, axes, réglages
  Arduino et commandes ;
- à droite, des vues commutables :
  - **Graphique** avec Chart.js ;
  - **Tableau** des mesures ;
  - **Tuiles**, propre au mode `commande` ;
  - **Données** avec la configuration JSON et un aperçu des mesures ;
- en haut, une zone d'actions avec l'état de la liaison, le bouton
  `Connecter`, les boutons de commande issus de la configuration et les
  boutons de copie des données.

Au démarrage, les données sont fictives : charge puis décharge d'un
condensateur à travers une résistance, sur 10 secondes, avec deux séries :

- `Uc` : tension aux bornes du condensateur ;
- `Ur` : tension aux bornes de la résistance.

Tant qu'aucune configuration n'est chargée, cette démonstration reste
affichée. La connexion Web Serial de l'étape 3 remplace ensuite ces
mesures dès qu'une acquisition réelle est lancée.

## Étape 2 : charger une configuration

Le bouton **Charger un fichier…**, placé dans l'en-tête du volet
Informations, ouvre un sélecteur de fichiers. Deux formats sont acceptés :

- **`.json`** : la configuration exportée par `cree_interface_mesure`
  (menu Fichier → Enregistrer la configuration) ;
- **`.ino`** : une esquisse générée par le même outil. L'interface lit le
  bloc `CONFIG_JSON_BEGIN` / `CONFIG_JSON_END`, placé dans un commentaire
  de bloc `/* ... */`, et interprète directement le JSON embarqué.

Après le chargement, sont mis à jour :

- le titre, le sous-titre et les badges (mode, origine `JSON` ou `INO`) ;
- le volet gauche : expérience, séries, axes, réglages Arduino et
  commandes ;
- les boutons de commande de l'en-tête ;
- les axes, la légende et les couleurs des séries du graphique ;
- les onglets Tableau et Données (la configuration JSON d'origine y est
  affichée telle quelle).

Ces fichiers ne contiennent **pas de mesures** : le graphique reste vide
et affiche le message « Aucune mesure chargée » jusqu'à l'acquisition
série. En mode `commande`, les onglets Graphique et Tableau sont masqués,
l'onglet Tuiles devient disponible et l'onglet Données reste accessible.

En cas de fichier invalide (extension inconnue, JSON illisible, bloc
`CONFIG_JSON` absent ou incomplet), un message d'erreur reste affiché en
haut du volet Informations et le statut du pied de page est mis à jour.
Le fichier de démonstration peut être retrouvé en rechargeant la page.

## Étape 3 : liaison Web Serial

Le bouton **Connecter** ouvre le sélecteur de port du navigateur, puis
ouvre la liaison à **9600 bauds**. Une fois connecté, le bouton devient
**Déconnecter** et la pastille indique l'état réel de la liaison.

Le protocole reprend exactement celui des pages générées par
`cree_interface_mesure` :

- les commandes sont envoyées **sans fin de ligne** ; l'esquisse attend
  un court silence (100 ms) après le dernier caractère ;
- une mesure est une ligne `abscisse,valeur1,valeur2…` terminée par
  `\r\n` ;
- en mode temporel, l'acquisition se termine par une ligne `end` ;
- en mode point, chaque commande renvoie une ligne de mesure ;
- en mode commande, la carte répond par une ou plusieurs lignes
  `CLE=valeur` (par exemple `T1=21.5`). Une commande `unique` et un arrêt
  `stop` se terminent par une ligne `end` ; une commande périodique répète
  ses lignes à intervalle régulier, sans `end` intermédiaire.
  Le séparateur décimal peut être `.` ou `,` ; les clés sont sensibles à
  la casse et limitées à 1–8 lettres, chiffres ou soulignés. Une ligne
  sans `=` ou portant une clé inconnue reste affichée dans la zone
  « Réponse Arduino » sans interrompre le flux.
- une commande paramétrée (`parametre` dans la configuration) envoie
  `code:valeur` (par exemple `cal:1.25`). La carte répond
  `parametre recu`, ou `parametre invalide` pour une valeur illisible ou
  hors bornes. Ces lignes discrètes ne comportent ni `end` ni mesure et
  s'affichent dans la zone « Réponse Arduino » (`parametre invalide` en
  style d'erreur). Pendant une acquisition périodique active, la valeur
  est prise en compte au cycle suivant, sans arrêt ni relance.

Après envoi, l'interface attend la réponse correspondante. En mode point,
le bouton de mesure est désactivé jusqu'à la réponse (abandon après 5 s
sans réponse). En mode temporel, les autres commandes sont désactivées
pendant l'acquisition ; le bouton **Arrêter** reste disponible. Si la
configuration active `stop_possible` sans fournir de commande `stop`, un
bouton **Arrêter** est ajouté automatiquement.

En mode commande, chaque commande déclarée dans la configuration est soit
`unique` (un clic envoie son code et la réponse met à jour les tuiles),
soit `periodique` : le clic envoie le code, le bouton devient **Arrêter**
avec `aria-pressed="true"` et la carte répète ses réponses `CLE=valeur`
toutes les `intervalle_ms` millisecondes. Un nouveau clic envoie `stop`.
Une seule commande périodique peut être active : en lancer une autre
envoie d'abord `stop` à la précédente. La ligne `end`, une erreur
d'envoi, une déconnexion ou un changement de configuration remettent
l'état des boutons à zéro. L'intervalle est une consigne pour l'Arduino :
l'interface ne cadence pas les envois. Une commande portant un
`parametre` n'est jamais un bouton de la barre supérieure ni un élément
de la liste **Commandes** : elle est présentée comme une carte dans
l'onglet Tuiles (voir ci-dessous).

En mode point avec `abscisse_is_saisie: true`, un champ d'abscisse
apparaît dans la barre supérieure ; sa valeur est associée à la mesure
envoyée. Sinon, l'abscisse est lue dans la première colonne envoyée par
l'Arduino. Les décimales à virgule sont acceptées dans le champ.

Les états affichés sont : déconnecté, connexion en cours, connecté,
connecté pendant une acquisition, erreur (port perdu, ouverture refusée)
et Web Serial indisponible. En cas de port perdu, l'interface revient à
l'état déconnecté avec le motif de l'erreur et les commandes sont
désactivées. La connexion reste ouverte lorsqu'une autre configuration
est chargée ; les mesures en cours sont alors réinitialisées.

Web Serial est disponible dans Chrome et Edge récents. L'interface
fonctionne toujours en `file://` ; si `navigator.serial` est absent, le
bouton est désactivé, un message l'indique et le reste de l'interface
(démonstration, chargement de fichiers, thèmes) reste utilisable. Aucun
matériel n'est nécessaire pour consulter la démonstration.

Pour les tests sans Arduino, `js/affichage.js` accepte un objet
`window.INTERFACE_SERIAL` qui remplace `navigator.serial` (méthode
`requestPort`, ports avec `readable` / `writable`). Une valeur `null`
simule l'absence de Web Serial. Ce point d'entrée sert uniquement aux
tests automatisés.

## Copie des données

En modes `point` et `temporel`, deux boutons apparaissent à droite des
boutons de commande :

- **Copier Python** : listes Python, une par grandeur, avec des passages
  à la ligne réglés par `car_par_ligne` ;
- **Copier tableur** : texte tabulé compatible avec Regressi, avec une
  ligne de titres et une ligne d'unités.

En mode `commande`, les deux mêmes boutons copient les données des tuiles
graphiques. Ils apparaissent dès qu'il reste au moins un graphe et restent
désactivés tant qu'aucun graphe ne contient de point. Ils sont masqués
lorsqu'il n'y a aucun graphe. La copie utilise `navigator.clipboard` ; si
l'API est indisponible ou refusée, l'interface se replie sur
`document.execCommand("copy")`, puis signale l'échec dans le pied de page.

Le format Python reprend les noms de l'ancienne page : `t` en mode
temporel, grandeur de l'axe X en mode point, puis les grandeurs des
séries. `tableau_masjuscule` met ces noms en majuscules. Les valeurs sont
copiées telles qu'elles ont été mesurées, sans appliquer l'arrondi
d'affichage, avec `None` pour une mesure absente ; les unités ne figurent
pas dans ce format. Les noms sont repris littéralement : une grandeur
comme `Δt` ne forme pas un identifiant Python valide, il faut alors
préférer le format tableur ou renommer la série.

Une valeur non finie, par exemple `NAN` renvoyé par une série calculée
dont le corps n'a pas encore été écrit, est traitée comme une mesure
absente : `None` dans le format Python, cellule vide dans le format
tableur et `—` dans le tableau.

Le format tableur commence par `Mesures Arduino`, puis une ligne
d'en-têtes, une ligne d'unités et une ligne par mesure. La première
colonne est `t` en mode temporel, ou la grandeur de l'axe X en mode point.
Les valeurs sont séparées par des tabulations, sans tabulation finale.
Le champ `tableur` de la configuration n'est plus nécessaire pour choisir
le format : les deux boutons restent disponibles.

### Graphes du mode commande

Les données copiées sont celles des tuiles `graphe` encore présentes :
une tuile supprimée localement n'est pas exportée. Les valeurs sont les
valeurs brutes de l'historique, sans arrondi d'affichage, et l'abscisse
est le temps écoulé en secondes.

Plusieurs tuiles graphiques partageant la même clé ne produisent qu'une
seule série. La fenêtre exportée est alors la plus large autorisée par
les `points_max` des graphes encore présents pour cette clé. La première
tuile de la clé fournit la grandeur et l'unité.

En Python, chaque graphe produit une liste de temps et une liste de
valeurs. Avec un seul graphe, les noms sont `t` et la grandeur, comme en
mode temporel. Avec plusieurs graphes, les temps sont numérotés `t1`,
`t2`, etc. ; les grandeurs sont rendues uniques par un suffixe
automatique en cas de doublon. Les identifiants Python sont normalisés
(accents et caractères non valides remplacés), et `tableau_masjuscule`
reste appliqué.

Pour le tableur, chaque graphe occupe une paire de colonnes temps/valeur
dans un tableau unique. Les temps sont nommés `t1`, `t2`, etc. et les
grandeurs sont rendues uniques (`T1`, `T2` en cas de doublon). Les lignes
sont complétées par des cellules vides lorsque les séries n'ont pas la
même longueur. Exemple avec deux graphes :

```text
Mesures Arduino
t1	T	t2	P
s	°C	s	W
0	21.5	0	10.2
0.5	21.6	0.5	10.1
1	21.7	1	10.0
```

## Suppression du dernier point

En mode `point` uniquement, un bouton **Suppr. dernier point** apparaît
dans la barre supérieure, avant les boutons de copie. Il retire le dernier
point de la série affichée (abscisse et valeurs de toutes les séries),
puis met à jour le tableau, le graphique, l'état et les boutons de copie.
Comme dans l'ancienne page, il est sans effet lorsqu'aucun point n'est
présent ; il est alors désactivé. Il est masqué dans les autres modes.

## Graphique

Le rendu reprend celui de `cree_interface_mesure` :

- graphique en nuage de points (`scatter`), sans ligne ;
- couleurs par défaut de Chart.js, identiques à celles des pages
  générées : bleu `rgb(54, 162, 235)`, puis rose `rgb(255, 99, 132)`,
  orange, jaune, turquoise, violet et gris ;
- points de rayon 3, remplissage à 50 % d'opacité ;
- légende à droite, déplacée en bas sur les petits écrans ;
- titres et graduations des axes en bleu.

## Onglet Tuiles (mode commande)

L'onglet **Tuiles** n'apparaît qu'en mode `commande`, et il est alors
sélectionné par défaut. Il présente les données envoyées par la carte sous
forme de cartes indépendantes, empilées en grille adaptative. Chaque
réponse `CLE=valeur` met à jour toutes les tuiles qui partagent cette clé,
sans reconstruire la grille.

Chaque tuile possède un `id` stable, une `cle`, un `type`, un `titre`, une
`grandeur`, une `unite`, une voie `arduino_pin` documentaire, un
`type_mesure` facultatif et une `valeur` initiale facultative. Cinq types
sont disponibles :

- `valeur` : nombre mis en forme, avec unité facultative ;
- `jauge` : nombre positionné entre `min` et `max`, avec une barre de
  progression ;
- `voyant` : état coloré (`marche`, `arret`, `alerte`) et son libellé ;
  la carte accepte les codes d'état `0` = arrêt, `1` = marche et
  `2` = alerte, ainsi que les valeurs textuelles et numériques formatées
  déjà publiées : `ETAT=marche`, `ETAT=arret`, `ETAT=alerte`,
  `ETAT=0.000`, `ETAT=1.000` et `ETAT=2.000` ;
- `texte` : chaîne libre, par exemple une couleur ou un message ;
- `graphe` : nuage de points temporel, avec un point par valeur numérique
  reçue pour la clé.

Une clé désigne une seule nature de données : numérique (`valeur`, `jauge`
et `graphe`), `voyant` ou `texte`. Les tuiles numériques peuvent partager
une clé entre elles, plusieurs voyants peuvent partager une clé d'état et
plusieurs textes peuvent partager une clé texte ; mélanger les natures sur
une même clé est refusé par les générateurs. Une tuile `texte` n'a ni voie
physique `arduino_pin` ni `type_mesure`.

Les tuiles et les commandes sont décrites par la configuration :

```json
{
  "mode": "commande",
  "commandes": [
    {"texte_bouton": "Mesurer", "arduino": "mesure", "mode": "unique"},
    {"texte_bouton": "Suivre T", "arduino": "suivre",
     "mode": "periodique", "intervalle_ms": 500},
    {"texte_bouton": "Étalonner", "arduino": "cal", "mode": "unique",
     "parametre": {
       "libelle": "Référence", "variable": "calibration",
       "type": "nombre", "unite": "V", "defaut": "5.0",
       "min": "0", "max": "5", "pas": "0.01"
     }}
  ],
  "series": [],
  "tuiles": [
    {"id": "tuile-1", "cle": "T1", "type": "valeur",
     "titre": "Température", "grandeur": "T", "unite": "°C",
     "arduino_pin": "A0", "type_mesure": "tension", "precision": 1},
    {"id": "tuile-2", "cle": "T1", "type": "graphe",
     "titre": "Évolution de T", "grandeur": "T", "unite": "°C",
     "arduino_pin": "A0", "points_max": 300},
    {"id": "tuile-3", "cle": "P1", "type": "jauge",
     "titre": "Puissance", "unite": "W", "arduino_pin": "A1",
     "min": 0, "max": 50}
  ]
}
```

- `cle` est requise et suit `[A-Za-z0-9_]{1,8}` ; plusieurs tuiles
  peuvent partager la même clé (par exemple une valeur et un graphe).
- `type_mesure` est facultatif (`tension`, `brut`, `numerique` ou
  `duree`) : il décrit la lecture de la voie pour l'esquisse Arduino
  générée. L'interface d'affichage le conserve tel quel mais ne l'utilise
  pas ; sans ce champ, la carte choisit `tension` pour une voie vide ou
  commençant par `A`, et `numerique` sinon, sauf pour un `voyant` avec voie
  qui privilégie `numerique`. Un `texte` n'accepte ni voie ni type de
  mesure.
- `valeur` est la valeur initiale affichée avant toute réception : les
  valeurs reçues sont conservées séparément et ne réécrivent jamais la
  configuration d'origine. Dans les générateurs, elle est saisissable pour
  `valeur`, `jauge`, `voyant` et `texte` ; pour `graphe`, le champ est masqué
  mais une éventuelle valeur importée est conservée.
- `min` et `max` ne concernent que `jauge` (défaut `0` et `100`) ;
  `points_max` ne concerne que `graphe` (10 à 5000, défaut `300`) ;
  `precision` est facultative (0 à 10, sinon celle de la configuration).

La clé `tuiles` est facultative : une configuration sans tuiles reste
valide, et le mode commande sans tuile est accepté. Les `id` sont rendus
uniques à la lecture, et un type inconnu retombe sur `valeur`.

Une commande portant un `parametre` (toujours de mode `unique`, même si
la configuration indique `periodique`) apparaît comme une carte
`.tuile.tuile-commande-parametree` dans la grille `#tuiles-grille`, en
tête avant les tuiles de mesure, et non dans la barre supérieure ni dans
la liste **Commandes**. La carte affiche son titre (`texte_bouton`), le code
Arduino, le libellé du paramètre, l'unité et un champ texte
`inputmode="decimal"` prérempli avec `defaut` ; le bouton **Envoyer**
(ou la touche Entrée) transmet `code:valeur` normalisé, par exemple
`cal:1.25` avec une virgule convertie en point. La saisie est validée
avant envoi (champ vide, valeur non numérique, bornes `min`/`max`) : un
refus affiche un message dans la carte sans rien envoyer. L'envoi exige
un port série connecté et ne modifie ni n'arrête la commande périodique
en cours. La configuration conserve `parametre` (libellé, variable,
`type` forcé à `nombre`, unité, `defaut`, `min`/`max`/`pas` non vides)
et force `mode: "unique"`. Le message `#tuiles-vide` ne s'affiche que
s'il n'y a ni carte de commande paramétrée ni tuile de mesure.

Pour un graphe, l'abscisse est le temps écoulé en secondes depuis le
premier point reçu dans la session ; le graphique conserve au plus
`points_max` points (anneau glissant). Le bouton **Effacer** vide
l'historique de la clé, partagé par toutes les tuiles de cette clé.

Le bouton **Effacer les graphes**, placé au-dessus de la grille des
tuiles, vide en une fois les historiques de tous les graphes. Il est
visible dès qu'il existe au moins un graphe et désactivé quand aucun
graphe ne contient de points. Il conserve les cartes, contrairement au
bouton `×` qui supprime une tuile localement. Les tuiles de valeur, jauge,
voyant et texte ne sont pas modifiées. Les instances Chart.js sont
détruites à chaque re-rendu, suppression ou changement de configuration,
et recolorées lors d'un changement de thème.

Les tuiles ne sont pas ajoutées depuis l'interface d'affichage : elles
sont définies dans la configuration, avec leur clé, par le générateur. Le
bouton `×` de chaque carte la **supprime** localement pour la session ; la
suppression met à jour l'aperçu JSON de l'onglet Données, mais n'est pas
enregistrée dans le fichier d'origine. Sans tuile ni carte de commande
paramétrée, un message rappelle que les tuiles se créent dans le
générateur.

## Thèmes

Trois thèmes sont disponibles via les boutons du pied de page :

- **Clair** : rendu sobre de référence ;
- **Vif** : en-tête bleu profond et contrastes plus marqués ;
- **Nuit** : fonds anthracite et texte clair.

Le choix est mémorisé dans `localStorage` lorsque le navigateur
l'autorise ; sinon il reste actif pour la session. Les couleurs des
séries sont volontairement identiques dans les trois thèmes. Seule la
teinte des axes du graphique s'éclaircit en thème Nuit pour rester
lisible.

Le pied de page contient aussi un lien **Créer une configuration…** vers
`../cree_interface_mesure/index.html`. Le chemin est relatif au dossier de
l'interface : il fonctionne lorsque les deux dossiers sont côte à côte,
en local comme sur un hébergement. Le lien est masqué lorsque la page est
intégrée (notebook, configuration injectée) ou affichée dans une iframe.

## Ouvrir l'interface en local

Ouvrir directement `index.html` dans un navigateur récent :

```
source/interface_web/index.html
```

Aucun serveur local n'est nécessaire. L'interface ne fait aucun appel
réseau : Chart.js est fourni dans `vendor/`. Le chargement des fichiers
passe par l'API `FileReader`, qui fonctionne aussi depuis `file://`.
La liaison Web Serial demande un geste de l'utilisateur (clic sur
**Connecter**) et un navigateur qui expose `navigator.serial` ; Chrome et
Edge récents le font depuis `file://`. Si le navigateur ne l'expose pas,
l'interface reste utilisable sans liaison série.

## Structure

```
interface_web/
  index.html
  css/
    style.css            mise en page et thème clair
    themes.css           thèmes « vif » et « nuit »
  js/
    donnees-exemple.js   jeu de données de démonstration
    donnees-demos.js     configurations des démonstrations ?demo=
    affichage.js         rendu, chargement, tuiles, Web Serial
  vendor/
    chart.umd.min.js     Chart.js 4.4.7 (build UMD)
    LICENCE-chartjs.txt  licence MIT de Chart.js
  README.md
```

## Configuration au démarrage

Pour les contextes qui ne peuvent pas ouvrir de fichier (notebook sur
Binder, page de partage), l'interface lit une configuration intégrée dans
la variable globale `window.INTERFACE_CONFIG`. Elle doit être définie
avant `js/affichage.js` :

```html
<script>
  window.INTERFACE_CONFIG = {
    version: 2,
    mode: "temporel",
    titre: "Charge et décharge d'un condensateur",
    // … reste de la configuration exportée par cree_interface_mesure
  };
</script>
<script src="js/affichage.js" defer></script>
```

La valeur peut être un objet ou une chaîne JSON. Lorsqu'elle est présente
et valide, elle remplace les données de démonstration ; le badge indique
« Intégrée ». Si elle est absente, invalide ou illisible, l'interface
revient à la démonstration et affiche l'erreur dans le panneau
d'informations. Le chargement manuel d'un `.json` ou d'une esquisse
`.ino` reste disponible et remplace la configuration au démarrage.

Une configuration intégrée valide ne dépend pas de
`js/donnees-exemple.js` ; ce fichier reste nécessaire au repli de
démonstration.

## Démonstrations prédéfinies (`?demo=`)

Les pages de démonstration et d'exemples du site intégrent l'interface
dans une iframe en lui passant un nom de configuration dans l'URL, par
exemple :

```
interface_web/index.html?demo=temporel
```

Les configurations sont définies dans `js/donnees-demos.js`, qui expose
l'objet global `window.INTERFACE_DEMOS`. Chaque entrée décrit une
expérience prête pour l'acquisition (mode, titre, axes, séries,
commandes, réglages Arduino et tuiles éventuelles), sans mesures
fictives : le graphique reste vide jusqu'à la connexion de la carte. Le
badge indique « Démo » et le sous-titre « Configuration de démonstration ».

| Valeur de `demo` | Page du site | Contenu |
| --- | --- | --- |
| `temporel` | `demo_temporel.html` | Potentiomètre sur A0, tension `U = f(t)`, commande `Mesure`, arrêt possible |
| `point` | `demo_point.html` | Potentiomètre sur A0, tension `U = f(X)`, abscisse saisie |
| `commande` | `demo_commande.html` | Deux leds sur les pins 4 et 5, tuiles `ROUGE`, `VERT` et `ETAT` |
| `circuit_rc` | `circuit_rc.html` | Circuit RC, commandes `Charge` et `Décharge`, séries `Uc` et `E` |
| `celerite_us_1` | `celerite_us_1.html` | Capteur à ultrasons, mesure point par point `Δt = f(d)` |
| `celerite_us_2` | `celerite_us_2.html` | Capteur à ultrasons, mesure temporelle rapide `E = f(t)` |
| `mariotte` | `mariotte.html` | Capteur de pression sur A0, `P = f(V)` |
| `newton` | `newton.html` | Capteur de température sur A0, `T = f(t)` en mode temporel |

Le nom est insensible à la casse. Un nom inconnu affiche un message
d'erreur dans le panneau Informations et retombe sur la démonstration
RC par défaut.

Ordre de priorité au démarrage :

1. `window.INTERFACE_CONFIG` lorsqu'elle est présente et valide (badge
   « Intégrée ») ;
2. paramètre d'URL `?demo=nom` lorsqu'il correspond à une entrée de
   `window.INTERFACE_DEMOS` (badge « Démo ») ;
3. démonstration RC de `js/donnees-exemple.js` (badge
   « Démonstration ») ;
4. chargement manuel d'un fichier `.json` ou `.ino`, qui remplace la
   configuration affichée.

Une configuration intégrée invalide laisse donc la place à la
démonstration demandée par `?demo=`, puis à la démonstration par défaut,
et son erreur reste signalée. Le lien **Créer une configuration…** est
masqué dans l'iframe comme dans tout contexte intégré.

## Notebook

`source/web_sciences.py` expose `get_interface(configuration)` et la
classe `WebSciences`. La configuration est le même objet JSON que
ci-dessus, fourni sous forme de dictionnaire, de chaîne JSON ou de chemin
de fichier :

```python
from IPython.display import HTML, display
from web_sciences import get_interface

config = {
    "version": 2,
    "mode": "point",
    "titre": "Célérité des ultrasons dans l'air",
    "axes": {"x_grandeur": "d", "x_unite": "cm",
             "y_grandeur": "Δt", "y_unite": "µs"},
    "commandes": [{"texte_bouton": "Mesure", "arduino": "mesure"}],
    "series": [{"grandeur": "Δt", "unite": "µs"}],
}

display(HTML(get_interface(config)))
```

La fonction lit les assets locaux de `interface_web` et les inline dans
une page complète, placée dans un iframe isolé. Aucune requête réseau
n'est faite. Web Serial reste disponible lorsque le notebook est servi en
HTTPS (Binder, par exemple) et que le navigateur l'autorise.

`get_page(configuration)` renvoie la page complète sans iframe, pour
l'enregistrer dans un fichier autonome. L'ancienne API fondée sur le code
JavaScript `my_init` n'est plus acceptée : `tests/demo.ipynb` montre les
configurations équivalentes.

## Données de démonstration

Le fichier `js/donnees-exemple.js` expose un objet global
`window.INTERFACE_DEMO` :

```js
window.INTERFACE_DEMO = {
  config: { /* structure du JSON exporté par cree_interface_mesure */ },
  mesures: {
    abscisse: [0, 0.101, 0.202, ...],
    valeurs: [
      [0, 0.41, 0.78, ...],  // première série
      [5, 4.59, 4.22, ...]   // deuxième série
    ]
  }
};
```

Les libellés et les unités sont lus dans `config.series` et `config.axes`.
Les couleurs suivent l'ordre de la palette définie dans
`js/affichage.js` (palette par défaut de Chart.js).

## Dépendance

Chart.js 4.4.7 est distribué sous licence MIT. Le fichier
`vendor/chart.umd.min.js` provient du paquet npm `chart.js@4.4.7`
(`dist/chart.umd.min.js`).

## Suite prévue

L'interface est désormais le mode d'affichage de référence des
configurations produites par `cree_interface_mesure`. Le générateur
exporte la configuration (`.json` ou bloc `CONFIG_JSON` de l'esquisse
`.ino`) ; l'utilisateur ouvre ensuite l'interface et charge ce fichier. La
génération de l'ancienne page HTML reste visible pendant la transition,
sous l'étiquette « ancienne page ».

La configuration au démarrage (`window.INTERFACE_CONFIG`) et le notebook
`source/web_sciences.py` utilisent la même interface avec une configuration
JSON. Capytale n'est pas visé : Web Serial y est bloqué.

1. **Retrait de l'ancienne page.** Lorsque la parité sera assurée et la
   transition terminée, supprimer `source/web_sciences_complet.html`,
   `js/modele-page.js`, `outils/encoder_modele.js` et la génération de
   `my_init`, dans la version web comme dans la version Python du
   générateur. Les pages HTML déjà générées restent autonomes.
2. **Options complémentaires** à reprendre de l'ancienne page avant son
   retrait, selon les besoins. La copie presse-papier, l'export tableur et
   la suppression du dernier point en mode `point` sont désormais
   disponibles dans l'interface.
