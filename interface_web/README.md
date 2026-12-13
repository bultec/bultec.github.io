# Interface web d'affichage des mesures

Cette interface regroupe les étapes 1 à 3 du nouveau mode d'affichage des
pages générées par `cree_interface_mesure` : rendu autonome, chargement
d'une configuration et liaison série réelle avec Web Serial.

## Étape 1 : affichage de démonstration

L'interface affiche :

- à gauche, les informations d'expérience : mode, séries, axes, réglages
  Arduino et commandes ;
- à droite, trois vues commutables :
  - **Graphique** avec Chart.js ;
  - **Tableau** des mesures ;
  - **Données** avec la configuration JSON et un aperçu des mesures ;
- en haut, une zone d'actions avec l'état de la liaison, le bouton
  `Connecter` et les boutons de commande issus de la configuration.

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
  bloc `// CONFIG_JSON_BEGIN` / `// CONFIG_JSON_END`, retire le préfixe
  `//` de chaque ligne et interprète le JSON embarqué.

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
série. En mode `commande`, les onglets Graphique et Tableau sont masqués
et l'onglet Données est sélectionné.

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
- en mode commande, chaque commande renvoie une ligne de réponse.

Après envoi, l'interface attend la réponse correspondante. En mode point,
le bouton de mesure est désactivé jusqu'à la réponse (abandon après 5 s
sans réponse). En mode temporel, les autres commandes sont désactivées
pendant l'acquisition ; le bouton **Arrêter** reste disponible. Si la
configuration active `stop_possible` sans fournir de commande `stop`, un
bouton **Arrêter** est ajouté automatiquement.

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

## Graphique

Le rendu reprend celui de `cree_interface_mesure` :

- graphique en nuage de points (`scatter`), sans ligne ;
- couleurs par défaut de Chart.js, identiques à celles des pages
  générées : bleu `rgb(54, 162, 235)`, puis rose `rgb(255, 99, 132)`,
  orange, jaune, turquoise, violet et gris ;
- points de rayon 3, remplissage à 50 % d'opacité ;
- légende à droite, déplacée en bas sur les petits écrans ;
- titres et graduations des axes en bleu.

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

## Ouvrir l'interface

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
    affichage.js         rendu, chargement des configurations, Web Serial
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

L'interface devient le mode d'affichage de référence des configurations
produites par `cree_interface_mesure`. Le générateur exporte la
configuration (`.json` ou bloc `CONFIG_JSON` de l'esquisse `.ino`) ;
l'utilisateur ouvre ensuite l'interface et charge ce fichier. La
génération de l'ancienne page HTML reste visible pendant la transition,
sous l'étiquette « ancienne page ».

1. **Mise en ligne.** Déployer l'interface dans un sous-dossier stable du
   site, par exemple `https://web-sciences.fr/interface-mesures/`, avec
   des chemins relatifs et sans appel réseau. Le même dossier reste
   utilisable en local. La configuration au démarrage
   (`window.INTERFACE_CONFIG`) est déjà en place pour les contextes qui
   ne peuvent pas ouvrir de fichier, en particulier le notebook
   `source/web_sciences.py` sur Binder. Capytale n'est pas visé : Web
   Serial y est bloqué.
2. **Retrait de l'ancienne page.** Lorsque la parité sera assurée et la
   transition terminée, supprimer `source/web_sciences_complet.html`,
   `js/modele-page.js`, `outils/encoder_modele.js` et la génération de
   `my_init`, dans la version web comme dans la version Python du
   générateur. Les pages HTML déjà générées restent autonomes.
3. **Options complémentaires** à reprendre de l'ancienne page avant son
   retrait, selon les besoins : copie presse-papier, suppression du
   dernier point, export au format tableur.
