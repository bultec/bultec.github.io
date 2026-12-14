"use strict";

/*
 * Affichage des mesures.
 *
 * Étape 1 : rendu du volet d'informations, du graphique Chart.js en points,
 * du tableau et de l'onglet Données à partir du jeu de démonstration.
 *
 * Étape 2 : chargement d'une configuration .json ou d'une esquisse .ino via
 * un <input type="file">. Une esquisse est lue en extrayant le bloc
 * CONFIG_JSON_BEGIN / CONFIG_JSON_END qu'elle embarque.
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
  const MARQUEUR_DEBUT = /^\s*\/\/\s*CONFIG_JSON_BEGIN\s*$/;
  const MARQUEUR_FIN = /^\s*\/\/\s*CONFIG_JSON_END\s*$/;
  const BAUD_RATE = 9600;

  const vue = {
    graphique: null,
    config: null,
    configOrigine: null,
    mesures: null,
    precision: 3,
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
        return {
          texte_bouton: texte(commande.texte_bouton),
          arduino: texte(commande.arduino)
        };
      })
      .filter(function (commande) {
        return commande.texte_bouton || commande.arduino;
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
        collecte.push(ligne.replace(/^\s*\/\/\s?/, ""));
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

  function remplirCommandes(config) {
    const section = $("#section-commandes");
    const liste = $("#liste-commandes");
    const commandes = (config.commandes || []).slice();
    const aUnArret = commandes.some(function (commande) {
      return commande.arduino === "stop";
    });
    if (config.mode === "temporel" && config.stop_possible && !aUnArret) {
      commandes.push({ texte_bouton: "Arrêter", arduino: "stop" });
    }
    liste.innerHTML = "";

    if (!commandes.length) {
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

    [ongletGraphique, ongletTableau].forEach(function (onglet) {
      if (onglet) {
        onglet.hidden = commande;
      }
    });

    if (commande) {
      activerOnglet($("#onglet-donnees"), false);
      return;
    }

    const actif = $('[role="tab"][aria-selected="true"]');
    if (!actif || actif.hidden) {
      activerOnglet(ongletGraphique, false);
    }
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
    const points = (mesures.abscisse || []).length;
    const visible = Boolean(config) && config.mode !== "commande";

    groupe.hidden = !visible;
    if (separateur) {
      separateur.hidden = !visible;
    }
    Array.prototype.forEach.call(
      groupe.querySelectorAll("button"),
      function (bouton) {
        bouton.disabled = !visible || points === 0;
      }
    );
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
        if (!vue.config || !vue.mesures) {
          return;
        }
        if (!(vue.mesures.abscisse || []).length) {
          annoncer("Aucune mesure à copier.");
          return;
        }

        const contenu = definition[1] === "tableur"
          ? construireTexteTableur(vue.config, vue.mesures)
          : construireTextePython(vue.config, vue.mesures);
        const reussi = await copierTexte(contenu);
        if (reussi) {
          signalerCopieMesures(bouton, "Copié !");
          annoncer("Mesures copiées au format " + definition[2] + ".");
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
    if (vue.badgeSource === "Démonstration") {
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

  function reinitialiserSuiviSerie() {
    acquisition = null;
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

  function traiterLigne(ligne) {
    const config = vue.config;
    if (!config) {
      return;
    }

    if (ligne === "end") {
      if (acquisition) {
        terminerAcquisition();
        return;
      }
      if (config.mode !== "commande") {
        return;
      }
    }

    if (config.mode === "commande") {
      afficherReponse(ligne);
      annoncer("Réponse Arduino : " + ligne);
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
    const commandes = (config.commandes || []).slice();
    const aUnArret = commandes.some(function (commande) {
      return commande.arduino === "stop";
    });
    if (config.mode === "temporel" && config.stop_possible && !aUnArret) {
      commandes.push({ texte_bouton: "Arrêter", arduino: "stop" });
    }
    conteneur.innerHTML = "";

    commandes.forEach(function (commande) {
      const bouton = creerElement(
        "button",
        "bouton-action bouton-commande",
        commande.texte_bouton || "Commande"
      );
      bouton.type = "button";
      bouton.setAttribute("data-commande", commande.arduino || "");
      if (commande.arduino === "stop") {
        bouton.classList.add("est-arret");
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

    conteneur.hidden = commandes.length === 0;
    const separateur = $(".separateur");
    if (separateur) {
      separateur.hidden = commandes.length === 0;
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
    rafraichirConnexion();
    mettreAJourBarreEtat();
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

  function initialiser() {
    let config = null;
    let erreurIntegree = "";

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
      } catch (erreur) {
        erreurIntegree = "Configuration intégrée illisible : "
          + erreur.message;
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
    }

    initialiserOnglets();
    initialiserActions();
    initialiserEvenementsSerie();
    initialiserThemes();
    initialiserCopie();
    initialiserCopieMesures();
    initialiserRedimensionnement();
    initialiserChargement();

    rendre();

    if (erreurIntegree) {
      afficherErreurFichier(
        erreurIntegree + " Données de démonstration affichées."
      );
      annoncer("Configuration intégrée invalide. "
        + "Données de démonstration affichées.");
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
