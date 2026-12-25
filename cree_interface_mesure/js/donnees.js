/* =====================================================================
   Données statiques reprises de cree_interface_mesure.py
   ===================================================================== */

window.WebSciences = window.WebSciences || {};

(function (WS) {
  "use strict";

  WS.NOM_SORTIE_DEFAUT = "interface_arduino";

  WS.MODES = ["point", "temporel", "commande"];

  WS.TYPES_MESURE = [
    { code: "tension", libelle: "Tension (V)" },
    { code: "brut", libelle: "Valeur brute" },
    { code: "numerique", libelle: "Numérique (0/1)" },
    { code: "duree", libelle: "Durée (µs)" }
  ];

  WS.TYPE_PAR_DEFAUT = "tension";

  WS.TYPES_TUILE = [
    { code: "valeur", libelle: "Valeur" },
    { code: "jauge", libelle: "Jauge" },
    { code: "voyant", libelle: "Voyant" },
    { code: "texte", libelle: "Texte" },
    { code: "graphe", libelle: "Graphe" }
  ];
  WS.TYPE_TUILE_DEFAUT = "valeur";
  WS.NATURES_TUILE = {
    valeur: "nombre",
    jauge: "nombre",
    graphe: "nombre",
    voyant: "voyant",
    texte: "texte"
  };
  WS.LIBELLES_NATURE_TUILE = {
    nombre: "numérique",
    voyant: "voyant",
    texte: "texte"
  };
  WS.natureTuile = function (type) {
    return WS.NATURES_TUILE[type] || "nombre";
  };
  WS.MOTIF_CLE = /^[A-Za-z0-9_]{1,8}$/;
  WS.INTERVALLE_MIN = 50;
  WS.INTERVALLE_MAX = 60000;
  WS.INTERVALLE_DEFAUT = 1000;

  WS.LIBELLES_TUILE = {};
  WS.TYPES_TUILE.forEach(function (type) {
    WS.LIBELLES_TUILE[type.code] = type.libelle;
  });

  WS.LIBELLES_TYPE = {};
  WS.CODE_PAR_LIBELLE = {};
  WS.TYPES_MESURE.forEach(function (type) {
    WS.LIBELLES_TYPE[type.code] = type.libelle;
    WS.CODE_PAR_LIBELLE[type.libelle] = type.code;
  });

  WS.typeMesureParDefaut = function (pin, typeTuile) {
    if (WS.natureTuile(typeTuile) === "voyant") {
      return "numerique";
    }
    const texte = String(pin === undefined || pin === null ? "" : pin)
      .trim();
    if (!texte || texte.charAt(0) === "A") {
      return WS.TYPE_PAR_DEFAUT;
    }
    return "numerique";
  };

  WS.normaliserTypeMesureTuile = function (tuile) {
    const source = tuile && typeof tuile === "object" ? tuile : {};
    const brut = source.type_mesure;
    if (typeof brut === "string"
        && Object.prototype.hasOwnProperty.call(WS.LIBELLES_TYPE, brut)) {
      return brut;
    }
    return WS.typeMesureParDefaut(source.arduino_pin, source.type);
  };

  WS.DESCRIPTIONS_MODE = {
    point: "Arduino renvoie une mesure à chaque clic sur un bouton.",
    temporel: "Arduino envoie un flux continu de mesures jusqu'au mot « end ».",
    commande: "Arduino exécute la commande du bouton cliqué. Aucun graphique."
  };

  WS.NOTES_COMMANDES = {
    point: "Ajoute au moins un bouton pour lancer une mesure.",
    temporel: "Ajoute au moins un bouton pour démarrer l'acquisition.",
    commande: "Chaque bouton envoie sa commande à Arduino. "
      + "Une liste vide affiche un champ de saisie libre."
  };

  WS.NOTES_SERIES = {
    point: "Les séries sont les grandeurs portées en ordonnée. "
      + "L'abscisse est définie dans l'onglet Axes.",
    temporel: "En mode temporel, la première valeur envoyée par Arduino "
      + "est le temps : ne l'ajoute pas dans les séries.",
    commande: "Les séries ne sont pas utilisées en mode commande."
  };

  WS.NOTES_AXES = {
    point: "L'abscisse correspond à la grandeur saisie par l'utilisateur.",
    temporel: "L'axe X est le temps : t (s), non modifiable.",
    commande: "Aucun graphique n'est généré en mode commande."
  };

  WS.NOTES_TUILES = {
    point: "Les tuiles sont utilisées en mode commande ; elles sont ignorées dans ce mode.",
    temporel: "Les tuiles sont utilisées en mode commande ; elles sont ignorées dans ce mode.",
    commande: "Les tuiles affichent les valeurs envoyées par la carte "
      + "sous forme de lignes CLÉ=valeur, terminées par « end ». "
      + "Plusieurs tuiles peuvent partager la même clé."
  };

  WS.VERSION_SAUVEGARDE = 2;
  WS.VERSION_ESQUISSE = 1;

  /* Bloc JSON embarqué sous forme de commentaire de bloc, copiable tel
     quel dans un fichier .ino. */
  WS.MARQUEUR_JSON_DEBUT = "CONFIG_JSON_BEGIN";
  WS.MARQUEUR_JSON_FIN = "CONFIG_JSON_END";
})(window.WebSciences);
