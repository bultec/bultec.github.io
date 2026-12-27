"use strict";

/*
 * Affichage des mesures.
 *
 * Étape 1 : rendu du volet d'informations, du graphique Chart.js en points,
 * du tableau et de l'onglet Données à partir du jeu de démonstration.
 *
 * Étape 2 : chargement d'une configuration .json ou d'une esquisse .ino via
 * un <input type="file">. Une esquisse est lue en extrayant le bloc
 * CONFIG_JSON_BEGIN / CONFIG_JSON_END qu'elle embarque dans un commentaire
 * de bloc.
 *
 * Étape 3 : connexion Web Serial à 9600 bauds. Les commandes sont envoyées
 * sans fin de ligne (comme dans les pages générées par cree_interface_mesure)
 * et les mesures sont lues ligne par ligne, jusqu'au marqueur « end ».
 * Les lignes ont la forme « x,valeur1,valeur2... ».
 *
 * Étape 4 : configuration intégrée via window.INTERFACE_CONFIG, pour les
 * contextes sans sélecteur de fichier (notebook, page de partage).
 *
 * Étape 5 : copie des mesures aux formats Python et tableur (Regressi).
 */
(function () {
  /* Palette par défaut de Chart.js, celle qu'utilise réellement
     cree_interface_mesure (le tableau de couleurs y est commenté). */
  const PALETTE = [
    "rgb(54, 162, 235)",
    "rgb(255, 99, 132)",
    "rgb(255, 159, 64)",
    "rgb(255, 205, 86)",
    "rgb(75, 192, 192)",
    "rgb(153, 102, 255)",
    "rgb(201, 203, 207)"
  ];
  const THEMES = ["clair", "vif", "nuit"];
  const LIBELLES_MODE = {
    temporel: "Temporel",
    point: "Par point",
    commande: "Commandes"
  };
  const LIBELLES_TYPE = {
    tension: "Tension",
    brut: "Brut",
    numerique: "Numérique",
    duree: "Durée"
  };
  /* Types de tuiles du mode commande et titre par défaut d'une carte sans
     titre. */
  const TYPES_TUILE = {
    valeur: { titreDefaut: "Valeur" },
    jauge: { titreDefaut: "Jauge" },
    voyant: { titreDefaut: "Voyant" },
    texte: { titreDefaut: "Texte" },
    graphe: { titreDefaut: "Graphe" }
  };
  const MOTIF_CLE = /^([A-Za-z0-9_]{1,8})\s*=(.*)$/;
  const MARQUEUR_DEBUT = /^\s*CONFIG_JSON_BEGIN\s*$/;
  const MARQUEUR_FIN = /^\s*CONFIG_JSON_END\s*$/;
  const BAUD_RATE = 9600;

  const vue = {
    graphique: null,
    config: null,
    configOrigine: null,
    mesures: null,
    precision: 3,
    tuiles: [],
    tuilesVersion: 0,
    tuilesVersionRendu: -1,
    valeurs: {},
    historiques: {},
    graphiquesTuiles: {},
    sousTitre: "Données de démonstration",
    etiquetteBarre: "Données de démonstration",
    badgeSource: "Démonstration",
    nomFichier: ""
  };
  let connecte = false;
  let connexionEnCours = false;
  let portSerie = null;
  let lecteurSerie = null;
  let boucleSerie = null;
  let arretLecture = false;
  let erreurSerie = "";
  let acquisition = null;
  let attentePoint = false;
  let minuteriePoint = null;
  let reponseSerie = "";
  let commandePeriodique = null;
  let abscisseEnCours = null;
  let envoiEnCours = Promise.resolve();
  let tamponSerie = "";
  let majPlanifiee = false;
  let minuterieComplete = null;
  let derniereMajComplete = 0;
  let minuterieStatut = null;

  function $(selecteur) {
    return document.querySelector(selecteur);
  }

  function creerElement(nom, classe, texte) {
    const element = document.createElement(nom);
    if (classe) {
      element.className = classe;
    }
    if (texte !== undefined) {
      element.textContent = texte;
    }
    return element;
  }

  function texte(valeur, defaut) {
    const resultat = valeur === undefined || valeur === null
      ? ""
      : String(valeur).trim();
    if (resultat) {
      return resultat;
    }
    return defaut === undefined ? "" : defaut;
  }

  function booleen(valeur, defaut) {
    if (valeur === undefined || valeur === null) {
      return Boolean(defaut);
    }
    if (typeof valeur === "string") {
      const normalisee = valeur.trim().toLowerCase();
      return ["", "0", "false", "non", "no", "off"].indexOf(normalisee)
        === -1;
    }
    return Boolean(valeur);
  }

  function objet(valeur) {
    return valeur && typeof valeur === "object" && !Array.isArray(valeur)
      ? valeur
      : {};
  }

  function couleurSerie(indice) {
    return PALETTE[indice % PALETTE.length];
  }

  function couleurFond(couleur) {
    return couleur.replace("rgb(", "rgba(").replace(")", ", 0.5)");
  }

  function jeton(nom) {
    return window.getComputedStyle(document.documentElement)
      .getPropertyValue(nom)
      .trim();
  }

  function libelleGrandeur(grandeur, unite) {
    const nom = String(grandeur || "").trim();
    const u = String(unite || "").trim();
    if (nom && u) {
      return nom + " (" + u + ")";
    }
    if (nom) {
      return nom;
    }
    return u ? "(" + u + ")" : "—";
  }

  function formatNombre(valeur, precision) {
    if (valeur === null || valeur === undefined || valeur === "") {
      return "—";
    }
    const nombre = Number(valeur);
    if (!isFinite(nombre)) {
      return "—";
    }
    return nombre.toFixed(precision);
  }

  function nombreSerie(valeur) {
    if (valeur === null || valeur === undefined) {
      return null;
    }
    const brut = String(valeur).trim();
    if (!brut) {
      return null;
    }
    const nombre = Number(brut.replace(",", "."));
    return isFinite(nombre) ? nombre : null;
  }

  function formatDuree(millisecondes) {
    const ms = Number(millisecondes);
    if (!isFinite(ms)) {
      return "—";
    }
    return (ms / 1000).toLocaleString("fr-FR", {
      maximumFractionDigits: 3
    }) + " s";
  }

  function annoncer(message) {
    const zone = $("#statut-action");
    if (!zone) {
      return;
    }
    zone.textContent = message;
    if (minuterieStatut) {
      window.clearTimeout(minuterieStatut);
    }
    minuterieStatut = window.setTimeout(function () {
      zone.textContent = "";
    }, 4000);
  }

  function ajouterLigneInfo(conteneur, libelle, valeur) {
    const ligne = creerElement("div", "ligne-info");
    ligne.appendChild(creerElement("dt", "", libelle));
    ligne.appendChild(creerElement("dd", "", valeur === "" ? "—" : valeur));
    conteneur.appendChild(ligne);
  }

  function ajouterVide(conteneur, texteVide) {
    conteneur.appendChild(creerElement("li", "vide", texteVide));
  }

  /* --- Tuiles : normalisation ------------------------------------------ */

  function identifiantTuile(valeur) {
    return String(valeur || "").trim()
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function idTuileUnique(base, ids, indice) {
    let id = identifiantTuile(base);
    if (!id) {
      id = "tuile-" + (indice + 1);
    }
    let candidat = id;
    let suffixe = 2;
    while (ids[candidat]) {
      candidat = id + "-" + suffixe;
      suffixe += 1;
    }
    ids[candidat] = true;
    return candidat;
  }

  function valeurTuile(brute) {
    if (brute === undefined || brute === null) {
      return "";
    }
    if (typeof brute === "boolean") {
      return brute ? "marche" : "arret";
    }
    return String(brute).trim();
  }

  function normaliserTuile(brute, indice, ids) {
    const source = objet(brute);
    const type = Object.prototype.hasOwnProperty.call(TYPES_TUILE, source.type)
      ? source.type
      : "valeur";
    const modele = TYPES_TUILE[type];

    let min = nombreSerie(source.min);
    let max = nombreSerie(source.max);
    if (min === null) {
      min = 0;
    }
    if (max === null || max <= min) {
      max = min + 100;
    }

    const precision = parseInt(source.precision, 10);
    let pointsMax = parseInt(source.points_max, 10);
    if (!isFinite(pointsMax)) {
      pointsMax = 300;
    }
    pointsMax = Math.min(5000, Math.max(10, pointsMax));

    const modeleTuile = {
      id: idTuileUnique(source.id, ids, indice),
      cle: texte(source.cle),
      type: type,
      titre: texte(source.titre, modele.titreDefaut),
      grandeur: texte(source.grandeur),
      unite: texte(source.unite),
      arduino_pin: texte(source.arduino_pin),
      valeur: valeurTuile(source.valeur),
      min: min,
      max: max,
      precision: isFinite(precision) && precision >= 0 && precision <= 10
        ? precision
        : null,
      points_max: pointsMax
    };
    const typeMesure = texte(source.type_mesure);
    if (typeMesure) {
      modeleTuile.type_mesure = typeMesure;
    }
    return modeleTuile;
  }

  /* --- Lecture et normalisation d'une configuration -------------------- */

  function normaliserConfig(brut) {
    if (!brut || typeof brut !== "object" || Array.isArray(brut)) {
      throw new Error(
        "Le fichier ne contient pas un objet de configuration JSON."
      );
    }

    const modeBrut = texte(brut.mode, "temporel");
    const mode = Object.prototype.hasOwnProperty.call(LIBELLES_MODE, modeBrut)
      ? modeBrut
      : "temporel";
    const axesBrut = objet(brut.axes);
    const axes = {
      x_grandeur: texte(
        axesBrut.x_grandeur,
        mode === "point" ? "" : "t"
      ),
      x_unite: texte(axesBrut.x_unite, mode === "point" ? "" : "s"),
      y_grandeur: texte(axesBrut.y_grandeur),
      y_unite: texte(axesBrut.y_unite)
    };

    const pointBrut = Array.isArray(brut.axe_x_point)
      ? brut.axe_x_point
      : [];
    const axeXPoint = [
      texte(pointBrut[0], axes.x_grandeur),
      texte(pointBrut[1], axes.x_unite)
    ];

    const series = (Array.isArray(brut.series) ? brut.series : [])
      .filter(function (serie) {
        return serie && typeof serie === "object" && !Array.isArray(serie);
      })
      .map(function (serie) {
        return {
          grandeur: texte(serie.grandeur),
          unite: texte(serie.unite),
          arduino_pin: texte(serie.arduino_pin),
          arduino_type: texte(serie.arduino_type)
        };
      })
      .filter(function (serie) {
        return serie.grandeur || serie.unite || serie.arduino_pin;
      });

    const commandes = (Array.isArray(brut.commandes) ? brut.commandes : [])
      .filter(function (commande) {
        return commande && typeof commande === "object"
          && !Array.isArray(commande);
      })
      .map(function (commande) {
        const parametreBrut = commande.parametre;
        const aParametre = parametreBrut && typeof parametreBrut === "object"
          && !Array.isArray(parametreBrut);
        const periodicite = (!aParametre
          && texte(commande.mode) === "periodique")
          ? "periodique"
          : "unique";
        let intervalle = parseInt(commande.intervalle_ms, 10);
        if (!isFinite(intervalle)) {
          intervalle = 1000;
        }
        const normalisee = {
          texte_bouton: texte(commande.texte_bouton),
          arduino: texte(commande.arduino),
          mode: periodicite,
          intervalle_ms: Math.min(60000, Math.max(50, intervalle))
        };
        if (aParametre) {
          const parametre = {
            libelle: texte(parametreBrut.libelle),
            variable: texte(parametreBrut.variable),
            type: "nombre",
            unite: texte(parametreBrut.unite),
            defaut: texte(parametreBrut.defaut)
          };
          ["min", "max", "pas"].forEach(function (cle) {
            const valeur = texte(parametreBrut[cle]);
            if (valeur !== "") {
              parametre[cle] = valeur;
            }
          });
          normalisee.parametre = parametre;
        }
        return normalisee;
      })
      .filter(function (commande) {
        return commande.texte_bouton || commande.arduino;
      });

    const idsTuiles = {};
    const tuiles = (Array.isArray(brut.tuiles) ? brut.tuiles : [])
      .filter(function (tuile) {
        return tuile && typeof tuile === "object" && !Array.isArray(tuile);
      })
      .map(function (tuile, indice) {
        return normaliserTuile(tuile, indice, idsTuiles);
      });

    const ardBrut = objet(brut.arduino);
    const arduino = {
      actif: booleen(ardBrut.actif),
      nom: texte(ardBrut.nom),
      vref: texte(ardBrut.vref, "5.0"),
      adc_max: texte(ardBrut.adc_max, "1023"),
      abscisse_pin: texte(ardBrut.abscisse_pin),
      abscisse_type: texte(ardBrut.abscisse_type, "tension"),
      duree: texte(ardBrut.duree, "10000"),
      points: texte(ardBrut.points, "100"),
      rapide: booleen(ardBrut.rapide),
      declenchement_front: booleen(ardBrut.declenchement_front)
    };

    const precision = Math.max(
      0,
      Math.min(10, parseInt(brut.precision, 10) || 3)
    );

    return {
      version: brut.version,
      mode: mode,
      nom_sortie: texte(brut.nom_sortie),
      ouvrir_apres: booleen(brut.ouvrir_apres),
      titre: texte(
        brut.titre,
        texte(brut.titre_graphe, "Affichage des mesures")
      ),
      precision: String(precision),
      car_par_ligne: texte(brut.car_par_ligne, "70"),
      tableur: booleen(brut.tableur),
      tableau_masjuscule: booleen(brut.tableau_masjuscule),
      stop_possible: booleen(brut.stop_possible)
        || arduino.declenchement_front,
      abscisse_is_saisie: brut.abscisse_is_saisie === undefined
        ? true
        : booleen(brut.abscisse_is_saisie),
      axes: axes,
      axe_x_point: axeXPoint,
      commandes: commandes,
      series: series,
      tuiles: tuiles,
      arduino: arduino
    };
  }

  function extraireBlocConfig(contenuEsquisse) {
    const lignes = String(contenuEsquisse)
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/);
    const collecte = [];
    let dansBloc = false;
    let blocTrouve = false;

    for (let indice = 0; indice < lignes.length; indice += 1) {
      const ligne = lignes[indice];
      if (MARQUEUR_DEBUT.test(ligne)) {
        dansBloc = true;
        blocTrouve = true;
        collecte.length = 0;
        continue;
      }
      if (MARQUEUR_FIN.test(ligne)) {
        if (!dansBloc) {
          continue;
        }
        dansBloc = false;
        try {
          return JSON.parse(collecte.join("\n"));
        } catch (erreur) {
          throw new Error(
            "Le bloc CONFIG_JSON de l'esquisse est illisible : "
            + erreur.message
          );
        }
      }
      if (dansBloc) {
        collecte.push(ligne);
      }
    }

    if (dansBloc) {
      throw new Error(
        "Le bloc CONFIG_JSON de l'esquisse est incomplet : "
        + "marqueur de fin absent."
      );
    }
    if (!blocTrouve) {
      throw new Error(
        "Aucun bloc CONFIG_JSON_BEGIN / CONFIG_JSON_END n'a été trouvé "
        + "dans l'esquisse."
      );
    }
    throw new Error("Le bloc CONFIG_JSON de l'esquisse est vide.");
  }

  function lireConfiguration(contenuFichier, nomFichier) {
    const contenu = String(contenuFichier || "").replace(/^\uFEFF/, "");
    const esquisse = /\.ino$/i.test(nomFichier)
      || /CONFIG_JSON_BEGIN/.test(contenu);

    if (esquisse) {
      return {
        config: extraireBlocConfig(contenu),
        libelle: "Esquisse Arduino",
        badge: "INO"
      };
    }

    try {
      return {
        config: JSON.parse(contenu),
        libelle: "Configuration JSON",
        badge: "JSON"
      };
    } catch (erreur) {
      throw new Error("JSON illisible : " + erreur.message);
    }
  }

  function afficherErreurFichier(message) {
    const zone = $("#erreur-fichier");
    if (!zone) {
      return;
    }
    if (message) {
      zone.textContent = message;
      zone.hidden = false;
    } else {
      zone.textContent = "";
      zone.hidden = true;
    }
  }

  function viderChampFichier() {
    const champ = $("#fichier-config");
    if (champ) {
      champ.value = "";
    }
  }

  function appliquerConfiguration(configBrute, options) {
    options = options || {};
    const config = normaliserConfig(configBrute);
    const source = texte(config.nom_sortie);

    vue.config = config;
    vue.configOrigine = configBrute;
    vue.mesures = options.mesures || {
      abscisse: [],
      valeurs: config.series.map(function () {
        return [];
      })
    };
    vue.precision = Math.max(
      0,
      Math.min(10, parseInt(config.precision, 10) || 3)
    );
    vue.sousTitre = options.sousTitre
      || (source ? "Configuration · " + source : "Configuration chargée");
    vue.etiquetteBarre = options.etiquetteBarre || "Configuration chargée";
    vue.badgeSource = options.badgeSource || "Configuration";
    vue.nomFichier = options.nomFichier || "";
    vue.tuiles = config.tuiles.map(function (tuile) {
      return Object.assign({}, tuile);
    });
    vue.tuilesVersion += 1;
    vue.valeurs = {};
    vue.historiques = {};
    commandePeriodique = null;
    detruireGraphiquesTuiles();
    reinitialiserSuiviSerie();
    viderAbscisse();
    return config;
  }

  function chargerFichier(fichier) {
    if (!fichier) {
      return;
    }
    const nom = fichier.name || "fichier";
    afficherErreurFichier("");

    if (!/\.(json|ino)$/i.test(nom)) {
      const message = "Format non reconnu : choisissez un fichier "
        + ".json ou .ino.";
      afficherErreurFichier(message);
      annoncer(message);
      viderChampFichier();
      return;
    }

    const lecteur = new FileReader();
    lecteur.onerror = function () {
      const message = "Lecture impossible du fichier « " + nom + " ».";
      afficherErreurFichier(message);
      annoncer(message);
    };
    lecteur.onload = function () {
      try {
        const resultat = lireConfiguration(lecteur.result, nom);
        const config = appliquerConfiguration(resultat.config, {
          sousTitre: resultat.libelle + " · " + nom,
          etiquetteBarre: "Fichier chargé : " + nom,
          badgeSource: resultat.badge,
          nomFichier: nom
        });

        rendre();
        afficherErreurFichier("");

        const morceaux = [
          config.series.length + (config.series.length > 1
            ? " séries"
            : " série")
        ];
        if (config.commandes.length) {
          morceaux.push(
            config.commandes.length + (config.commandes.length > 1
              ? " commandes"
              : " commande")
          );
        }
        if (config.tuiles.length) {
          morceaux.push(
            config.tuiles.length + (config.tuiles.length > 1
              ? " tuiles"
              : " tuile")
          );
        }
        annoncer("Configuration chargée depuis « " + nom + " » : "
          + morceaux.join(", ") + ".");
      } catch (erreur) {
        const message = "Impossible de charger « " + nom + " » : "
          + erreur.message;
        afficherErreurFichier(message);
        annoncer("Chargement impossible.");
      } finally {
        const champ = $("#fichier-config");
        if (champ) {
          champ.value = "";
        }
      }
    };
    lecteur.readAsText(fichier, "utf-8");
  }

  /* --- Rendu du volet d'informations ----------------------------------- */

  function libelleAxeX(config) {
    const axes = config.axes || {};
    if (config.mode === "point") {
      const point = Array.isArray(config.axe_x_point)
        ? config.axe_x_point
        : [];
      return libelleGrandeur(
        point[0] || axes.x_grandeur,
        point[1] || axes.x_unite
      );
    }
    return libelleGrandeur(
      axes.x_grandeur || "t",
      axes.x_unite || "s"
    );
  }

  function libelleAxeY(config) {
    const axes = config.axes || {};
    const premiere = (config.series || [])[0] || {};
    return libelleGrandeur(
      axes.y_grandeur || premiere.grandeur,
      axes.y_unite || premiere.unite
    );
  }

  function remplirExperience(config) {
    const liste = $("#infos-experience");
    const arduino = config.arduino || {};
    liste.innerHTML = "";
    ajouterLigneInfo(
      liste,
      "Mode",
      LIBELLES_MODE[config.mode] || config.mode || "—"
    );

    if (config.mode === "commande") {
      ajouterLigneInfo(
        liste,
        "Commandes",
        String((config.commandes || []).length)
      );
      if ((config.tuiles || []).length) {
        ajouterLigneInfo(liste, "Tuiles", String(config.tuiles.length));
      }
      return;
    }

    if (config.mode === "point") {
      ajouterLigneInfo(
        liste,
        "Abscisse",
        config.abscisse_is_saisie
          ? "Saisie manuelle"
          : "Envoyée par l'Arduino"
      );
      return;
    }

    ajouterLigneInfo(liste, "Durée", formatDuree(arduino.duree));
    ajouterLigneInfo(
      liste,
      "Points",
      String(arduino.points || "—")
    );
    ajouterLigneInfo(
      liste,
      "Acquisition",
      arduino.rapide ? "Rapide (RAM)" : "Classique (série)"
    );
    ajouterLigneInfo(
      liste,
      "Stop",
      config.stop_possible ? "Bouton disponible" : "Non"
    );
    ajouterLigneInfo(
      liste,
      "Front",
      arduino.declenchement_front ? "Oui" : "Non"
    );
  }

  function remplirSeries(config) {
    const section = $("#section-series");
    const liste = $("#liste-series");
    const series = config.series || [];

    if (config.mode === "commande") {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    liste.innerHTML = "";

    if (!series.length) {
      ajouterVide(liste, "Aucune série définie.");
      return;
    }

    series.forEach(function (serie, indice) {
      const element = creerElement("li", "element-serie");
      const pastille = creerElement("span", "pastille");
      pastille.style.background = couleurSerie(indice);

      const blocTexte = creerElement("div", "serie-texte");
      blocTexte.appendChild(creerElement(
        "span",
        "serie-nom",
        libelleGrandeur(serie.grandeur, serie.unite)
      ));

      const details = [];
      if (serie.arduino_pin) {
        details.push(serie.arduino_pin);
      }
      if (serie.arduino_type) {
        details.push(
          LIBELLES_TYPE[serie.arduino_type] || serie.arduino_type
        );
      }
      if (details.length) {
        blocTexte.appendChild(creerElement(
          "span",
          "serie-detail",
          details.join(" · ")
        ));
      }

      element.appendChild(pastille);
      element.appendChild(blocTexte);
      liste.appendChild(element);
    });
  }

  function remplirAxes(config) {
    const section = $("#section-axes");
    const liste = $("#infos-axes");

    if (config.mode === "commande") {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    liste.innerHTML = "";
    ajouterLigneInfo(liste, "Axe X", libelleAxeX(config));
    ajouterLigneInfo(liste, "Axe Y", libelleAxeY(config));
  }

  function remplirArduino(config) {
    const section = $("#section-arduino");
    const arduino = config.arduino || {};
    const liste = $("#infos-arduino");

    if (!arduino.actif) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    liste.innerHTML = "";
    ajouterLigneInfo(liste, "Esquisse", arduino.nom || "—");
    ajouterLigneInfo(
      liste,
      "Référence",
      arduino.vref ? arduino.vref + " V" : "—"
    );
    ajouterLigneInfo(liste, "Résolution", arduino.adc_max || "—");

    if (arduino.abscisse_pin) {
      const type = arduino.abscisse_type
        ? (LIBELLES_TYPE[arduino.abscisse_type] || arduino.abscisse_type)
        : "";
      ajouterLigneInfo(
        liste,
        "Abscisse",
        [arduino.abscisse_pin, type].filter(Boolean).join(" · ")
      );
    } else {
      ajouterLigneInfo(liste, "Abscisse", "Non utilisée");
    }
  }

  function commandesParametrees(config) {
    return ((config && config.commandes) || []).filter(function (commande) {
      return commande && commande.parametre
        && typeof commande.parametre === "object"
        && !Array.isArray(commande.parametre);
    });
  }

  function nombreParametreCommande(valeur) {
    if (valeur === undefined || valeur === null) {
      return null;
    }
    const brut = String(valeur).trim().replace(/,/g, ".");
    if (!brut || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
      .test(brut)) {
      return null;
    }
    const nombre = Number(brut);
    if (!isFinite(nombre)) {
      return null;
    }
    return { texte: brut, nombre: nombre };
  }

  function afficherErreurCommande(zone, message) {
    if (!zone) {
      return;
    }
    zone.textContent = message || "";
    zone.hidden = !message;
  }

  function envoyerValeurCommande(commande, champ, zoneErreur) {
    const parametre = commande.parametre || {};
    const code = String(commande.arduino || "").trim();
    const libelle = texte(parametre.libelle)
      || texte(parametre.variable)
      || "valeur";
    const valeur = nombreParametreCommande(champ ? champ.value : "");
    if (!valeur) {
      const saisie = champ ? String(champ.value || "").trim() : "";
      const message = saisie === ""
        ? "Saisissez une valeur pour « " + libelle + " »."
        : "La valeur de « " + libelle + " » doit être un nombre.";
      afficherErreurCommande(zoneErreur, message);
      annoncer(message);
      return;
    }
    const minimum = nombreParametreCommande(parametre.min);
    if (minimum && valeur.nombre < minimum.nombre) {
      const message = "La valeur de « " + libelle + " » doit être "
        + "supérieure ou égale à " + minimum.texte + ".";
      afficherErreurCommande(zoneErreur, message);
      annoncer(message);
      return;
    }
    const maximum = nombreParametreCommande(parametre.max);
    if (maximum && valeur.nombre > maximum.nombre) {
      const message = "La valeur de « " + libelle + " » doit être "
        + "inférieure ou égale à " + maximum.texte + ".";
      afficherErreurCommande(zoneErreur, message);
      annoncer(message);
      return;
    }
    if (!code) {
      const message = "Aucune commande Arduino n'est associée à « "
        + (commande.texte_bouton || code || "Commande") + " ».";
      afficherErreurCommande(zoneErreur, message);
      annoncer(message);
      return;
    }
    if (!connecte || !portSerie) {
      const message = "Connectez d'abord un port série ("
        + BAUD_RATE + " bauds).";
      afficherErreurCommande(zoneErreur, message);
      annoncer(message);
      return;
    }
    afficherErreurCommande(zoneErreur, "");
    const envoi = code + ":" + valeur.texte;
    afficherReponse("Commande envoyée, en attente de réponse…");
    envoyer(envoi).then(function () {
      annoncer("Commande envoyée : « " + envoi + " ».");
    }).catch(function (erreur) {
      const message = messageErreurSerie(erreur);
      erreurSerie = message;
      afficherErreurCommande(zoneErreur, "Envoi impossible : " + message + ".");
      afficherReponse("Envoi impossible : " + message + ".", true);
      annoncer("Envoi impossible : " + message + ".");
      rafraichirConnexion();
    });
  }

  function creerCarteCommandeParametree(commande, indice) {
    const parametre = commande.parametre || {};
    const article = creerElement("article", "tuile tuile-commande-parametree");
    article.dataset.commandeParametree = String(indice);

    const entete = creerElement("div", "tuile-entete");
    const titres = creerElement("div", "tuile-titres");
    titres.appendChild(creerElement(
      "h3",
      "tuile-titre",
      commande.texte_bouton || "Commande"
    ));
    if (commande.arduino) {
      titres.appendChild(creerElement("span", "tuile-cle", commande.arduino));
    }
    entete.appendChild(titres);
    article.appendChild(entete);

    const corps = creerElement("div", "tuile-corps");
    const libelle = creerElement(
      "label",
      "commande-parametre-libelle",
      texte(parametre.libelle) || texte(parametre.variable) || "Valeur"
    );
    const idChamp = "commande-parametre-" + indice;
    libelle.htmlFor = idChamp;
    corps.appendChild(libelle);

    const saisie = creerElement("div", "commande-parametre-saisie");
    const champ = creerElement("input", "commande-parametre-champ");
    champ.type = "text";
    champ.id = idChamp;
    champ.inputMode = "decimal";
    champ.autocomplete = "off";
    champ.setAttribute("aria-label", libelle.textContent);
    champ.value = texte(parametre.defaut);
    saisie.appendChild(champ);
    if (parametre.unite) {
      saisie.appendChild(creerElement(
        "span",
        "tuile-unite commande-parametre-unite",
        parametre.unite
      ));
    }
    corps.appendChild(saisie);

    const bouton = creerElement(
      "button",
      "bouton-secondaire commande-parametre-envoyer",
      "Envoyer"
    );
    bouton.type = "button";
    corps.appendChild(bouton);

    const zoneErreur = creerElement("p", "commande-parametre-erreur");
    zoneErreur.setAttribute("role", "alert");
    zoneErreur.hidden = true;
    corps.appendChild(zoneErreur);

    bouton.addEventListener("click", function () {
      envoyerValeurCommande(commande, champ, zoneErreur);
    });
    champ.addEventListener("keydown", function (evenement) {
      if (evenement.key === "Enter" || evenement.keyCode === 13) {
        evenement.preventDefault();
        envoyerValeurCommande(commande, champ, zoneErreur);
      }
    });
    champ.addEventListener("input", function () {
      afficherErreurCommande(zoneErreur, "");
    });

    article.appendChild(corps);
    return article;
  }

  function remplirCommandes(config) {
    const section = $("#section-commandes");
    const liste = $("#liste-commandes");
    const commandesParametreesListe = commandesParametrees(config);
    const commandes = (config.commandes || []).filter(function (commande) {
      return commandesParametreesListe.indexOf(commande) === -1;
    });
    const aUnArret = commandes.some(function (commande) {
      return commande.arduino === "stop";
    });
    if (config.mode === "temporel" && config.stop_possible && !aUnArret) {
      commandes.push({ texte_bouton: "Arrêter", arduino: "stop" });
    }
    liste.innerHTML = "";

    if (!commandes.length && !commandesParametreesListe.length) {
      section.hidden = true;
      return;
    }

    section.hidden = false;
    commandes.forEach(function (commande, indice) {
      const element = creerElement("li", "element-commande");
      const pastille = creerElement("span", "pastille");
      pastille.style.background = couleurSerie(indice);

      const blocTexte = creerElement("div", "commande-texte");
      blocTexte.appendChild(creerElement(
        "span",
        "commande-nom",
        commande.texte_bouton || "Commande"
      ));
      blocTexte.appendChild(creerElement(
        "span",
        "commande-detail",
        commande.arduino || "—"
      ));

      element.appendChild(pastille);
      element.appendChild(blocTexte);
      liste.appendChild(element);
    });
  }

  /* --- Tuiles du mode commande ----------------------------------------- */

  function precisionTuile(tuile) {
    return tuile.precision === null ? vue.precision : tuile.precision;
  }

  function valeurAffichee(tuile) {
    if (tuile.cle
        && Object.prototype.hasOwnProperty.call(vue.valeurs, tuile.cle)) {
      return vue.valeurs[tuile.cle].texte;
    }
    return tuile.valeur;
  }

  function contenuValeurTuile(tuile) {
    const valeur = valeurAffichee(tuile);
    if (valeur === "") {
      return creerElement("span", "tuile-en-attente", "—");
    }
    const nombre = nombreSerie(valeur);
    if (nombre === null) {
      return creerElement("span", "tuile-valeur-texte", valeur);
    }
    return creerElement(
      "span",
      "tuile-nombre",
      formatNombre(nombre, precisionTuile(tuile))
    );
  }

  function etatVoyant(valeur) {
    const brut = String(valeur || "").trim().toLowerCase();
    if (!brut) {
      return { code: "inconnu", libelle: "En attente" };
    }
    if (["marche", "on", "actif", "true", "1", "ouvert"].indexOf(brut) !== -1) {
      return { code: "marche", libelle: "Marche" };
    }
    if (["arret", "arrêt", "off", "inactif", "false", "0", "ferme", "fermé"]
      .indexOf(brut) !== -1) {
      return { code: "arret", libelle: "Arrêt" };
    }
    if (["alerte", "erreur", "defaut", "défaut"].indexOf(brut) !== -1) {
      return { code: "alerte", libelle: "Alerte" };
    }
    /* Les esquisses publient parfois des nombres formatés (0.000, 1.000)
       ou des codes d'état 0 = arrêt, 1 = marche, 2 = alerte. */
    const nombre = nombreSerie(brut);
    if (nombre === 0) {
      return { code: "arret", libelle: "Arrêt" };
    }
    if (nombre === 1) {
      return { code: "marche", libelle: "Marche" };
    }
    if (nombre === 2) {
      return { code: "alerte", libelle: "Alerte" };
    }
    return { code: "inconnu", libelle: String(valeur).trim() };
  }

  function creerCorpsGrapheTuile() {
    const corps = creerElement("div", "tuile-corps tuile-corps-graphe");
    const cadre = creerElement("div", "tuile-graphe-cadre");
    const canvas = creerElement("canvas", "tuile-graphe-canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Graphique de la tuile");
    const etatVide = creerElement("p", "tuile-graphe-vide",
      "Aucune donnée reçue");
    cadre.appendChild(canvas);
    cadre.appendChild(etatVide);
    corps.appendChild(cadre);

    const actions = creerElement("div", "tuile-graphe-actions");
    const bouton = creerElement("button", "tuile-effacer", "Effacer");
    bouton.type = "button";
    bouton.dataset.action = "effacer-graphe";
    bouton.title = "Effacer les points de ce graphique";
    actions.appendChild(bouton);
    corps.appendChild(actions);
    return corps;
  }

  function creerCorpsTuile(tuile) {
    if (tuile.type === "graphe") {
      return creerCorpsGrapheTuile(tuile);
    }
    const valeur = valeurAffichee(tuile);
    const corps = creerElement("div", "tuile-corps");
    const vide = valeur === "";

    if (tuile.type === "jauge") {
      const nombre = nombreSerie(valeur);
      const largeur = nombre === null
        ? 0
        : Math.max(0, Math.min(
          100,
          ((nombre - tuile.min) / (tuile.max - tuile.min)) * 100
        ));
      const ligne = creerElement("p", "tuile-valeur");
      ligne.appendChild(contenuValeurTuile(tuile));
      if (tuile.unite && !vide) {
        ligne.appendChild(creerElement("span", "tuile-unite", tuile.unite));
      }
      const barre = creerElement("div", "tuile-jauge");
      barre.setAttribute("role", "meter");
      barre.setAttribute("aria-label", tuile.titre);
      barre.setAttribute("aria-valuemin", String(tuile.min));
      barre.setAttribute("aria-valuemax", String(tuile.max));
      if (nombre !== null) {
        barre.setAttribute("aria-valuenow", String(nombre));
      }
      const remplissage = creerElement("div", "tuile-jauge-remplissage");
      remplissage.style.width = largeur + "%";
      barre.appendChild(remplissage);
      const bornes = creerElement("div", "tuile-bornes");
      bornes.appendChild(creerElement("span", "", String(tuile.min)));
      bornes.appendChild(creerElement("span", "", String(tuile.max)));
      corps.appendChild(ligne);
      corps.appendChild(barre);
      corps.appendChild(bornes);
      return corps;
    }

    if (tuile.type === "voyant") {
      const etat = etatVoyant(valeur);
      const ligne = creerElement("div", "tuile-voyant-ligne");
      const voyant = creerElement("span", "tuile-voyant");
      voyant.dataset.etat = etat.code;
      voyant.setAttribute("aria-hidden", "true");
      ligne.appendChild(voyant);
      ligne.appendChild(creerElement(
        "span",
        "tuile-voyant-libelle",
        etat.libelle
      ));
      corps.appendChild(ligne);
      return corps;
    }

    if (tuile.type === "texte") {
      const paragraphe = creerElement(
        "p",
        "tuile-texte",
        vide ? "En attente" : valeur
      );
      if (vide) {
        paragraphe.classList.add("tuile-en-attente");
      }
      corps.appendChild(paragraphe);
      return corps;
    }

    const ligne = creerElement("p", "tuile-valeur");
    ligne.appendChild(contenuValeurTuile(tuile));
    if (tuile.unite && !vide) {
      ligne.appendChild(creerElement("span", "tuile-unite", tuile.unite));
    }
    corps.appendChild(ligne);
    return corps;
  }

  function creerTuile(tuile) {
    const article = creerElement("article", "tuile");
    article.dataset.tuileId = tuile.id;
    article.dataset.tuileType = tuile.type;

    const entete = creerElement("div", "tuile-entete");
    const titres = creerElement("div", "tuile-titres");
    titres.appendChild(creerElement("h3", "tuile-titre", tuile.titre));
    if (tuile.cle) {
      titres.appendChild(creerElement("span", "tuile-cle", tuile.cle));
    }
    entete.appendChild(titres);

    const bouton = creerElement("button", "tuile-supprimer", "×");
    bouton.type = "button";
    bouton.dataset.action = "supprimer-tuile";
    bouton.title = "Supprimer cette tuile";
    bouton.setAttribute("aria-label", "Supprimer la tuile " + tuile.titre);
    entete.appendChild(bouton);

    article.appendChild(entete);
    article.appendChild(creerCorpsTuile(tuile));
    return article;
  }

  /* --- Graphes des tuiles ---------------------------------------------- */

  function detruireGraphiqueTuile(id) {
    const graphique = vue.graphiquesTuiles[id];
    if (graphique) {
      try {
        graphique.destroy();
      } catch (erreur) {
        /* Graphique déjà détruit. */
      }
      delete vue.graphiquesTuiles[id];
    }
  }

  function detruireGraphiquesTuiles() {
    Object.keys(vue.graphiquesTuiles).forEach(function (id) {
      detruireGraphiqueTuile(id);
    });
    vue.graphiquesTuiles = {};
  }

  function pointsMaxGrapheCle(cle) {
    let maximum = 0;
    vue.tuiles.forEach(function (tuile) {
      if (tuile.cle === cle && tuile.type === "graphe") {
        maximum = Math.max(maximum, tuile.points_max || 300);
      }
    });
    return maximum;
  }

  function pointsGrapheTuile(tuile) {
    const historique = tuile.cle ? vue.historiques[tuile.cle] : null;
    if (!historique || !Array.isArray(historique.points)) {
      return [];
    }
    const points = historique.points;
    const maximum = tuile.points_max || 300;
    return points.length > maximum
      ? points.slice(points.length - maximum)
      : points.slice();
  }

  function tuilesGraphe() {
    if (!vue.config || vue.config.mode !== "commande") {
      return [];
    }
    return vue.tuiles.filter(function (tuile) {
      return tuile.type === "graphe";
    });
  }

  /* Fenêtre commune à toutes les tuiles d'une même clé : le plus grand
     points_max parmi les graphes encore présents. */
  function pointsGrapheCle(cle) {
    if (!cle) {
      return [];
    }
    const historique = vue.historiques[cle];
    const maximum = pointsMaxGrapheCle(cle);
    if (!historique || !Array.isArray(historique.points) || maximum <= 0) {
      return [];
    }
    const points = historique.points;
    return points.length > maximum
      ? points.slice(points.length - maximum)
      : points.slice();
  }

  /* Une seule série par clé, dans l'ordre des tuiles ; la première tuile
     de la clé fournit le titre et l'unité. */
  function graphesExportables() {
    const parCle = Object.create(null);
    const entrees = [];
    tuilesGraphe().forEach(function (tuile) {
      if (!tuile.cle || parCle[tuile.cle]) {
        return;
      }
      const entree = { cle: tuile.cle, tuile: tuile, points: [] };
      parCle[tuile.cle] = entree;
      entrees.push(entree);
    });
    return entrees.map(function (entree) {
      entree.points = pointsGrapheCle(entree.cle);
      return entree;
    }).filter(function (entree) {
      return entree.points.length > 0;
    });
  }

  function construireGraphiqueTuile(tuile, canvas) {
    const texteGraphique = jeton("--graphique-texte") || "blue";
    const grille = jeton("--graphique-grille") || "#e6e9ee";
    const texteLegende = jeton("--graphique-legende") || "#1f2328";
    const couleur = couleurSerie(0);
    const libelleY = libelleGrandeur(tuile.grandeur, tuile.unite);
    const libelleJeu = libelleY === "—" ? tuile.titre : libelleY;

    return new Chart(canvas.getContext("2d"), {
      type: "scatter",
      data: {
        datasets: [{
          label: libelleJeu,
          data: [],
          showLine: false,
          borderColor: couleur,
          backgroundColor: couleurFond(couleur),
          pointBackgroundColor: couleurFond(couleur),
          pointBorderColor: couleur,
          pointBorderWidth: 1,
          pointRadius: 2.5,
          pointHoverRadius: 4,
          pointHitRadius: 8,
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
          mode: "nearest",
          axis: "x",
          intersect: false
        },
        plugins: {
          legend: {
            display: false,
            labels: {
              color: texteLegende,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              boxHeight: 8,
              padding: 10
            }
          },
          tooltip: {
            callbacks: {
              title: function (items) {
                if (!items.length) {
                  return "";
                }
                return "t = " + formatNombre(items[0].parsed.x, 3) + " s";
              },
              label: function (contexte) {
                return contexte.dataset.label + " : "
                  + formatNombre(
                    contexte.parsed.y,
                    precisionTuile(tuile)
                  );
              }
            }
          }
        },
        scales: {
          x: {
            type: "linear",
            title: {
              display: true,
              text: "t (s)",
              color: texteGraphique
            },
            grid: { color: grille },
            ticks: {
              color: texteGraphique,
              maxTicksLimit: 6
            }
          },
          y: {
            type: "linear",
            title: {
              display: true,
              text: libelleY,
              color: texteGraphique
            },
            grid: { color: grille },
            ticks: {
              color: texteGraphique,
              maxTicksLimit: 6
            }
          }
        }
      }
    });
  }

  function majGrapheTuile(tuile) {
    const points = pointsGrapheTuile(tuile);
    const carte = carteTuile(tuile.id);
    if (carte) {
      const message = carte.querySelector(".tuile-graphe-vide");
      if (message) {
        message.hidden = points.length > 0;
      }
    }
    const graphique = vue.graphiquesTuiles[tuile.id];
    if (!graphique) {
      return;
    }
    const jeu = (graphique.data.datasets || [])[0];
    if (jeu) {
      jeu.data = points.map(function (point) {
        return { x: point.x, y: point.y };
      });
    }
    graphique.update("none");
  }

  function initialiserGrapheTuile(tuile, article) {
    if (!article || tuile.type !== "graphe") {
      return;
    }
    detruireGraphiqueTuile(tuile.id);
    const canvas = article.querySelector(".tuile-graphe-canvas");
    if (!canvas) {
      return;
    }
    if (typeof Chart === "undefined") {
      const message = article.querySelector(".tuile-graphe-vide");
      if (message) {
        message.textContent = "Chart.js indisponible (vendor/).";
        message.hidden = false;
      }
      return;
    }
    const graphique = construireGraphiqueTuile(tuile, canvas);
    if (graphique) {
      vue.graphiquesTuiles[tuile.id] = graphique;
    }
    majGrapheTuile(tuile);
  }

  function remplirTuiles() {
    const grille = $("#tuiles-grille");
    const message = $("#tuiles-vide");
    if (!grille) {
      return;
    }
    detruireGraphiquesTuiles();
    grille.innerHTML = "";
    const tuiles = vue.config && vue.config.mode === "commande"
      ? vue.tuiles
      : [];
    const commandes = vue.config && vue.config.mode === "commande"
      ? commandesParametrees(vue.config)
      : [];
    commandes.forEach(function (commande, indice) {
      grille.appendChild(creerCarteCommandeParametree(commande, indice));
    });
    tuiles.forEach(function (tuile) {
      const article = creerTuile(tuile);
      grille.appendChild(article);
      initialiserGrapheTuile(tuile, article);
    });
    if (message) {
      message.hidden = tuiles.length + commandes.length > 0;
    }
    vue.tuilesVersionRendu = vue.tuilesVersion;
  }

  function serialiserTuile(tuile) {
    const sortie = {
      id: tuile.id,
      type: tuile.type,
      titre: tuile.titre
    };
    if (tuile.cle) {
      sortie.cle = tuile.cle;
    }
    if (tuile.grandeur) {
      sortie.grandeur = tuile.grandeur;
    }
    if (tuile.unite) {
      sortie.unite = tuile.unite;
    }
    if (tuile.arduino_pin) {
      sortie.arduino_pin = tuile.arduino_pin;
    }
    if (tuile.type_mesure) {
      sortie.type_mesure = tuile.type_mesure;
    }
    if (tuile.valeur !== "") {
      sortie.valeur = tuile.valeur;
    }
    if (tuile.type === "jauge") {
      sortie.min = tuile.min;
      sortie.max = tuile.max;
    }
    if (tuile.type === "graphe") {
      sortie.points_max = tuile.points_max;
    }
    if (tuile.precision !== null) {
      sortie.precision = tuile.precision;
    }
    return sortie;
  }

  function synchroniserTuilesConfig() {
    if (vue.configOrigine && typeof vue.configOrigine === "object"
        && !Array.isArray(vue.configOrigine)) {
      vue.configOrigine.tuiles = vue.tuiles.map(serialiserTuile);
    }
  }

  function carteTuile(id) {
    return document.querySelector('[data-tuile-id="' + id + '"]');
  }

  function majMessageTuiles() {
    const message = $("#tuiles-vide");
    if (message) {
      const commandes = vue.config && vue.config.mode === "commande"
        ? commandesParametrees(vue.config)
        : [];
      message.hidden = vue.tuiles.length > 0 || commandes.length > 0;
    }
  }

  function supprimerTuile(id) {
    const indice = vue.tuiles.findIndex(function (tuile) {
      return tuile.id === id;
    });
    if (indice === -1) {
      return;
    }
    const tuile = vue.tuiles[indice];
    const carte = carteTuile(id);
    const voisine = carte
      ? (carte.nextElementSibling || carte.previousElementSibling)
      : null;

    vue.tuiles.splice(indice, 1);
    vue.tuilesVersion += 1;
    synchroniserTuilesConfig();
    detruireGraphiqueTuile(tuile.id);

    if (carte) {
      carte.remove();
    }
    majMessageTuiles();
    vue.tuilesVersionRendu = vue.tuilesVersion;

    /* Conserve un point de repère au clavier après la disparition du
       bouton qui avait le focus. */
    const boutonVoisin = voisine
      ? voisine.querySelector(".tuile-supprimer")
      : null;
    if (boutonVoisin) {
      boutonVoisin.focus();
    } else {
      const onglet = $("#onglet-tuiles");
      if (onglet) {
        onglet.focus();
      }
    }

    remplirDonnees(vue.config, vue.mesures);
    rafraichirActionsGraphes();
    annoncer("Tuile « " + tuile.titre + " » supprimée.");
  }

  /* --- Valeurs reçues par tuile ---------------------------------------- */

  function rafraichirTuile(tuile) {
    const carte = carteTuile(tuile.id);
    if (!carte) {
      return;
    }
    if (tuile.type === "graphe") {
      majGrapheTuile(tuile);
      return;
    }
    const ancien = carte.querySelector(".tuile-corps");
    if (ancien) {
      carte.replaceChild(creerCorpsTuile(tuile), ancien);
    }
  }

  /* Enregistre une valeur reçue pour une clé : met à jour toutes les tuiles
     qui partagent la clé et alimente l'historique des graphes. */
  function enregistrerValeurCle(cle, valeur) {
    const brut = valeur === undefined || valeur === null
      ? ""
      : String(valeur).trim();
    const nombre = nombreSerie(brut);
    vue.valeurs[cle] = { texte: brut, nombre: nombre };
    const maximum = pointsMaxGrapheCle(cle);
    if (nombre !== null && maximum > 0) {
      let historique = vue.historiques[cle];
      if (!historique) {
        historique = { debut: null, points: [] };
        vue.historiques[cle] = historique;
      }
      const maintenant = Date.now();
      if (historique.debut === null) {
        historique.debut = maintenant;
      }
      historique.points.push({
        x: Math.round(maintenant - historique.debut) / 1000,
        y: nombre
      });
      if (historique.points.length > maximum) {
        historique.points.splice(
          0,
          historique.points.length - maximum
        );
      }
    }

    vue.tuiles.forEach(function (tuile) {
      if (tuile.cle === cle) {
        rafraichirTuile(tuile);
      }
    });
    rafraichirActionsGraphes();
  }

  function cleConnue(cle) {
    return vue.tuiles.some(function (tuile) {
      return tuile.cle === cle;
    });
  }

  function viderHistoriqueCle(cle) {
    if (!cle) {
      return false;
    }
    delete vue.historiques[cle];
    vue.tuiles.forEach(function (tuile) {
      if (tuile.cle === cle && tuile.type === "graphe") {
        majGrapheTuile(tuile);
      }
    });
    rafraichirActionsGraphes();
    return true;
  }

  function viderTousHistoriquesGraphes() {
    if (!graphesExportables().length) {
      return false;
    }
    vue.historiques = {};
    vue.tuiles.forEach(function (tuile) {
      if (tuile.type === "graphe") {
        majGrapheTuile(tuile);
      }
    });
    rafraichirActionsGraphes();
    return true;
  }

  /* Point d'entrée public : met à jour une tuile par son id sans
     reconstruire la grille. Les valeurs reçues ne réécrivent jamais la
     configuration d'origine. */
  function mettreAJourTuile(id, valeur) {
    const tuile = vue.tuiles.filter(function (element) {
      return element.id === id;
    })[0];
    if (!tuile) {
      return false;
    }
    if (tuile.cle) {
      enregistrerValeurCle(tuile.cle, valeur);
      return true;
    }
    tuile.valeur = valeur === undefined || valeur === null
      ? ""
      : String(valeur).trim();
    rafraichirTuile(tuile);
    return true;
  }

  /* --- Graphique, tableau et données ----------------------------------- */

  function detruireGraphique() {
    if (vue.graphique) {
      vue.graphique.destroy();
      vue.graphique = null;
    }
  }

  function construireGraphique(config, mesures, precision) {
    if (typeof Chart === "undefined") {
      const cadre = $(".cadre-graphique");
      cadre.innerHTML = "";
      cadre.appendChild(creerElement(
        "p",
        "message-erreur",
        "Chart.js n'a pas pu être chargé depuis le dossier vendor/."
      ));
      return null;
    }

    const canvas = $("#graphique");
    const abscisse = mesures.abscisse || [];
    const texteGraphique = jeton("--graphique-texte") || "blue";
    const grille = jeton("--graphique-grille") || "#e6e9ee";
    const texteLegende = jeton("--graphique-legende") || "#1f2328";

    const jeux = (config.series || []).map(function (serie, indice) {
      const valeurs = (mesures.valeurs || [])[indice] || [];
      const couleur = couleurSerie(indice);
      return {
        label: libelleGrandeur(serie.grandeur, serie.unite),
        data: abscisse.map(function (x, position) {
          return { x: x, y: valeurs[position] };
        }),
        showLine: false,
        borderColor: couleur,
        backgroundColor: couleurFond(couleur),
        pointBackgroundColor: couleurFond(couleur),
        pointBorderColor: couleur,
        pointBorderWidth: 1,
        pointRadius: 3,
        pointHoverRadius: 4,
        pointHitRadius: 8,
        borderWidth: 1
      };
    });

    return new Chart(canvas.getContext("2d"), {
      type: "scatter",
      data: { datasets: jeux },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: {
          mode: "nearest",
          axis: "x",
          intersect: false
        },
        plugins: {
          legend: {
            position: window.innerWidth < 560 ? "bottom" : "right",
            labels: {
              color: texteLegende,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              boxHeight: 8,
              padding: 14
            }
          },
          tooltip: {
            callbacks: {
              title: function (items) {
                if (!items.length) {
                  return "";
                }
                return libelleAxeX(config) + " = "
                  + formatNombre(items[0].parsed.x, precision);
              },
              label: function (contexte) {
                return contexte.dataset.label + " : "
                  + formatNombre(contexte.parsed.y, precision);
              }
            }
          }
        },
        scales: {
          x: {
            type: "linear",
            title: {
              display: true,
              text: libelleAxeX(config),
              color: texteGraphique
            },
            grid: { color: grille },
            ticks: {
              color: texteGraphique,
              maxTicksLimit: 10
            }
          },
          y: {
            type: "linear",
            title: {
              display: true,
              text: libelleAxeY(config),
              color: texteGraphique
            },
            grid: { color: grille },
            ticks: { color: texteGraphique }
          }
        }
      }
    });
  }

  function remplirTableau(config, mesures, precision) {
    const table = $("#tableau-mesures");
    const series = config.series || [];
    const abscisse = mesures.abscisse || [];
    table.innerHTML = "";

    const legende = creerElement(
      "caption",
      "sr-only",
      "Tableau des mesures"
    );
    table.appendChild(legende);

    const thead = creerElement("thead");
    const ligneEntete = creerElement("tr");
    const enteteTemps = creerElement("th", "", libelleAxeX(config));
    enteteTemps.scope = "col";
    ligneEntete.appendChild(enteteTemps);

    series.forEach(function (serie) {
      const entete = creerElement(
        "th",
        "",
        libelleGrandeur(serie.grandeur, serie.unite)
      );
      entete.scope = "col";
      ligneEntete.appendChild(entete);
    });

    thead.appendChild(ligneEntete);
    table.appendChild(thead);

    const tbody = creerElement("tbody");

    if (!abscisse.length) {
      const ligne = creerElement("tr");
      const cellule = creerElement(
        "td",
        "tableau-vide",
        "Aucune mesure chargée."
      );
      cellule.colSpan = series.length + 1;
      ligne.appendChild(cellule);
      tbody.appendChild(ligne);
      table.appendChild(tbody);
      return;
    }

    const fragment = document.createDocumentFragment();

    abscisse.forEach(function (x, position) {
      const ligne = creerElement("tr");
      ligne.appendChild(creerElement(
        "td",
        "",
        formatNombre(x, precision)
      ));
      series.forEach(function (serie, indice) {
        const valeurs = (mesures.valeurs || [])[indice] || [];
        ligne.appendChild(creerElement(
          "td",
          "",
          formatNombre(valeurs[position], precision)
        ));
      });
      fragment.appendChild(ligne);
    });

    tbody.appendChild(fragment);
    table.appendChild(tbody);
  }

  function remplirDonnees(config, mesures) {
    const abscisse = mesures.abscisse || [];
    const series = config.series || [];
    const nombreApercu = Math.min(10, abscisse.length);
    const origine = vue.configOrigine || config;

    $("#json-configuration").textContent = JSON.stringify(origine, null, 2);

    const apercu = {
      nombre_points: abscisse.length,
      abscisse: abscisse.slice(0, nombreApercu),
      series: series.map(function (serie, indice) {
        return {
          nom: libelleGrandeur(serie.grandeur, serie.unite),
          valeurs: ((mesures.valeurs || [])[indice] || [])
            .slice(0, nombreApercu)
        };
      })
    };

    $("#json-mesures").textContent = JSON.stringify(apercu, null, 2);
    $("#note-mesures").textContent = abscisse.length
      ? "Aperçu des " + nombreApercu + " premiers points sur "
        + abscisse.length + "."
      : "Aucune mesure chargée : la configuration est prête pour "
        + "l'acquisition.";
  }

  /* --- Onglets --------------------------------------------------------- */

  function ongletsVisibles() {
    return Array.prototype.slice.call(
      document.querySelectorAll('[role="tab"]')
    ).filter(function (onglet) {
      return !onglet.hidden;
    });
  }

  function activerOnglet(onglet, donnerFocus) {
    if (!onglet) {
      return;
    }
    const onglets = Array.prototype.slice.call(
      document.querySelectorAll('[role="tab"]')
    );
    const panneaux = Array.prototype.slice.call(
      document.querySelectorAll('[role="tabpanel"]')
    );

    onglets.forEach(function (autre) {
      const actif = autre === onglet;
      autre.setAttribute("aria-selected", actif ? "true" : "false");
      autre.tabIndex = actif ? 0 : -1;
    });

    panneaux.forEach(function (panneau) {
      panneau.hidden = panneau.id
        !== onglet.getAttribute("aria-controls");
    });

    if (donnerFocus) {
      onglet.focus();
    }

    if (onglet.id === "onglet-graphique" && vue.graphique) {
      window.requestAnimationFrame(function () {
        if (vue.graphique) {
          vue.graphique.resize();
        }
      });
    }
  }

  function ajusterOngletsSelonMode() {
    const commande = vue.config.mode === "commande";
    const ongletGraphique = $("#onglet-graphique");
    const ongletTableau = $("#onglet-tableau");
    const ongletTuiles = $("#onglet-tuiles");

    [ongletGraphique, ongletTableau].forEach(function (onglet) {
      if (onglet) {
        onglet.hidden = commande;
      }
    });
    if (ongletTuiles) {
      ongletTuiles.hidden = !commande;
    }

    if (commande) {
      activerOnglet(ongletTuiles || $("#onglet-donnees"), false);
      return;
    }

    const actif = $('[role="tab"][aria-selected="true"]');
    if (!actif || actif.hidden) {
      activerOnglet(ongletGraphique, false);
    }
  }

  function initialiserTuiles() {
    const grille = $("#tuiles-grille");
    if (grille) {
      grille.addEventListener("click", function (evenement) {
        const bouton = evenement.target.closest
          ? evenement.target.closest("[data-action]")
          : null;
        if (!bouton) {
          return;
        }
        const carte = bouton.closest("[data-tuile-id]");
        if (!carte) {
          return;
        }
        const action = bouton.dataset.action;
        if (action === "supprimer-tuile") {
          supprimerTuile(carte.dataset.tuileId);
          return;
        }
        if (action === "effacer-graphe") {
          const tuile = vue.tuiles.filter(function (element) {
            return element.id === carte.dataset.tuileId;
          })[0];
          if (tuile && viderHistoriqueCle(tuile.cle)) {
            annoncer("Graphique « " + tuile.titre + " » effacé.");
          }
        }
      });
    }
  }

  function initialiserActionsGraphes() {
    const bouton = $("#btn-effacer-graphes");
    if (!bouton) {
      return;
    }
    bouton.addEventListener("click", function () {
      if (viderTousHistoriquesGraphes()) {
        annoncer("Tous les graphes ont été effacés.");
      }
    });
  }

  function initialiserOnglets() {
    Array.prototype.forEach.call(
      document.querySelectorAll('[role="tab"]'),
      function (onglet) {
        onglet.addEventListener("click", function () {
          activerOnglet(onglet, false);
        });

        onglet.addEventListener("keydown", function (evenement) {
          const onglets = ongletsVisibles();
          const indice = onglets.indexOf(onglet);
          let cible = null;

          if (indice === -1) {
            return;
          }
          if (evenement.key === "ArrowRight") {
            cible = onglets[(indice + 1) % onglets.length];
          } else if (evenement.key === "ArrowLeft") {
            cible = onglets[
              (indice - 1 + onglets.length) % onglets.length
            ];
          } else if (evenement.key === "Home") {
            cible = onglets[0];
          } else if (evenement.key === "End") {
            cible = onglets[onglets.length - 1];
          }

          if (cible) {
            evenement.preventDefault();
            activerOnglet(cible, true);
          }
        });
      }
    );
  }

  /* --- Copie de la configuration --------------------------------------- */

  function initialiserCopie() {
    const bouton = $("#btn-copier");
    const statut = $("#statut-copie");
    let minuterie = null;

    function afficherStatut(texteStatut) {
      statut.textContent = texteStatut;
      if (minuterie) {
        window.clearTimeout(minuterie);
      }
      minuterie = window.setTimeout(function () {
        statut.textContent = "";
      }, 2500);
    }

    bouton.addEventListener("click", async function () {
      const config = vue.configOrigine || vue.config;
      if (!config) {
        return;
      }
      const contenu = JSON.stringify(config, null, 2);
      try {
        await navigator.clipboard.writeText(contenu);
        afficherStatut("Copié");
      } catch (erreur) {
        const pre = $("#json-configuration");
        const selection = window.getSelection();
        const plage = document.createRange();
        plage.selectNodeContents(pre);
        selection.removeAllRanges();
        selection.addRange(plage);
        afficherStatut("Sélectionné : Ctrl+C");
      }
    });
  }

  /* --- Copie des mesures ------------------------------------------------ */

  function valeurPython(valeur) {
    if (valeur === null || valeur === undefined || valeur === "") {
      return "None";
    }
    const nombre = Number(valeur);
    return isFinite(nombre) ? String(nombre) : "None";
  }

  function nomTableauPython(nom, majuscules) {
    const valeur = texte(nom, "x");
    return majuscules ? valeur.toUpperCase() : valeur;
  }

  function tableauPython(nom, valeurs, nbCar) {
    const morceaux = (valeurs || []).map(valeurPython);
    if (!morceaux.length) {
      return nom + " = []";
    }

    const debut = nom + " = [";
    const lignes = [];
    let ligne = debut;
    morceaux.forEach(function (morceau, indice) {
      const fin = indice < morceaux.length - 1 ? ", " : "";
      const ajout = morceau + fin;
      if (ligne !== debut && ligne.length + ajout.length > nbCar) {
        lignes.push(ligne.replace(/\s+$/, ""));
        ligne = "    " + ajout;
      } else {
        ligne += ajout;
      }
    });
    lignes.push(ligne + "]");
    return lignes.join("\n");
  }

  function construireTextePython(config, mesures) {
    const abscisse = mesures.abscisse || [];
    const valeurs = mesures.valeurs || [];
    const nbCar = Math.max(20, parseInt(config.car_par_ligne, 10) || 70);
    const majuscules = Boolean(config.tableau_masjuscule);
    const nomX = config.mode === "temporel"
      ? (majuscules ? "T" : "t")
      : nomTableauPython(config.axes.x_grandeur, majuscules);
    const blocs = [tableauPython(nomX, abscisse, nbCar)];

    (config.series || []).forEach(function (serie, indice) {
      blocs.push(tableauPython(
        nomTableauPython(serie.grandeur, majuscules),
        valeurs[indice] || [],
        nbCar
      ));
    });
    return blocs.join("\n");
  }

  function valeurTableur(valeur) {
    if (valeur === null || valeur === undefined || valeur === "") {
      return "";
    }
    const nombre = Number(valeur);
    return isFinite(nombre) ? String(nombre) : "";
  }

  function construireTexteTableur(config, mesures) {
    const abscisse = mesures.abscisse || [];
    const valeurs = mesures.valeurs || [];
    const series = config.series || [];
    const entetes = [config.mode === "temporel"
      ? "t"
      : texte(config.axes.x_grandeur, "x")];
    const unites = [texte(config.axes.x_unite)];

    series.forEach(function (serie) {
      entetes.push(texte(serie.grandeur));
      unites.push(texte(serie.unite));
    });

    const lignes = [
      "Mesures Arduino",
      entetes.join("\t"),
      unites.join("\t")
    ];
    for (let indice = 0; indice < abscisse.length; indice += 1) {
      const cellules = [valeurTableur(abscisse[indice])];
      series.forEach(function (serie, position) {
        cellules.push(valeurTableur((valeurs[position] || [])[indice]));
      });
      lignes.push(cellules.join("\t"));
    }
    return lignes.join("\n") + "\n";
  }

  function identifiantPython(base, secours) {
    let valeur = texte(base, secours || "serie");
    if (typeof valeur.normalize === "function") {
      valeur = valeur.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    valeur = valeur
      .replace(/[^A-Za-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!valeur) {
      valeur = texte(secours, "serie");
    }
    if (/^[0-9]/.test(valeur)) {
      valeur = "v_" + valeur;
    }
    return valeur;
  }

  function nomColonneUnique(candidat, secours, utilises) {
    if (!utilises[candidat]) {
      utilises[candidat] = true;
      return candidat;
    }
    const base = candidat + "_" + (texte(secours, "serie"));
    let nom = base;
    let suffixe = 2;
    while (utilises[nom]) {
      nom = base + "_" + suffixe;
      suffixe += 1;
    }
    utilises[nom] = true;
    return nom;
  }

  function nomsColonnesGraphes(graphes, python, majuscules) {
    const plusieurs = graphes.length > 1;
    const utilises = Object.create(null);
    const temps = graphes.map(function (graphe, indice) {
      let nom = plusieurs ? "t" + (indice + 1) : "t";
      if (majuscules) {
        nom = nom.toUpperCase();
      }
      utilises[nom] = true;
      return nom;
    });
    const bases = graphes.map(function (graphe) {
      const grandeur = texte(graphe.tuile.grandeur)
        || texte(graphe.tuile.titre)
        || graphe.cle
        || "serie";
      let base = python
        ? identifiantPython(grandeur, identifiantPython(graphe.cle, "serie"))
        : grandeur;
      if (majuscules && python) {
        base = base.toUpperCase();
      }
      return base;
    });
    const occurrences = Object.create(null);
    bases.forEach(function (base) {
      occurrences[base] = (occurrences[base] || 0) + 1;
    });
    const rangs = Object.create(null);
    const valeurs = bases.map(function (base, indice) {
      let candidat = base;
      if (occurrences[base] > 1) {
        rangs[base] = (rangs[base] || 0) + 1;
        candidat = base + rangs[base];
      }
      const secoursBrut = texte(graphes[indice].cle, "serie");
      const secours = python
        ? identifiantPython(secoursBrut, "serie")
        : secoursBrut;
      return nomColonneUnique(candidat, secours, utilises);
    });
    return { temps: temps, valeurs: valeurs };
  }

  function construireTextePythonGraphes(config, graphes) {
    const noms = nomsColonnesGraphes(
      graphes,
      true,
      Boolean(config.tableau_masjuscule)
    );
    const nbCar = Math.max(20, parseInt(config.car_par_ligne, 10) || 70);
    const blocs = [];
    graphes.forEach(function (graphe, indice) {
      blocs.push(tableauPython(
        noms.temps[indice],
        graphe.points.map(function (point) {
          return point.x;
        }),
        nbCar
      ));
      blocs.push(tableauPython(
        noms.valeurs[indice],
        graphe.points.map(function (point) {
          return point.y;
        }),
        nbCar
      ));
    });
    return blocs.join("\n");
  }

  function construireTexteTableurGraphes(graphes) {
    const noms = nomsColonnesGraphes(graphes, false, false);
    const entetes = [];
    const unites = [];
    let maximum = 0;
    graphes.forEach(function (graphe, indice) {
      entetes.push(noms.temps[indice], noms.valeurs[indice]);
      unites.push("s", texte(graphe.tuile.unite));
      maximum = Math.max(maximum, graphe.points.length);
    });
    const lignes = [
      "Mesures Arduino",
      entetes.join("\t"),
      unites.join("\t")
    ];
    for (let indice = 0; indice < maximum; indice += 1) {
      const cellules = [];
      graphes.forEach(function (graphe) {
        const point = graphe.points[indice];
        cellules.push(point ? valeurTableur(point.x) : "");
        cellules.push(point ? valeurTableur(point.y) : "");
      });
      while (cellules.length && cellules[cellules.length - 1] === "") {
        cellules.pop();
      }
      lignes.push(cellules.join("\t"));
    }
    return lignes.join("\n") + "\n";
  }

  async function copierTexte(texteCopie) {
    try {
      if (navigator.clipboard
          && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(texteCopie);
        return true;
      }
    } catch (erreur) {
      /* Repli ci-dessous : certains contextes refusent l'API Clipboard. */
    }

    const zone = creerElement("textarea", "zone-copie");
    zone.value = texteCopie;
    zone.setAttribute("readonly", "");
    zone.setAttribute("aria-hidden", "true");
    zone.tabIndex = -1;
    document.body.appendChild(zone);
    zone.select();
    let reussi = false;
    try {
      reussi = document.execCommand("copy");
    } catch (erreur) {
      reussi = false;
    }
    document.body.removeChild(zone);
    return reussi;
  }

  function signalerCopieMesures(bouton, message) {
    const libelle = bouton.getAttribute("data-libelle")
      || bouton.textContent.trim();
    bouton.setAttribute("data-libelle", libelle);
    bouton.textContent = message;
    window.setTimeout(function () {
      bouton.textContent = libelle;
    }, 2500);
  }

  function rafraichirCopieMesures() {
    const groupe = $("#actions-copie");
    const separateur = $("#separateur-copie");
    if (!groupe) {
      return;
    }

    const config = vue.config;
    const mesures = vue.mesures || {};
    const commande = Boolean(config) && config.mode === "commande";
    const points = (mesures.abscisse || []).length;
    const graphes = commande ? graphesExportables() : [];
    const visible = Boolean(config)
      && (!commande || tuilesGraphe().length > 0);
    const pret = commande ? graphes.length > 0 : points > 0;
    const titres = {
      "btn-copier-python": commande
        ? "Copier les données des graphes sous forme de listes Python"
        : "Copier les mesures sous forme de listes Python",
      "btn-copier-tableur": commande
        ? "Copier les données des graphes au format tableur (Regressi)"
        : "Copier les mesures au format tableur (Regressi)"
    };

    groupe.hidden = !visible;
    if (separateur) {
      separateur.hidden = !visible;
    }
    Array.prototype.forEach.call(
      groupe.querySelectorAll("button"),
      function (bouton) {
        bouton.disabled = !visible || !pret;
        if (bouton.id && titres[bouton.id]) {
          bouton.title = titres[bouton.id];
        }
      }
    );
  }

  function rafraichirEffacementGraphes() {
    const groupe = $("#actions-graphes");
    const bouton = $("#btn-effacer-graphes");
    if (!groupe || !bouton) {
      return;
    }
    const commande = Boolean(vue.config) && vue.config.mode === "commande";
    const visible = commande && tuilesGraphe().length > 0;
    groupe.hidden = !visible;
    bouton.disabled = !visible || graphesExportables().length === 0;
  }

  function rafraichirActionsGraphes() {
    rafraichirCopieMesures();
    rafraichirEffacementGraphes();
  }

  function rafraichirSuppressionPoint() {
    const groupe = $("#actions-suppression");
    const bouton = $("#btn-supprimer-point");
    if (!groupe || !bouton) {
      return;
    }

    const config = vue.config;
    const mesures = vue.mesures || {};
    const points = (mesures.abscisse || []).length;
    const visible = Boolean(config) && config.mode === "point";

    groupe.hidden = !visible;
    bouton.disabled = !visible || points === 0;
  }

  function initialiserCopieMesures() {
    [
      ["#btn-copier-python", "python", "Python"],
      ["#btn-copier-tableur", "tableur", "tableur"]
    ].forEach(function (definition) {
      const bouton = $(definition[0]);
      if (!bouton) {
        return;
      }
      bouton.addEventListener("click", async function () {
        const config = vue.config;
        if (!config) {
          return;
        }

        const commande = config.mode === "commande";
        let contenu = "";
        let message = "";
        if (commande) {
          const graphes = graphesExportables();
          if (!graphes.length) {
            annoncer("Aucune donnée de graphe à copier.");
            return;
          }
          contenu = definition[1] === "tableur"
            ? construireTexteTableurGraphes(graphes)
            : construireTextePythonGraphes(config, graphes);
          message = "Données des graphes copiées au format "
            + definition[2] + ".";
        } else {
          if (!vue.mesures) {
            return;
          }
          if (!(vue.mesures.abscisse || []).length) {
            annoncer("Aucune mesure à copier.");
            return;
          }
          contenu = definition[1] === "tableur"
            ? construireTexteTableur(config, vue.mesures)
            : construireTextePython(config, vue.mesures);
          message = "Mesures copiées au format " + definition[2] + ".";
        }

        const reussi = await copierTexte(contenu);
        if (reussi) {
          signalerCopieMesures(bouton, "Copié !");
          annoncer(message);
        } else {
          signalerCopieMesures(bouton, "Copie impossible");
          annoncer("Copie impossible : le navigateur a refusé l'accès "
            + "au presse-papier.");
        }
      });
    });
  }

  /* --- Thèmes ---------------------------------------------------------- */

  function recolorerGraphique(graphique) {
    if (!graphique) {
      return;
    }
    const texteAxe = jeton("--graphique-texte");
    const grille = jeton("--graphique-grille");
    const texteLegende = jeton("--graphique-legende");
    const options = graphique.options;

    options.scales.x.ticks.color = texteAxe;
    options.scales.x.title.color = texteAxe;
    options.scales.x.grid.color = grille;
    options.scales.y.ticks.color = texteAxe;
    options.scales.y.title.color = texteAxe;
    options.scales.y.grid.color = grille;
    options.plugins.legend.labels.color = texteLegende;
  }

  function ajusterLegende(graphique) {
    if (!graphique) {
      return;
    }
    const position = window.innerWidth < 560 ? "bottom" : "right";
    if (graphique.options.plugins.legend.position !== position) {
      graphique.options.plugins.legend.position = position;
      graphique.update("none");
    }
  }

  function appliquerTheme(nom, memoriser) {
    const theme = THEMES.indexOf(nom) === -1 ? "clair" : nom;
    document.documentElement.setAttribute("data-theme", theme);

    if (memoriser) {
      try {
        window.localStorage.setItem("ws-theme", theme);
      } catch (erreur) {
        /* Stockage indisponible : le thème reste actif pour la session. */
      }
    }

    Array.prototype.forEach.call(
      document.querySelectorAll("[data-theme-cible]"),
      function (bouton) {
        bouton.setAttribute(
          "aria-pressed",
          bouton.getAttribute("data-theme-cible") === theme
            ? "true"
            : "false"
        );
      }
    );

    if (vue.graphique) {
      recolorerGraphique(vue.graphique);
      vue.graphique.update("none");
    }
    Object.keys(vue.graphiquesTuiles).forEach(function (id) {
      const graphique = vue.graphiquesTuiles[id];
      if (graphique) {
        recolorerGraphique(graphique);
        graphique.update("none");
      }
    });
  }

  function initialiserThemes() {
    Array.prototype.forEach.call(
      document.querySelectorAll("[data-theme-cible]"),
      function (bouton) {
        bouton.addEventListener("click", function () {
          const theme = bouton.getAttribute("data-theme-cible");
          appliquerTheme(theme, true);
          annoncer(
            "Thème « " + bouton.textContent.trim() + " » appliqué."
          );
        });
      }
    );

    appliquerTheme(
      document.documentElement.getAttribute("data-theme") || "clair",
      false
    );
  }

  /* --- Liaison série (Web Serial) -------------------------------------- */

  /* Un objet window.INTERFACE_SERIAL peut remplacer navigator.serial pour
     les tests automatisés, sans matériel. Une valeur null simule son
     absence. */
  function apiWebSerial() {
    if (Object.prototype.hasOwnProperty.call(window, "INTERFACE_SERIAL")) {
      return window.INTERFACE_SERIAL || null;
    }
    return (typeof navigator !== "undefined" && navigator.serial) || null;
  }

  function webSerialDisponible() {
    return Boolean(apiWebSerial());
  }

  function messageErreurSerie(erreur) {
    if (!erreur) {
      return "erreur inconnue";
    }
    if (erreur.name === "NotFoundError") {
      return "aucun port sélectionné";
    }
    if (erreur.name === "SecurityError") {
      return "accès au port refusé";
    }
    if (erreur.name === "InvalidStateError") {
      return "port déjà ouvert dans une autre application";
    }
    if (erreur.name === "NetworkError") {
      return "port déconnecté";
    }
    return erreur.message || erreur.name || String(erreur);
  }

  function viderAbscisse() {
    const champ = $("#valeur-abscisse");
    if (champ) {
      champ.value = "";
    }
  }

  function abscisseSaisie() {
    const champ = $("#valeur-abscisse");
    if (!champ) {
      return null;
    }
    const brut = String(champ.value || "").trim();
    if (!brut) {
      return null;
    }
    return nombreSerie(brut);
  }

  function annulerAttentePoint() {
    attentePoint = false;
    abscisseEnCours = null;
    if (minuteriePoint) {
      window.clearTimeout(minuteriePoint);
      minuteriePoint = null;
    }
  }

  function armerAttentePoint() {
    attentePoint = true;
    if (minuteriePoint) {
      window.clearTimeout(minuteriePoint);
    }
    minuteriePoint = window.setTimeout(function () {
      minuteriePoint = null;
      if (!attentePoint) {
        return;
      }
      attentePoint = false;
      abscisseEnCours = null;
      rafraichirConnexion();
      annoncer("Aucune réponse de l'Arduino : mesure abandonnée.");
    }, 5000);
  }

  function marquerMesuresSerie() {
    if (vue.etiquetteBarre !== "Mesures série") {
      vue.etiquetteBarre = "Mesures série";
    }
    if (vue.badgeSource === "Démonstration" || vue.badgeSource === "Démo") {
      vue.badgeSource = "Série";
      const badge = $("#badge-source");
      if (badge) {
        badge.textContent = "Série";
        badge.removeAttribute("title");
      }
    }
    if (!vue.nomFichier) {
      vue.sousTitre = "Mesures acquises par liaison série";
      const sousTitre = $("#texte-sous-titre");
      if (sousTitre) {
        sousTitre.textContent = vue.sousTitre;
      }
    }
  }

  function afficherReponse(contenu, estErreur) {
    const bloc = $("#bloc-reponse");
    const zone = $("#reponse-serie");
    if (!bloc || !zone) {
      return;
    }
    reponseSerie = contenu || "";
    zone.textContent = reponseSerie || "—";
    bloc.classList.toggle(
      "est-erreur",
      Boolean(estErreur) || /non reconnue|erreur/i.test(reponseSerie)
    );
  }

  function reinitialiserValeursTuiles() {
    vue.valeurs = {};
    vue.historiques = {};
  }

  function rafraichirTuilesTempsReel() {
    if (!vue.config || vue.config.mode !== "commande") {
      return;
    }
    vue.tuiles.forEach(function (tuile) {
      rafraichirTuile(tuile);
    });
  }

  function reinitialiserSuiviSerie() {
    acquisition = null;
    commandePeriodique = null;
    reinitialiserValeursTuiles();
    annulerAttentePoint();
    tamponSerie = "";
    derniereMajComplete = 0;
    if (minuterieComplete) {
      window.clearTimeout(minuterieComplete);
      minuterieComplete = null;
    }
    afficherReponse("");
  }

  /* --- Mise à jour incrémentale des mesures ---------------------------- */

  function majGraphique() {
    if (!vue.graphique || !vue.mesures || !vue.config) {
      return;
    }
    const abscisse = vue.mesures.abscisse || [];
    const jeux = vue.graphique.data.datasets || [];
    (vue.config.series || []).forEach(function (serie, indice) {
      const jeu = jeux[indice];
      if (!jeu) {
        return;
      }
      const valeurs = (vue.mesures.valeurs || [])[indice] || [];
      jeu.data = abscisse.map(function (x, position) {
        return { x: x, y: valeurs[position] };
      });
    });
    vue.graphique.update("none");
  }

  function mettreAJourMessageGraphique() {
    const message = $("#message-graphique");
    if (!message) {
      return;
    }
    if (!vue.config || vue.config.mode === "commande") {
      message.hidden = true;
      return;
    }
    const points = ((vue.mesures || {}).abscisse || []).length;
    if (points > 0) {
      message.hidden = true;
      return;
    }
    message.hidden = false;
    message.textContent = acquisition
      ? "Acquisition en cours…"
      : "Aucune mesure chargée : la configuration est prête pour "
        + "l'acquisition.";
  }

  function majTableauEtDonnees() {
    if (!vue.config || !vue.mesures) {
      return;
    }
    remplirTableau(vue.config, vue.mesures, vue.precision);
    remplirDonnees(vue.config, vue.mesures);
    mettreAJourBarreEtat();
    mettreAJourMessageGraphique();
    rafraichirCopieMesures();
    rafraichirSuppressionPoint();
  }

  function signalerNouvelleMesure() {
    if (majPlanifiee) {
      return;
    }
    majPlanifiee = true;
    window.requestAnimationFrame(function () {
      majPlanifiee = false;
      majGraphique();
      const maintenant = Date.now();
      const ecoule = maintenant - derniereMajComplete;
      if (ecoule >= 250) {
        if (minuterieComplete) {
          window.clearTimeout(minuterieComplete);
          minuterieComplete = null;
        }
        derniereMajComplete = maintenant;
        majTableauEtDonnees();
      } else if (!minuterieComplete) {
        minuterieComplete = window.setTimeout(function () {
          minuterieComplete = null;
          derniereMajComplete = Date.now();
          majTableauEtDonnees();
        }, 250 - ecoule);
      }
    });
  }

  function ajouterPoint(abscisse, valeurs) {
    if (!vue.mesures) {
      return;
    }
    marquerMesuresSerie();
    if (!Array.isArray(vue.mesures.abscisse)) {
      vue.mesures.abscisse = [];
    }
    if (!Array.isArray(vue.mesures.valeurs)) {
      vue.mesures.valeurs = [];
    }
    vue.mesures.abscisse.push(abscisse);
    (vue.config.series || []).forEach(function (serie, indice) {
      if (!Array.isArray(vue.mesures.valeurs[indice])) {
        vue.mesures.valeurs[indice] = [];
      }
      vue.mesures.valeurs[indice].push(nombreSerie(valeurs[indice]));
    });
    signalerNouvelleMesure();
  }

  function supprimerDernierPoint() {
    if (!vue.config || vue.config.mode !== "point" || !vue.mesures) {
      return;
    }
    const abscisse = vue.mesures.abscisse;
    if (!Array.isArray(abscisse) || abscisse.length === 0) {
      annoncer("Aucun point à supprimer.");
      return;
    }
    abscisse.pop();
    (vue.mesures.valeurs || []).forEach(function (valeurs) {
      if (Array.isArray(valeurs)) {
        valeurs.pop();
      }
    });
    majGraphique();
    majTableauEtDonnees();
    annoncer("Dernier point supprimé.");
  }

  function demarrerAcquisition(commande) {
    vue.mesures = {
      abscisse: [],
      valeurs: (vue.config.series || []).map(function () {
        return [];
      })
    };
    acquisition = { commande: commande, points: 0 };
    annulerAttentePoint();
    derniereMajComplete = 0;
    if (minuterieComplete) {
      window.clearTimeout(minuterieComplete);
      minuterieComplete = null;
    }
    majGraphique();
    majTableauEtDonnees();
    rafraichirConnexion();
  }

  function terminerAcquisition() {
    if (!acquisition) {
      return;
    }
    const nombre = acquisition.points;
    acquisition = null;
    annulerAttentePoint();
    derniereMajComplete = 0;
    if (minuterieComplete) {
      window.clearTimeout(minuterieComplete);
      minuterieComplete = null;
    }
    majGraphique();
    majTableauEtDonnees();
    rafraichirConnexion();
    annoncer(nombre
      ? "Acquisition terminée : " + nombre
        + (nombre > 1 ? " points." : " point.")
      : "Acquisition terminée sans mesure.");
  }

  /* --- Lecture des lignes série ---------------------------------------- */

  function traiterLigneCommande(ligne) {
    if (ligne === "end") {
      const active = commandePeriodique !== null;
      commandePeriodique = null;
      majBoutonsCommandes();
      afficherReponse(ligne);
      annoncer(active
        ? "Acquisition périodique terminée."
        : "Réponse Arduino : end");
      return;
    }

    if (ligne === "parametre recu" || ligne === "parametre invalide") {
      const invalide = ligne === "parametre invalide";
      afficherReponse(ligne, invalide);
      annoncer(invalide ? "Paramètre invalide." : "Paramètre reçu.");
      return;
    }

    const correspondance = MOTIF_CLE.exec(ligne);
    if (correspondance) {
      const cle = correspondance[1];
      const valeur = correspondance[2].trim();
      if (cleConnue(cle)) {
        enregistrerValeurCle(cle, valeur);
        afficherReponse(ligne);
        annoncer("Valeur reçue : " + cle + " = " + (valeur || "—"));
        return;
      }
    }

    afficherReponse(ligne);
    annoncer("Réponse Arduino : " + ligne);
  }

  function traiterLigne(ligne) {
    const config = vue.config;
    if (!config) {
      return;
    }

    if (config.mode === "commande") {
      traiterLigneCommande(ligne);
      return;
    }

    if (ligne === "end") {
      if (acquisition) {
        terminerAcquisition();
      }
      return;
    }

    const morceaux = ligne.split(",");

    if (config.mode === "point") {
      if (!attentePoint) {
        return;
      }
      let abscisse;
      let valeurs;
      if (config.abscisse_is_saisie) {
        abscisse = abscisseEnCours;
        if (abscisse === null || abscisse === undefined) {
          abscisse = abscisseSaisie();
        }
        valeurs = morceaux;
      } else {
        abscisse = nombreSerie(morceaux[0]);
        valeurs = morceaux.slice(1);
      }
      annulerAttentePoint();
      if (abscisse === null || abscisse === undefined
          || !isFinite(abscisse)) {
        annoncer("Réponse série inattendue : " + ligne);
        rafraichirConnexion();
        return;
      }
      ajouterPoint(abscisse, valeurs);
      rafraichirConnexion();
      annoncer("Point ajouté.");
      return;
    }

    if (!acquisition) {
      return;
    }
    const abscisse = nombreSerie(morceaux[0]);
    if (abscisse === null) {
      annoncer("Ligne ignorée : " + ligne);
      return;
    }
    ajouterPoint(abscisse, morceaux.slice(1));
    acquisition.points += 1;
  }

  function consommerLignes(tampon) {
    let position = tampon.indexOf("\n");
    while (position !== -1) {
      const ligne = tampon.slice(0, position).replace(/\r$/, "");
      tampon = tampon.slice(position + 1);
      if (ligne.trim()) {
        traiterLigne(ligne.trim());
      }
      position = tampon.indexOf("\n");
    }
    if (tampon.length > 8192) {
      tampon = "";
    }
    return tampon;
  }

  async function boucleLecture(port) {
    const decodeur = new TextDecoder();
    let perdu = false;

    while (!arretLecture && port.readable) {
      const lecteur = port.readable.getReader();
      lecteurSerie = lecteur;
      try {
        while (!arretLecture) {
          const resultat = await lecteur.read();
          if (resultat.done) {
            perdu = true;
            break;
          }
          if (resultat.value) {
            tamponSerie += decodeur.decode(resultat.value, { stream: true });
            tamponSerie = consommerLignes(tamponSerie);
          }
        }
      } catch (erreur) {
        if (!arretLecture) {
          perdu = true;
          erreurSerie = messageErreurSerie(erreur);
        }
      } finally {
        try {
          lecteur.releaseLock();
        } catch (erreur) {
          /* Le verrou a déjà été libéré. */
        }
        if (lecteurSerie === lecteur) {
          lecteurSerie = null;
        }
      }
      if (perdu) {
        break;
      }
    }

    if (!arretLecture && port === portSerie) {
      arretLecture = true;
      connecte = false;
      acquisition = null;
      commandePeriodique = null;
      reinitialiserValeursTuiles();
      rafraichirTuilesTempsReel();
      annulerAttentePoint();
      const portPerdu = portSerie;
      portSerie = null;
      if (!erreurSerie) {
        erreurSerie = "le port série a été fermé";
      }
      if (portPerdu) {
        try {
          await portPerdu.close();
        } catch (erreur) {
          /* Port déjà fermé par le système. */
        }
      }
      rafraichirConnexion();
      annoncer("Port série perdu : " + erreurSerie + ".");
    }
  }

  /* --- Connexion, déconnexion et envoi de commandes -------------------- */

  async function connecter() {
    const api = apiWebSerial();
    if (!api) {
      annoncer("Web Serial n'est pas disponible dans ce navigateur.");
      rafraichirConnexion();
      return;
    }
    if (connexionEnCours || connecte) {
      return;
    }

    connexionEnCours = true;
    erreurSerie = "";
    rafraichirConnexion();

    let port = null;
    try {
      port = await api.requestPort();
      if (!port) {
        throw new Error("aucun port série retourné");
      }
      await port.open({ baudRate: BAUD_RATE });
      portSerie = port;
      connecte = true;
      arretLecture = false;
      tamponSerie = "";
      reinitialiserSuiviSerie();
      rafraichirTuilesTempsReel();
      boucleSerie = boucleLecture(port).catch(function () {
        /* Les erreurs de lecture sont déjà signalées à l'utilisateur. */
      });
      annoncer("Port série connecté (" + BAUD_RATE + " bauds).");
    } catch (erreur) {
      if (port && port.readable) {
        try {
          await port.close();
        } catch (erreurFermeture) {
          /* Le port n'a pas pu être ouvert complètement. */
        }
      }
      portSerie = null;
      connecte = false;
      if (erreur && erreur.name === "NotFoundError") {
        erreurSerie = "";
        annoncer("Aucun port série sélectionné.");
      } else {
        erreurSerie = messageErreurSerie(erreur);
        annoncer("Connexion impossible : " + erreurSerie + ".");
      }
    } finally {
      connexionEnCours = false;
      rafraichirConnexion();
    }
  }

  async function deconnecter() {
    if (!portSerie) {
      connecte = false;
      rafraichirConnexion();
      return;
    }

    connexionEnCours = true;
    arretLecture = true;
    acquisition = null;
    commandePeriodique = null;
    reinitialiserValeursTuiles();
    rafraichirTuilesTempsReel();
    annulerAttentePoint();
    rafraichirConnexion();

    if (lecteurSerie) {
      try {
        await lecteurSerie.cancel();
      } catch (erreur) {
        /* Lecteur déjà arrêté. */
      }
    }
    if (boucleSerie) {
      try {
        await boucleSerie;
      } catch (erreur) {
        /* Erreur déjà signalée. */
      }
    }
    boucleSerie = null;

    const port = portSerie;
    portSerie = null;
    connecte = false;
    if (port) {
      try {
        await port.close();
      } catch (erreur) {
        /* Port déjà fermé. */
      }
    }
    tamponSerie = "";
    erreurSerie = "";
    afficherReponse("");
    connexionEnCours = false;
    rafraichirConnexion();
    annoncer("Port série déconnecté.");
  }

  function envoyer(commande) {
    const envoi = envoiEnCours.catch(function () {
      /* L'échec précédent ne bloque pas les envois suivants. */
    }).then(function () {
      if (!portSerie || !portSerie.writable) {
        throw new Error("le port série n'est plus disponible");
      }
      const encodeur = new TextEncoder();
      const writer = portSerie.writable.getWriter();
      return writer.write(encodeur.encode(commande)).finally(function () {
        try {
          writer.releaseLock();
        } catch (erreur) {
          /* Verrou déjà libéré. */
        }
      });
    });
    envoiEnCours = envoi.catch(function () {
      /* Échec traité par l'appelant. */
    });
    return envoi;
  }

  function majBoutonsCommandes() {
    Array.prototype.forEach.call(
      document.querySelectorAll("#actions-commandes .bouton-commande"),
      function (bouton) {
        const indice = parseInt(
          bouton.getAttribute("data-commande-index"),
          10
        );
        const commande = vue.config && vue.config.commandes
          ? vue.config.commandes[indice]
          : null;
        if (!commande || commande.mode !== "periodique") {
          return;
        }
        const active = commandePeriodique === commande;
        bouton.textContent = active
          ? "Arrêter"
          : (commande.texte_bouton || "Commande");
        bouton.setAttribute("aria-pressed", active ? "true" : "false");
        bouton.classList.toggle("est-active", active);
        bouton.title = active
          ? "Arrêter la commande périodique (« " + commande.arduino + " »)."
          : "Code Arduino : " + commande.arduino + " · périodique";
      }
    );
  }

  function demarrerCommandePeriodique(commande) {
    const code = String(commande.arduino || "").trim();
    const precedente = commandePeriodique;
    commandePeriodique = commande;
    majBoutonsCommandes();
    afficherReponse("Commande envoyée, en attente de réponse…");
    const envoi = precedente
      ? envoyer("stop").then(function () {
        return envoyer(code);
      })
      : envoyer(code);
    envoi.then(function () {
      if (commandePeriodique === commande) {
        annoncer("Commande périodique active : « " + code + " ».");
      }
    }).catch(function (erreur) {
      if (commandePeriodique === commande) {
        commandePeriodique = null;
        majBoutonsCommandes();
      }
      erreurSerie = messageErreurSerie(erreur);
      annoncer("Envoi impossible : " + erreurSerie + ".");
      rafraichirConnexion();
    });
  }

  function arreterCommandePeriodique() {
    commandePeriodique = null;
    majBoutonsCommandes();
    afficherReponse("Arrêt demandé…");
    annoncer("Envoi de l'arrêt…");
    envoyer("stop").then(function () {
      annoncer("Commande d'arrêt envoyée : « stop ».");
    }).catch(function (erreur) {
      erreurSerie = messageErreurSerie(erreur);
      annoncer("Envoi impossible : " + erreurSerie + ".");
      rafraichirConnexion();
    });
  }

  function executerCommande(commande) {
    const code = String(commande.arduino || "").trim();
    const nom = commande.texte_bouton || code || "Commande";

    if (!code) {
      annoncer("Aucune commande Arduino n'est associée à « " + nom + " ».");
      return;
    }
    if (!connecte || !portSerie) {
      annoncer("Connectez d'abord un port série (" + BAUD_RATE + " bauds).");
      return;
    }
    if (!vue.config) {
      return;
    }

    if (vue.config.mode === "commande" && commande.mode === "periodique") {
      if (commandePeriodique === commande) {
        arreterCommandePeriodique();
      } else {
        demarrerCommandePeriodique(commande);
      }
      return;
    }

    const estPoint = vue.config.mode === "point";
    const estArret = code === "stop";
    if (estPoint && attentePoint && !estArret) {
      annoncer("Une mesure est déjà en attente de la réponse Arduino.");
      return;
    }

    if (vue.config.mode === "temporel" && code !== "stop") {
      demarrerAcquisition(code);
    } else if (estPoint && !estArret) {
      annulerAttentePoint();
      if (vue.config.abscisse_is_saisie) {
        abscisseEnCours = abscisseSaisie();
        if (abscisseEnCours === null) {
          annoncer("Saisissez une valeur d'abscisse avant de lancer "
            + "la mesure.");
          return;
        }
      }
    } else if (vue.config.mode === "commande") {
      afficherReponse("Commande envoyée, en attente de réponse…");
    }

    if (estPoint && !estArret) {
      armerAttentePoint();
      rafraichirConnexion();
    }

    envoyer(code).then(function () {
      if (estPoint && !estArret) {
        annoncer("Mesure envoyée, en attente de la réponse…");
      } else {
        annoncer("Commande envoyée : « " + code + " ».");
      }
    }).catch(function (erreur) {
      if (estPoint) {
        annulerAttentePoint();
      }
      if (!estArret && vue.config && vue.config.mode === "temporel") {
        acquisition = null;
        majTableauEtDonnees();
      }
      erreurSerie = messageErreurSerie(erreur);
      annoncer("Envoi impossible : " + erreurSerie + ".");
      rafraichirConnexion();
    });
  }

  /* --- Actions de l'en-tête -------------------------------------------- */

  function construireActions(config) {
    const conteneur = $("#actions-commandes");
    const entrees = (config.commandes || []).map(function (commande, indice) {
      return { commande: commande, indice: indice };
    }).filter(function (entree) {
      const parametre = entree.commande && entree.commande.parametre;
      return !(parametre && typeof parametre === "object"
        && !Array.isArray(parametre));
    });
    const aUnArret = entrees.some(function (entree) {
      return entree.commande.arduino === "stop";
    });
    if (config.mode === "temporel" && config.stop_possible && !aUnArret) {
      entrees.push({
        commande: { texte_bouton: "Arrêter", arduino: "stop" },
        indice: (config.commandes || []).length
      });
    }
    conteneur.innerHTML = "";

    entrees.forEach(function (entree) {
      const commande = entree.commande;
      const bouton = creerElement(
        "button",
        "bouton-action bouton-commande",
        commande.texte_bouton || "Commande"
      );
      bouton.type = "button";
      bouton.setAttribute("data-commande", commande.arduino || "");
      bouton.setAttribute("data-commande-index", String(entree.indice));
      if (commande.arduino === "stop") {
        bouton.classList.add("est-arret");
      }
      if (config.mode === "commande" && commande.mode === "periodique") {
        bouton.classList.add("est-periodique");
        bouton.setAttribute("aria-pressed", "false");
      }
      if (commande.arduino) {
        bouton.title = "Code Arduino : " + commande.arduino;
      } else {
        bouton.title = "Aucune commande Arduino associée.";
      }
      bouton.addEventListener("click", function () {
        executerCommande(commande);
      });
      conteneur.appendChild(bouton);
    });

    majBoutonsCommandes();
    conteneur.hidden = entrees.length === 0;
    const separateur = $(".separateur");
    if (separateur) {
      separateur.hidden = entrees.length === 0;
    }
  }

  function rafraichirConnexion() {
    const bouton = $("#btn-connexion");
    const pastille = $("#etat-serie");
    const texteEtat = $("#texte-etat-serie");
    if (!bouton || !pastille || !texteEtat) {
      return;
    }

    const disponible = webSerialDisponible();

    if (!disponible) {
      bouton.textContent = "Connecter";
      bouton.disabled = true;
      bouton.title = "Web Serial n'est pas disponible dans ce navigateur.";
      bouton.classList.remove("est-connecte");
      pastille.setAttribute("data-etat", "indisponible");
      pastille.title = "Web Serial n'est pas disponible dans ce navigateur.";
      texteEtat.textContent = "Série indisponible";
    } else if (connexionEnCours) {
      bouton.textContent = connecte ? "Déconnecter" : "Connexion…";
      bouton.disabled = true;
      bouton.classList.toggle("est-connecte", connecte);
      pastille.setAttribute("data-etat", "connexion");
      pastille.removeAttribute("title");
      texteEtat.textContent = connecte ? "Déconnexion…" : "Connexion…";
    } else if (connecte) {
      bouton.textContent = "Déconnecter";
      bouton.disabled = false;
      bouton.title = "Fermer le port série.";
      bouton.classList.add("est-connecte");
      pastille.setAttribute("data-etat", "connecte");
      pastille.removeAttribute("title");
      texteEtat.textContent = acquisition
        ? "Connecté · acquisition"
        : "Connecté · " + BAUD_RATE + " bauds";
    } else {
      bouton.textContent = "Connecter";
      bouton.disabled = false;
      bouton.title = "Choisir un port série (" + BAUD_RATE + " bauds).";
      bouton.classList.remove("est-connecte");
      pastille.setAttribute("data-etat", erreurSerie ? "erreur" : "deconnecte");
      if (erreurSerie) {
        pastille.title = erreurSerie;
        texteEtat.textContent = "Déconnecté · erreur";
      } else {
        pastille.removeAttribute("title");
        texteEtat.textContent = "Déconnecté";
      }
    }

    bouton.setAttribute("aria-pressed", connecte ? "true" : "false");

    Array.prototype.forEach.call(
      document.querySelectorAll("#actions-commandes .bouton-commande"),
      function (boutonCommande) {
        const code = boutonCommande.getAttribute("data-commande") || "";
        const bloque = (Boolean(acquisition) || attentePoint)
          && code !== "stop";
        boutonCommande.disabled = !connecte || connexionEnCours || bloque;
      }
    );
    majBoutonsCommandes();

    const blocAbscisse = $("#bloc-abscisse");
    if (blocAbscisse) {
      const manuelle = Boolean(
        vue.config
        && vue.config.mode === "point"
        && vue.config.abscisse_is_saisie
      );
      blocAbscisse.hidden = !manuelle;
      const libelle = $("#libelle-abscisse");
      if (manuelle && libelle) {
        libelle.textContent = libelleAxeX(vue.config);
      }
    }

    const blocReponse = $("#bloc-reponse");
    if (blocReponse) {
      blocReponse.hidden = !vue.config || vue.config.mode !== "commande";
    }
  }

  function initialiserActions() {
    const bouton = $("#btn-connexion");
    if (!bouton) {
      return;
    }
    bouton.addEventListener("click", function () {
      if (connexionEnCours) {
        return;
      }
      if (connecte) {
        deconnecter().catch(function () {
          /* Erreur de fermeture déjà signalée. */
        });
      } else {
        connecter().catch(function () {
          /* Erreur d'ouverture déjà signalée. */
        });
      }
    });

    const boutonSupprimer = $("#btn-supprimer-point");
    if (boutonSupprimer) {
      boutonSupprimer.addEventListener("click", supprimerDernierPoint);
    }
  }

  function initialiserEvenementsSerie() {
    const api = apiWebSerial();
    if (!api || typeof api.addEventListener !== "function") {
      return;
    }
    api.addEventListener("disconnect", function (evenement) {
      if (!connecte || !portSerie) {
        return;
      }
      if (evenement && evenement.target && evenement.target !== portSerie) {
        return;
      }
      if (lecteurSerie) {
        try {
          const promesse = lecteurSerie.cancel();
          if (promesse && typeof promesse.catch === "function") {
            promesse.catch(function () {
              /* La boucle de lecture détectera la fermeture. */
            });
          }
        } catch (erreur) {
          /* La boucle de lecture détectera la fermeture. */
        }
      }
    });
  }

  function initialiserChargement() {
    const bouton = $("#btn-charger-fichier");
    const champ = $("#fichier-config");
    if (!bouton || !champ) {
      return;
    }
    bouton.addEventListener("click", function () {
      champ.click();
    });
    champ.addEventListener("change", function () {
      const fichier = champ.files && champ.files[0];
      chargerFichier(fichier);
    });
  }

  /* --- Redimensionnement ----------------------------------------------- */

  function initialiserRedimensionnement() {
    let attente = null;
    window.addEventListener("resize", function () {
      if (attente) {
        window.cancelAnimationFrame(attente);
      }
      attente = window.requestAnimationFrame(function () {
        ajusterLegende(vue.graphique);
        if (vue.graphique) {
          vue.graphique.resize();
        }
      });
    });
  }

  /* --- Rendu global ---------------------------------------------------- */

  function mettreAJourBarreEtat() {
    const mesures = vue.mesures || {};
    const points = (mesures.abscisse || []).length;
    const config = vue.config;

    if (config.mode === "commande") {
      const nombre = (config.commandes || []).length;
      $("#barre-etat").textContent = nombre
        + (nombre > 1 ? " commandes" : " commande")
        + " · " + vue.etiquetteBarre;
      return;
    }

    const series = (config.series || []).length;
    const debut = points
      ? points + (points > 1 ? " points" : " point")
      : "Aucune mesure";

    $("#barre-etat").textContent = debut
      + " · " + series + (series > 1 ? " séries" : " série")
      + " · " + vue.etiquetteBarre;
  }

  function rendre() {
    const config = vue.config;
    const mesures = vue.mesures;
    const precision = vue.precision;
    const titre = texte(config.titre, "Affichage des mesures");

    document.title = titre + " - Web Sciences";
    $("#titre-experience").textContent = titre;
    $("#texte-sous-titre").textContent = vue.sousTitre;
    $("#badge-mode").textContent = LIBELLES_MODE[config.mode]
      || config.mode
      || "Mesures";

    const badgeSource = $("#badge-source");
    if (badgeSource) {
      badgeSource.textContent = vue.badgeSource;
      if (vue.nomFichier) {
        badgeSource.title = vue.nomFichier;
      } else {
        badgeSource.removeAttribute("title");
      }
    }

    remplirExperience(config);
    remplirSeries(config);
    remplirAxes(config);
    remplirArduino(config);
    remplirCommandes(config);
    remplirTableau(config, mesures, precision);
    remplirDonnees(config, mesures);

    detruireGraphique();
    vue.graphique = config.mode === "commande"
      ? null
      : construireGraphique(config, mesures, precision);

    construireActions(config);
    rafraichirCopieMesures();
    rafraichirEffacementGraphes();
    rafraichirSuppressionPoint();
    rafraichirConnexion();
    mettreAJourBarreEtat();
    if (vue.tuilesVersionRendu !== vue.tuilesVersion) {
      remplirTuiles();
    }
    ajusterOngletsSelonMode();
    mettreAJourMessageGraphique();

    if (vue.graphique) {
      window.requestAnimationFrame(function () {
        if (vue.graphique) {
          vue.graphique.resize();
        }
      });
    }
  }

  function initialiserLienGenerateur() {
    const lien = document.getElementById("lien-generateur");
    if (!lien) {
      return;
    }
    /* Le lien est relatif au dossier de l'interface. Il n'a pas de sens
       dans la page autonome du notebook ni dans une iframe. */
    if (window.INTERFACE_CONFIG !== undefined
        || window.self !== window.top) {
      lien.hidden = true;
    }
  }

  function nomDemoUrl() {
    try {
      const parametres = new URLSearchParams(window.location.search);
      return texte(parametres.get("demo")).toLowerCase();
    } catch (erreur) {
      return "";
    }
  }

  function trouverDemo(nom) {
    const demos = window.INTERFACE_DEMOS;
    if (!nom || !demos || typeof demos !== "object"
        || Array.isArray(demos)) {
      return null;
    }
    if (Object.prototype.hasOwnProperty.call(demos, nom)) {
      return { cle: nom, config: demos[nom] };
    }
    const cles = Object.keys(demos);
    for (let i = 0; i < cles.length; i += 1) {
      if (cles[i].toLowerCase() === nom) {
        return { cle: cles[i], config: demos[cles[i]] };
      }
    }
    return null;
  }

  function initialiser() {
    let config = null;
    let erreurIntegree = "";
    let erreurDemo = "";
    let sourceConfig = "";

    if (window.INTERFACE_CONFIG !== undefined
        && window.INTERFACE_CONFIG !== null) {
      try {
        const brut = typeof window.INTERFACE_CONFIG === "string"
          ? JSON.parse(window.INTERFACE_CONFIG.replace(/^\uFEFF/, ""))
          : window.INTERFACE_CONFIG;
        config = appliquerConfiguration(brut, {
          sousTitre: "Configuration intégrée",
          etiquetteBarre: "Configuration intégrée",
          badgeSource: "Intégrée"
        });
        sourceConfig = "integree";
      } catch (erreur) {
        erreurIntegree = "Configuration intégrée illisible : "
          + erreur.message;
      }
    }

    if (!config) {
      const nomDemo = nomDemoUrl();
      if (nomDemo) {
        const demo = trouverDemo(nomDemo);
        if (demo) {
          try {
            config = appliquerConfiguration(demo.config, {
              sousTitre: "Configuration de démonstration",
              etiquetteBarre: "Configuration de démonstration",
              badgeSource: "Démo"
            });
            sourceConfig = "demo";
          } catch (erreur) {
            erreurDemo = "Démonstration « " + nomDemo + " » illisible : "
              + erreur.message;
          }
        } else {
          erreurDemo = "Démonstration « " + nomDemo + " » introuvable.";
        }
      }
    }

    if (!config) {
      const demonstration = window.INTERFACE_DEMO;
      if (!demonstration || !demonstration.config || !demonstration.mesures) {
        const message = erreurIntegree
          ? erreurIntegree + " Aucune donnée de démonstration disponible. "
            + "Vérifiez js/donnees-exemple.js."
          : "Les données de démonstration sont introuvables. "
            + "Vérifiez js/donnees-exemple.js.";
        document.body.appendChild(creerElement(
          "p",
          "message-erreur",
          message
        ));
        return;
      }

      const source = texte(demonstration.config.nom_sortie);
      config = appliquerConfiguration(demonstration.config, {
        mesures: demonstration.mesures,
        sousTitre: source
          ? "Données de démonstration · " + source
          : "Données de démonstration",
        etiquetteBarre: "Données de démonstration",
        badgeSource: "Démonstration"
      });
      sourceConfig = "defaut";
    }

    initialiserOnglets();
    initialiserTuiles();
    initialiserActionsGraphes();
    initialiserActions();
    initialiserEvenementsSerie();
    initialiserThemes();
    initialiserCopie();
    initialiserCopieMesures();
    initialiserRedimensionnement();
    initialiserChargement();
    initialiserLienGenerateur();

    rendre();

    if (erreurIntegree) {
      const message = erreurIntegree
        + (sourceConfig === "demo"
          ? " Démonstration affichée."
          : " Données de démonstration affichées.");
      afficherErreurFichier(message);
      annoncer("Configuration intégrée invalide. "
        + "Démonstration affichée.");
    } else if (erreurDemo) {
      const message = erreurDemo + " Données de démonstration affichées.";
      afficherErreurFichier(message);
      annoncer(message);
    }
  }

  /* Le script peut être chargé normalement, en différé, ou injecté après
     coup dans une page déjà chargée (notebook). Dans ce dernier cas,
     DOMContentLoaded ne se produira plus : on initialise immédiatement. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiser);
  } else {
    initialiser();
  }
})();
