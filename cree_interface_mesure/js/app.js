/* =====================================================================
   Logique d'interface : onglets, activation des champs selon le mode,
   lignes dynamiques, menu, aperçus, génération, import/export et
   notifications.
   ===================================================================== */

(function (WS) {
  "use strict";

  const $ = function (selecteur) {
    return document.querySelector(selecteur);
  };

  /* --- Éléments de la fenêtre ---------------------------------------- */

  const fenetre = $("#fenetre");
  const statut = $("#statut");
  const toast = $("#toast");
  const dialogue = $("#dialogue");
  const dialogueTitre = $("#dialogue-titre");
  const dialogueMessage = $("#dialogue-message");

  const fichierJson = $("#fichier-json");
  const fichierIno = $("#fichier-ino");

  const nomSortie = $("#nom-sortie");

  const modeRadios = Array.from(document.querySelectorAll('input[name="mode"]'));
  const descriptionMode = $("#description-mode");
  const noteCommandes = $("#note-commandes");
  const noteTuiles = $("#note-tuiles");
  const noteSeries = $("#note-series");
  const noteAxes = $("#note-axes");

  const titreGraphe = $("#titre-graphe");
  const precision = $("#precision");
  const carParLigne = $("#car-par-ligne");
  const tableur = $("#tableur");
  const tableauMajuscule = $("#tableau-majuscule");
  const stopPossible = $("#stop-possible");
  const abscisseSaisie = $("#abscisse-saisie");

  const axeXGrandeur = $("#axe-x-grandeur");
  const axeXUnite = $("#axe-x-unite");
  const axeYGrandeur = $("#axe-y-grandeur");
  const axeYUnite = $("#axe-y-unite");
  const btnCopierSerie = $("#btn-copier-serie");

  const commandesLignes = $("#commandes-lignes");
  const tuilesLignes = $("#tuiles-lignes");
  const seriesLignes = $("#series-lignes");

  const arduinoNom = $("#arduino-nom");
  const arduinoVref = $("#arduino-vref");
  const arduinoAdc = $("#arduino-adc");
  const arduinoAbscissePin = $("#arduino-abscisse-pin");
  const arduinoAbscisseType = $("#arduino-abscisse-type");
  const arduinoDuree = $("#arduino-duree");
  const arduinoPoints = $("#arduino-points");
  const arduinoRapide = $("#arduino-rapide");
  const arduinoDeclenchementFront = $("#arduino-declenchement-front");
  const arduinoDeclenchementPin = $("#arduino-declenchement-pin");
  const arduinoDeclenchementSens = $("#arduino-declenchement-sens");

  const fsArduinoSeries = $("#fs-arduino-series");
  const fsArduinoAbscisse = $("#fs-arduino-abscisse");
  const fsArduinoTempo = $("#fs-arduino-tempo");
  const fsArduinoDeclenchement = $("#arduino-declenchement-champs");
  const arduinoSeriesLignes = $("#arduino-series-lignes");

  const apercuConfiguration = $("#apercu-configuration");
  const apercuArduino = $("#apercu-arduino");

  const btnGenerer = $("#btn-generer");
  const btnGenererHtml = $("#btn-generer-html");
  const btnQuitter = $("#btn-quitter");
  const btnParcourir = $("#btn-parcourir");
  const btnAjouterCommande = $("#btn-ajouter-commande");
  const btnAjouterTuile = $("#btn-ajouter-tuile");
  const btnAjouterSerie = $("#btn-ajouter-serie");

  const onglets = Array.from(document.querySelectorAll(".onglet"));
  const panneaux = Array.from(document.querySelectorAll(".panneau"));

  /* --- État local ----------------------------------------------------- */

  const commandes = [];
  const tuiles = [];
  const series = [];
  let clesInconnues = {};
  let champsTuilesInconnus = {};
  let ongletActif = "experience";
  let modePrecedent = "temporel";
  let axeXPoint = ["", ""];
  let apercuTimer = null;
  let toastTimer = null;
  let codeUtilisateur = {};
  let esquisseChargee = null;
  let seriesEsquisse = null;
  let commandesEsquisse = null;
  let generationEnCours = false;

  const CLES_RACINE_CONNUES = {
    version: true,
    version_esquisse: true,
    mode: true,
    nom_sortie: true,
    ouvrir_apres: true,
    titre: true,
    precision: true,
    car_par_ligne: true,
    tableur: true,
    tableau_masjuscule: true,
    stop_possible: true,
    abscisse_is_saisie: true,
    axes: true,
    axe_x_point: true,
    commandes: true,
    series: true,
    tuiles: true,
    arduino: true
  };

  const CHAMPS_TUILE_CONNUS = {
    id: true,
    cle: true,
    type: true,
    titre: true,
    grandeur: true,
    unite: true,
    arduino_pin: true,
    type_mesure: true,
    valeur: true,
    min: true,
    max: true,
    precision: true,
    points_max: true
  };

  /* --- Petits utilitaires -------------------------------------------- */

  function copierValeur(valeur) {
    if (valeur === undefined) {
      return undefined;
    }
    return JSON.parse(JSON.stringify(valeur));
  }

  function texteChamp(valeur, defaut) {
    return (valeur === undefined || valeur === null)
      ? String(defaut)
      : String(valeur);
  }

  function nombreDepuisTexte(valeur) {
    const texte = String(valeur === undefined || valeur === null ? "" : valeur)
      .trim()
      .replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(texte)) {
      return null;
    }
    const nombre = parseFloat(texte);
    return Number.isFinite(nombre) ? nombre : null;
  }

  function valeurNumerique(valeur) {
    const nombre = nombreDepuisTexte(valeur);
    if (nombre !== null) {
      return nombre;
    }
    return String(valeur === undefined || valeur === null ? "" : valeur).trim();
  }

  function valeurEntiere(valeur) {
    const texte = String(valeur === undefined || valeur === null ? "" : valeur)
      .trim();
    if (!/^[+-]?\d+$/.test(texte)) {
      return texte;
    }
    return parseInt(texte, 10);
  }

  function modeActuel() {
    const coche = modeRadios.find(function (radio) {
      return radio.checked;
    });
    return coche ? coche.value : "temporel";
  }

  function definirStatut(message) {
    statut.textContent = message;
  }

  function afficherToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("visible");
    }, 3600);
  }

  function afficherErreur(titre, message) {
    dialogueTitre.textContent = titre;
    dialogueMessage.textContent = message;
    if (typeof dialogue.showModal === "function") {
      dialogue.showModal();
    } else {
      window.alert(titre + "\n\n" + message);
    }
  }

  function creerEntree(valeur, etiquette) {
    const entree = document.createElement("input");
    entree.type = "text";
    entree.value = valeur;
    entree.autocomplete = "off";
    entree.spellcheck = false;
    entree.setAttribute("aria-label", etiquette);
    return entree;
  }

  function activerChamp(champ, actif) {
    champ.disabled = !actif;
  }

  function actualiserListeVide(conteneur, nombre, message) {
    const existant = conteneur.querySelector(".liste-vide");
    if (nombre > 0) {
      if (existant) {
        existant.remove();
      }
      return;
    }
    if (!existant) {
      const vide = document.createElement("p");
      vide.className = "liste-vide";
      vide.textContent = message;
      conteneur.append(vide);
    }
  }

  /* --- Lignes de commandes ------------------------------------------- */

  function ajouterCommande(texte, arduino, mode, intervalle, parametre) {
    const sourceParametre = (parametre && typeof parametre === "object"
      && !Array.isArray(parametre)) ? parametre : null;
    const aParametre = Boolean(sourceParametre);
    const periodique = !aParametre && mode === "periodique";
    const ligne = document.createElement("div");
    ligne.className = "ligne-donnees";

    const entreeTexte = creerEntree(
      texte || "",
      aParametre ? "Titre de la carte" : "Texte du bouton"
    );
    const entreeArduino = creerEntree(arduino || "", "Commande Arduino");

    const casePeriodique = document.createElement("input");
    casePeriodique.type = "checkbox";
    casePeriodique.className = "case-periodique";
    casePeriodique.checked = periodique;
    casePeriodique.setAttribute("aria-label", "Commande périodique");
    casePeriodique.title = "Répéter la commande à intervalle régulier";

    const entreeIntervalle = creerEntree(
      texteChamp(intervalle, WS.INTERVALLE_DEFAUT),
      "Intervalle en millisecondes"
    );
    entreeIntervalle.classList.add("champ-intervalle");
    entreeIntervalle.inputMode = "numeric";
    entreeIntervalle.disabled = !periodique;

    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "btn btn-supprimer";
    bouton.textContent = "Supprimer";

    const blocParametre = document.createElement("div");
    blocParametre.className = "commande-parametre";
    const etiquetteParametre = document.createElement("label");
    etiquetteParametre.className = "case case-parametre-label";
    const caseParametre = document.createElement("input");
    caseParametre.type = "checkbox";
    caseParametre.className = "case-parametre";
    caseParametre.checked = aParametre;
    caseParametre.title = "Envoyer une valeur numérique avec la commande";
    const texteCaseParametre = document.createElement("span");
    texteCaseParametre.textContent = "Avec paramètre";
    etiquetteParametre.append(caseParametre, texteCaseParametre);
    const champsParametre = document.createElement("div");
    champsParametre.className = "champs-parametre";
    blocParametre.append(etiquetteParametre, champsParametre);

    function creerChampParametre(cle, libelle, type, aide) {
      const label = document.createElement("label");
      label.className = "champ-parametre-libelle";
      const span = document.createElement("span");
      span.textContent = libelle;
      const entree = creerEntree(
        texteChamp(sourceParametre ? sourceParametre[cle] : "", ""),
        aide
      );
      entree.classList.add("champ-parametre", "parametre-" + cle);
      if (type === "number") {
        entree.type = "number";
        entree.step = "any";
        entree.inputMode = "decimal";
      }
      label.append(span, entree);
      return { label: label, entree: entree };
    }

    const champLibelle = creerChampParametre(
      "libelle", "Libellé", "text", "Libellé affiché du paramètre"
    );
    const champVariable = creerChampParametre(
      "variable", "Variable", "text", "Variable Arduino (ex. calibration)"
    );
    const champUnite = creerChampParametre(
      "unite", "Unité", "text", "Unité affichée (ex. V)"
    );
    const champDefaut = creerChampParametre(
      "defaut", "Défaut", "number", "Valeur par défaut"
    );
    const champMin = creerChampParametre(
      "min", "Min", "number", "Valeur minimale (facultatif)"
    );
    const champMax = creerChampParametre(
      "max", "Max", "number", "Valeur maximale (facultatif)"
    );
    const champPas = creerChampParametre(
      "pas", "Pas", "number", "Pas de saisie (facultatif)"
    );
    champsParametre.append(
      champLibelle.label,
      champVariable.label,
      champUnite.label,
      champDefaut.label,
      champMin.label,
      champMax.label,
      champPas.label
    );

    const element = {
      ligne: ligne,
      entreeTexte: entreeTexte,
      entreeArduino: entreeArduino,
      casePeriodique: casePeriodique,
      entreeIntervalle: entreeIntervalle,
      blocParametre: blocParametre,
      champsParametre: champsParametre,
      caseParametre: caseParametre,
      entreeParamLibelle: champLibelle.entree,
      entreeParamVariable: champVariable.entree,
      entreeParamUnite: champUnite.entree,
      entreeParamDefaut: champDefaut.entree,
      entreeParamMin: champMin.entree,
      entreeParamMax: champMax.entree,
      entreeParamPas: champPas.entree
    };

    casePeriodique.addEventListener("change", function () {
      majCommandePeriodique(element);
      planifierApercu();
    });
    caseParametre.addEventListener("change", function () {
      if (element.caseParametre.checked) {
        element.casePeriodique.checked = false;
      }
      majCommandePeriodique(element);
      planifierApercu();
    });

    bouton.addEventListener("click", function () {
      supprimerCommande(element);
    });

    ligne.append(
      entreeTexte,
      entreeArduino,
      casePeriodique,
      entreeIntervalle,
      bouton,
      blocParametre
    );
    commandesLignes.append(ligne);
    commandes.push(element);
    majCommandePeriodique(element);

    actualiserListeVide(
      commandesLignes,
      commandes.length,
      "Aucune commande. Ajoute un bouton pour piloter l'Arduino."
    );
    planifierApercu();
  }

  function majCommandePeriodique(element) {
    const actif = modeActuel() === "commande";
    const aParametre = Boolean(element.caseParametre.checked);
    const libelleTexte = aParametre ? "Titre de la carte" : "Texte du bouton";
    element.entreeTexte.setAttribute("aria-label", libelleTexte);
    element.entreeTexte.title = libelleTexte;
    element.entreeTexte.placeholder = aParametre ? libelleTexte : "";
    if (aParametre) {
      element.casePeriodique.checked = false;
    }
    element.casePeriodique.disabled = !actif || aParametre;
    element.entreeIntervalle.disabled = !actif || aParametre
      || !element.casePeriodique.checked;
    element.caseParametre.disabled = !actif;
    element.champsParametre.hidden = !aParametre;
    [
      element.entreeParamLibelle,
      element.entreeParamVariable,
      element.entreeParamUnite,
      element.entreeParamDefaut,
      element.entreeParamMin,
      element.entreeParamMax,
      element.entreeParamPas
    ].forEach(function (champ) {
      champ.disabled = !actif || !aParametre;
    });
  }

  function parametreCommande(element) {
    if (!element.caseParametre.checked) {
      return null;
    }
    const parametre = {
      libelle: element.entreeParamLibelle.value.trim(),
      variable: element.entreeParamVariable.value.trim(),
      type: "nombre",
      unite: element.entreeParamUnite.value.trim(),
      defaut: element.entreeParamDefaut.value.trim()
    };
    [
      ["min", element.entreeParamMin.value.trim()],
      ["max", element.entreeParamMax.value.trim()],
      ["pas", element.entreeParamPas.value.trim()]
    ].forEach(function (paire) {
      if (paire[1] !== "") {
        parametre[paire[0]] = paire[1];
      }
    });
    return parametre;
  }

  function majCommandesPeriodique() {
    commandes.forEach(majCommandePeriodique);
  }

  function supprimerCommande(element) {
    const indice = commandes.indexOf(element);
    if (indice !== -1) {
      commandes.splice(indice, 1);
    }
    element.ligne.remove();
    actualiserListeVide(
      commandesLignes,
      commandes.length,
      "Aucune commande. Ajoute un bouton pour piloter l'Arduino."
    );
    planifierApercu();
  }

  /* --- Lignes de tuiles ---------------------------------------------- */

  function prochainIdTuile() {
    let numero = 1;
    while (tuiles.some(function (element) {
      return element.id === "tuile-" + numero;
    })) {
      numero += 1;
    }
    return "tuile-" + numero;
  }

  function peuplerTypesTuile(selecteur, valeur) {
    selecteur.replaceChildren();
    WS.TYPES_TUILE.forEach(function (type) {
      const option = document.createElement("option");
      option.value = type.code;
      option.textContent = type.libelle;
      selecteur.append(option);
    });
    selecteur.value = WS.LIBELLES_TUILE[valeur]
      ? valeur
      : WS.TYPE_TUILE_DEFAUT;
  }

  function peuplerTypesMesureTuile(selecteur, valeur) {
    selecteur.replaceChildren();
    const auto = document.createElement("option");
    auto.value = "";
    auto.textContent = "Auto";
    selecteur.append(auto);
    WS.TYPES_MESURE.forEach(function (type) {
      const option = document.createElement("option");
      option.value = type.code;
      option.textContent = type.libelle;
      selecteur.append(option);
    });
    selecteur.value = WS.LIBELLES_TYPE[valeur] ? valeur : "";
  }

  function majChampsTuile(element, changementType, chargement) {
    const type = element.selectType.value;
    const nature = WS.natureTuile(type);
    const jauge = type === "jauge";
    const graphe = type === "graphe";
    const texte = nature === "texte";
    const voyant = nature === "voyant";
    const voie = element.entreeVoie.value.trim();

    [element.entreeMin, element.entreeMax].forEach(function (champ) {
      champ.hidden = !jauge;
      champ.disabled = !jauge;
    });

    if (element.entreeValeur) {
      element.entreeValeur.hidden = graphe;
      element.entreeValeur.disabled = graphe;
    }

    if (texte) {
      if (changementType && !chargement) {
        element.entreeVoie.value = "";
        element.selectMesure.value = "";
      }
      element.entreeVoie.disabled = true;
      element.selectMesure.disabled = true;
    } else {
      element.entreeVoie.disabled = false;
      if (voyant) {
        if (!voie) {
          if (!chargement) {
            element.selectMesure.value = "";
          }
        } else if (!element.selectMesure.value && !chargement) {
          element.selectMesure.value = "numerique";
        }
        element.selectMesure.disabled = !voie;
      } else {
        element.selectMesure.disabled = false;
      }
    }

    if (element.entreeValeur) {
      if (graphe) {
        element.entreeValeur.placeholder = "";
      } else if (voyant) {
        element.entreeValeur.placeholder = "marche, arret ou alerte";
      } else if (texte) {
        element.entreeValeur.placeholder = "Message initial";
      } else {
        element.entreeValeur.placeholder = "Valeur initiale";
      }
    }

    if (graphe
        && (element.pointsMax === undefined || element.pointsMax === null
          || element.pointsMax === "")) {
      element.pointsMax = 300;
    }
  }

  function ajouterTuile(tuile) {
    const source = (tuile && typeof tuile === "object" && !Array.isArray(tuile))
      ? tuile
      : {};
    const idBrut = source.id === undefined || source.id === null
      ? ""
      : String(source.id).trim();
    const id = idBrut || prochainIdTuile();
    const type = WS.LIBELLES_TUILE[source.type]
      ? source.type
      : WS.TYPE_TUILE_DEFAUT;

    const ligne = document.createElement("div");
    ligne.className = "ligne-donnees";

    const entreeCle = creerEntree(texteChamp(source.cle, ""), "Clé de la tuile");
    entreeCle.maxLength = 8;
    entreeCle.placeholder = "T1";

    const selectType = document.createElement("select");
    selectType.setAttribute("aria-label", "Type de la tuile");
    peuplerTypesTuile(selectType, type);

    const entreeTitre = creerEntree(
      texteChamp(source.titre, ""),
      "Titre de la tuile"
    );
    entreeTitre.placeholder = WS.LIBELLES_TUILE[selectType.value];

    const entreeGrandeur = creerEntree(
      texteChamp(source.grandeur, ""),
      "Grandeur de la tuile"
    );
    const entreeUnite = creerEntree(
      texteChamp(source.unite, ""),
      "Unité de la tuile"
    );
    const entreeVoie = creerEntree(
      texteChamp(source.arduino_pin, ""),
      "Voie de mesure de la tuile"
    );
    entreeVoie.placeholder = "A0";

    const selectMesure = document.createElement("select");
    selectMesure.setAttribute("aria-label", "Type de mesure de la tuile");
    selectMesure.title = "Type de lecture de la voie ; Auto suit la broche.";
    peuplerTypesMesureTuile(selectMesure, source.type_mesure);

    const entreeMin = creerEntree(
      texteChamp(source.min, "0"),
      "Minimum de la jauge"
    );
    entreeMin.className = "champ-jauge";
    entreeMin.inputMode = "decimal";
    const entreeMax = creerEntree(
      texteChamp(source.max, "100"),
      "Maximum de la jauge"
    );
    entreeMax.className = "champ-jauge";
    entreeMax.inputMode = "decimal";

    const aValeur = Object.prototype.hasOwnProperty.call(source, "valeur");
    const entreeValeur = creerEntree(
      aValeur ? texteChamp(source.valeur, "") : "",
      "Valeur initiale de la tuile"
    );
    entreeValeur.className = "champ-valeur-initiale";

    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "btn btn-supprimer";
    bouton.textContent = "Supprimer";

    const element = {
      id: id,
      ligne: ligne,
      entreeCle: entreeCle,
      selectType: selectType,
      entreeTitre: entreeTitre,
      entreeGrandeur: entreeGrandeur,
      entreeUnite: entreeUnite,
      entreeVoie: entreeVoie,
      selectMesure: selectMesure,
      entreeMin: entreeMin,
      entreeMax: entreeMax,
      entreeValeur: entreeValeur,
      valeur: aValeur ? copierValeur(source.valeur) : undefined,
      aValeur: aValeur,
      precision: Object.prototype.hasOwnProperty.call(source, "precision")
        ? copierValeur(source.precision)
        : undefined,
      pointsMax: Object.prototype.hasOwnProperty.call(source, "points_max")
        ? copierValeur(source.points_max)
        : undefined
    };

    selectType.addEventListener("change", function () {
      entreeTitre.placeholder = WS.LIBELLES_TUILE[selectType.value];
      majChampsTuile(element, true);
      planifierApercu();
    });

    entreeVoie.addEventListener("input", function () {
      majChampsTuile(element, false);
    });

    bouton.addEventListener("click", function () {
      supprimerTuile(element);
    });

    ligne.append(
      entreeCle,
      selectType,
      entreeTitre,
      entreeGrandeur,
      entreeUnite,
      entreeVoie,
      selectMesure,
      entreeMin,
      entreeMax,
      entreeValeur,
      bouton
    );
    tuilesLignes.append(ligne);
    tuiles.push(element);
    majChampsTuile(element, false, true);

    actualiserListeVide(
      tuilesLignes,
      tuiles.length,
      "Aucune tuile. Ajoute une tuile pour afficher les valeurs reçues."
    );
    planifierApercu();
    return element;
  }

  function supprimerTuile(element) {
    const indice = tuiles.indexOf(element);
    if (indice !== -1) {
      tuiles.splice(indice, 1);
    }
    delete champsTuilesInconnus[element.id];
    element.ligne.remove();
    actualiserListeVide(
      tuilesLignes,
      tuiles.length,
      "Aucune tuile. Ajoute une tuile pour afficher les valeurs reçues."
    );
    planifierApercu();
  }

  /* --- Lignes de séries ---------------------------------------------- */

  function ajouterSerie(grandeur, unite, pin, type) {
    const modele = {
      pin: (pin === null || pin === undefined) ? "A" + series.length : String(pin),
      type: WS.LIBELLES_TYPE[type] ? type : WS.TYPE_PAR_DEFAUT
    };

    const ligne = document.createElement("div");
    ligne.className = "ligne-donnees";

    const entreeGrandeur = creerEntree(grandeur || "", "Grandeur de la série");
    const entreeUnite = creerEntree(unite || "", "Unité de la série");
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "btn btn-supprimer";
    bouton.textContent = "Supprimer";

    const element = {
      ligne: ligne,
      entreeGrandeur: entreeGrandeur,
      entreeUnite: entreeUnite,
      modele: modele
    };

    bouton.addEventListener("click", function () {
      supprimerSerie(element);
    });

    ligne.append(entreeGrandeur, entreeUnite, bouton);
    seriesLignes.append(ligne);
    series.push(element);

    actualiserListeVide(
      seriesLignes,
      series.length,
      "Aucune série. Ajoute une grandeur à mesurer."
    );
    reconstruireSeriesArduino();
    planifierApercu();
  }

  function supprimerSerie(element) {
    const indice = series.indexOf(element);
    if (indice !== -1) {
      series.splice(indice, 1);
    }
    element.ligne.remove();
    actualiserListeVide(
      seriesLignes,
      series.length,
      "Aucune série. Ajoute une grandeur à mesurer."
    );
    reconstruireSeriesArduino();
    planifierApercu();
  }

  function peuplerTypes(selecteur, valeur) {
    selecteur.replaceChildren();
    WS.TYPES_MESURE.forEach(function (type) {
      const option = document.createElement("option");
      option.value = type.code;
      option.textContent = type.libelle;
      selecteur.append(option);
    });
    selecteur.value = valeur;
  }

  function reconstruireSeriesArduino() {
    arduinoSeriesLignes.replaceChildren();

    series.forEach(function (element, indice) {
      const ligne = document.createElement("div");
      ligne.className = "ligne-donnees";

      const etiquette = document.createElement("span");
      etiquette.textContent = "Série " + (indice + 1);

      const entreePin = creerEntree(element.modele.pin, "Broche de la série " + (indice + 1));
      const choixType = document.createElement("select");
      choixType.setAttribute("aria-label", "Type de mesure de la série " + (indice + 1));
      peuplerTypes(choixType, element.modele.type);

      entreePin.addEventListener("input", function () {
        element.modele.pin = entreePin.value;
        planifierApercu();
      });
      choixType.addEventListener("change", function () {
        element.modele.type = choixType.value;
        planifierApercu();
      });

      ligne.append(etiquette, entreePin, choixType);
      arduinoSeriesLignes.append(ligne);
    });

    actualiserListeVide(
      arduinoSeriesLignes,
      series.length,
      "Aucune série : ajoute une série dans l'onglet Séries."
    );
  }

  function viderListes() {
    commandes.forEach(function (element) {
      element.ligne.remove();
    });
    commandes.length = 0;

    tuiles.forEach(function (element) {
      element.ligne.remove();
    });
    tuiles.length = 0;

    series.forEach(function (element) {
      element.ligne.remove();
    });
    series.length = 0;

    actualiserListeVide(
      commandesLignes,
      0,
      "Aucune commande. Ajoute un bouton pour piloter l'Arduino."
    );
    actualiserListeVide(
      tuilesLignes,
      0,
      "Aucune tuile. Ajoute une tuile pour afficher les valeurs reçues."
    );
    actualiserListeVide(
      seriesLignes,
      0,
      "Aucune série. Ajoute une grandeur à mesurer."
    );
    reconstruireSeriesArduino();
  }

  /* --- Mode de fonctionnement ---------------------------------------- */

  function changerMode(nouveau) {
    if (modePrecedent === "point" && nouveau !== "point") {
      axeXPoint = [axeXGrandeur.value, axeXUnite.value];
    }
    if (nouveau === "point" && modePrecedent !== "point") {
      axeXGrandeur.value = axeXPoint[0];
      axeXUnite.value = axeXPoint[1];
    }
    if (nouveau === "temporel") {
      axeXGrandeur.value = "t";
      axeXUnite.value = "s";
    }

    modePrecedent = nouveau;
    appliquerMode();
    planifierApercu();
  }

  function appliquerMode() {
    const mode = modeActuel();
    const graphique = mode !== "commande";

    descriptionMode.textContent = WS.DESCRIPTIONS_MODE[mode];
    noteCommandes.textContent = WS.NOTES_COMMANDES[mode];
    noteTuiles.textContent = WS.NOTES_TUILES[mode];
    noteSeries.textContent = WS.NOTES_SERIES[mode];
    noteAxes.textContent = WS.NOTES_AXES[mode];

    [titreGraphe, precision, carParLigne, tableur, tableauMajuscule].forEach(
      function (champ) {
        activerChamp(champ, graphique);
      }
    );

    activerChamp(stopPossible, mode === "temporel");
    activerChamp(abscisseSaisie, mode === "point");

    onglets.forEach(function (onglet) {
      const nom = onglet.dataset.onglet;
      if (nom === "series" || nom === "axes") {
        onglet.classList.toggle("desactive", !graphique);
        onglet.setAttribute("aria-disabled", String(!graphique));
      } else if (nom === "tuiles") {
        const desactive = mode !== "commande";
        onglet.classList.toggle("desactive", desactive);
        onglet.setAttribute("aria-disabled", String(desactive));
      }
    });

    const ongletInterdit = (
      (!graphique && (ongletActif === "series" || ongletActif === "axes"))
      || (mode !== "commande" && ongletActif === "tuiles")
    );
    if (ongletInterdit) {
      activerOnglet("experience");
    }

    majCommandesPeriodique();

    const axeXModifiable = graphique && mode !== "temporel";
    activerChamp(axeXGrandeur, axeXModifiable);
    activerChamp(axeXUnite, axeXModifiable);
    [axeYGrandeur, axeYUnite, btnCopierSerie].forEach(function (champ) {
      activerChamp(champ, graphique);
    });

    majArduinoUi();
  }

  function majArduinoUi() {
    const mode = modeActuel();

    fsArduinoSeries.hidden = mode === "commande";
    fsArduinoAbscisse.hidden = !(mode === "point" && !abscisseSaisie.checked);
    fsArduinoTempo.hidden = mode !== "temporel";
    fsArduinoDeclenchement.hidden = !(
      mode === "temporel" && arduinoDeclenchementFront.checked
    );
  }

  /* --- Onglets -------------------------------------------------------- */

  function activerOnglet(nom) {
    const cible = document.getElementById("onglet-" + nom);
    if (!cible || cible.classList.contains("desactive")) {
      return;
    }

    ongletActif = nom;

    onglets.forEach(function (onglet) {
      const actif = onglet === cible;
      onglet.classList.toggle("actif", actif);
      onglet.setAttribute("aria-selected", String(actif));
      onglet.tabIndex = actif ? 0 : -1;
    });

    panneaux.forEach(function (panneau) {
      const actif = panneau.id === "panneau-" + nom;
      panneau.classList.toggle("actif", actif);
      panneau.hidden = !actif;
    });
  }

  function configurerOnglets() {
    onglets.forEach(function (onglet) {
      onglet.addEventListener("click", function () {
        activerOnglet(onglet.dataset.onglet);
      });
    });

    const barreOnglets = $(".onglets");
    barreOnglets.addEventListener("keydown", function (evenement) {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(evenement.key)) {
        return;
      }
      const disponibles = onglets.filter(function (onglet) {
        return !onglet.classList.contains("desactive");
      });
      let indice = disponibles.indexOf(document.activeElement);
      if (indice === -1) {
        indice = 0;
      }
      if (evenement.key === "ArrowRight") {
        indice = (indice + 1) % disponibles.length;
      } else if (evenement.key === "ArrowLeft") {
        indice = (indice - 1 + disponibles.length) % disponibles.length;
      } else if (evenement.key === "Home") {
        indice = 0;
      } else if (evenement.key === "End") {
        indice = disponibles.length - 1;
      }
      evenement.preventDefault();
      const suivant = disponibles[indice];
      suivant.focus();
      activerOnglet(suivant.dataset.onglet);
    });
  }

  /* --- Menu Fichier --------------------------------------------------- */

  function configurerMenu() {
    const menu = $("#menu-fichier");
    const declencheur = menu.querySelector(".menu-declencheur");
    const liste = menu.querySelector(".menu-liste");

    function fermerMenu() {
      liste.hidden = true;
      declencheur.setAttribute("aria-expanded", "false");
    }

    function ouvrirMenu() {
      liste.hidden = false;
      declencheur.setAttribute("aria-expanded", "true");
      const premier = liste.querySelector(".menu-item");
      if (premier) {
        premier.focus();
      }
    }

    declencheur.addEventListener("click", function (evenement) {
      evenement.stopPropagation();
      if (liste.hidden) {
        ouvrirMenu();
      } else {
        fermerMenu();
      }
    });

    document.addEventListener("click", function (evenement) {
      if (!menu.contains(evenement.target)) {
        fermerMenu();
      }
    });

    document.addEventListener("keydown", function (evenement) {
      if (evenement.key === "Escape") {
        fermerMenu();
      }
    });

    liste.querySelectorAll(".menu-item").forEach(function (item) {
      item.addEventListener("click", function () {
        fermerMenu();
        traiterAction(item.dataset.action);
      });
    });
  }

  function traiterAction(action) {
    if (action === "nouvelle") {
      codeUtilisateur = {};
      esquisseChargee = null;
      seriesEsquisse = null;
      commandesEsquisse = null;
      reinitialiser();
      definirStatut("Nouvelle configuration");
      afficherToast("Configuration réinitialisée.");
      return;
    }
    if (action === "charger-json") {
      fichierJson.value = "";
      fichierJson.click();
      return;
    }
    if (action === "charger-esquisse") {
      fichierIno.value = "";
      fichierIno.click();
      return;
    }
    if (action === "enregistrer") {
      exporterConfiguration();
      return;
    }
    if (action === "quitter") {
      afficherToast("Fenêtre de démonstration : rechargez la page pour repartir à zéro.");
    }
  }

  /* --- Lecture et validation des champs ------------------------------- */

  function lireEntier(champ, nom, minimum, maximum, defaut, validation) {
    const texte = String(champ.value).trim();
    if (validation) {
      if (!/^[+-]?\d+$/.test(texte)) {
        throw new Error(nom + " doit être un nombre entier.");
      }
      const valeur = parseInt(texte, 10);
      if (valeur < minimum || valeur > maximum) {
        throw new Error(
          nom + " doit être compris entre " + minimum + " et " + maximum + "."
        );
      }
      return valeur;
    }
    const valeur = parseInt(texte, 10);
    if (!Number.isFinite(valeur)) {
      return defaut;
    }
    return Math.min(maximum, Math.max(minimum, valeur));
  }

  function lireDecimal(champ, nom, minimum, maximum, defaut, validation) {
    const texte = String(champ.value).trim().replace(",", ".");
    if (validation) {
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(texte)) {
        throw new Error(nom + " doit être un nombre.");
      }
      const valeur = parseFloat(texte);
      if (!(valeur >= minimum && valeur <= maximum)) {
        throw new Error(
          nom + " doit être compris entre " + minimum + " et " + maximum + "."
        );
      }
      return valeur;
    }
    const valeur = parseFloat(texte);
    if (!Number.isFinite(valeur)) {
      return defaut;
    }
    return Math.min(maximum, Math.max(minimum, valeur));
  }

  function filtrerLignes(valeurs, clesRequises, nom, validation, libelles) {
    const resultat = [];
    valeurs.forEach(function (ligne, indice) {
      const remplies = Object.keys(ligne).some(function (cle) {
        return Boolean(ligne[cle]);
      });
      if (!remplies) {
        return;
      }
      const manquantes = clesRequises.filter(function (cle) {
        return !ligne[cle];
      });
      if (manquantes.length) {
        if (validation) {
          const details = manquantes.map(function (cle) {
            if (typeof libelles === "function") {
              return libelles(ligne, cle);
            }
            return libelles && libelles[cle] ? libelles[cle] : cle;
          }).join(" et ");
          throw new Error(
            "La ligne " + (indice + 1) + " des " + nom
            + " est incomplète : renseigne " + details + "."
          );
        }
        return;
      }
      resultat.push(ligne);
    });
    return resultat;
  }

  function nomSansExtension(nom) {
    return String(nom).replace(/\.[^./\\]+$/, "");
  }

  function collecterConfig(validation, avecArduino) {
    validation = Boolean(validation);
    avecArduino = avecArduino === undefined ? true : Boolean(avecArduino);
    const mode = modeActuel();

    const commandesSaisies = commandes.map(function (element) {
      const commande = {
        texte_bouton: element.entreeTexte.value.trim(),
        arduino: element.entreeArduino.value.trim()
      };
      const parametre = parametreCommande(element);
      if (parametre) {
        commande.parametre = parametre;
      }
      return commande;
    });
    const listeCommandes = filtrerLignes(
      commandesSaisies,
      ["texte_bouton", "arduino"],
      "commandes",
      validation,
      function (ligne, cle) {
        if (cle === "texte_bouton") {
          return ligne.parametre
            ? "le titre de la carte" : "le texte du bouton";
        }
        if (cle === "arduino") {
          return "la commande Arduino";
        }
        return cle;
      }
    );

    const seriesSaisies = series.map(function (element) {
      return {
        grandeur: element.entreeGrandeur.value.trim(),
        unite: element.entreeUnite.value.trim(),
        pin: element.modele.pin,
        type: element.modele.type
      };
    });

    let seriesGraphique = [];
    let seriesArduino = [];
    if (mode !== "commande") {
      const seriesValides = filtrerLignes(
        seriesSaisies,
        ["grandeur"],
        "séries",
        validation,
        { grandeur: "la grandeur" }
      );
      seriesGraphique = seriesValides.map(function (serie) {
        return { grandeur: serie.grandeur, unite: serie.unite };
      });
      seriesArduino = seriesValides.map(function (serie) {
        return { pin: serie.pin, type: serie.type };
      });
    }

    let axeX;
    if (mode === "temporel") {
      axeX = { grandeur: "t", unite: "s" };
    } else {
      axeX = {
        grandeur: axeXGrandeur.value.trim(),
        unite: axeXUnite.value.trim()
      };
    }
    const axeY = {
      grandeur: axeYGrandeur.value.trim(),
      unite: axeYUnite.value.trim()
    };

    const controlerArduino = validation && avecArduino;
    const config = {
      mode: mode,
      commandes: listeCommandes,
      series: seriesGraphique,
      titre_graphe: titreGraphe.value.trim(),
      axes: [axeX, axeY],
      nom_html: nomSortie.value.trim() || WS.NOM_SORTIE_DEFAUT,
      precision: lireEntier(precision, "La précision", 1, 15, 3, validation),
      car_par_ligne: lireEntier(
        carParLigne,
        "Le nombre de caractères par ligne",
        20,
        200,
        70,
        validation
      ),
      tableur: tableur.checked,
      tableau_masjuscule: tableauMajuscule.checked,
      stop_possible: stopPossible.checked,
      abscisse_is_saisie: abscisseSaisie.checked,
      arduino: {
        actif: true,
        nom: arduinoNom.value.trim(),
        vref: lireDecimal(
          arduinoVref,
          "La tension de référence",
          0.1,
          100,
          5,
          controlerArduino
        ),
        adc_max: lireEntier(
          arduinoAdc,
          "La valeur maximale de l'ADC",
          1,
          65535,
          1023,
          controlerArduino
        ),
        series: seriesArduino,
        abscisse_pin: arduinoAbscissePin.value.trim(),
        abscisse_type: arduinoAbscisseType.value,
        duree_ms: lireEntier(
          arduinoDuree,
          "La durée d'acquisition",
          1,
          3600000,
          10000,
          controlerArduino
        ),
        points: lireEntier(
          arduinoPoints,
          "Le nombre de points",
          1,
          10000,
          100,
          controlerArduino
        ),
        rapide: arduinoRapide.checked,
        declenchement_front: arduinoDeclenchementFront.checked,
        declenchement_pin: arduinoDeclenchementPin.value.trim(),
        declenchement_sens: arduinoDeclenchementSens.value
      }
    };

    if (validation) {
      WS.validerConfig(config);
      if (avecArduino) {
        WS.validerArduino(config);
      }
    }
    return config;
  }


  function validerTuiles(etat) {
    const types = {};
    WS.TYPES_TUILE.forEach(function (type) {
      types[type.code] = true;
    });

    const ids = {};
    const clesUtilisees = {};
    const voiesUtilisees = {};
    const pinValide = /^[A-Za-z0-9_]+$/;
    (Array.isArray(etat.tuiles) ? etat.tuiles : []).forEach(
      function (tuile, indice) {
        const numero = indice + 1;
        const id = String(tuile.id || "").trim();
        if (!id) {
          throw new Error("La tuile " + numero + " n'a pas d'identifiant.");
        }
        if (ids[id]) {
          throw new Error(
            "L'identifiant de tuile « " + id + " » est utilisé plusieurs fois."
          );
        }
        ids[id] = true;

        const type = String(tuile.type || "");
        const titre = String(tuile.titre || "").trim()
          || WS.LIBELLES_TUILE[type] || id;
        if (!types[type]) {
          throw new Error(
            "Le type de la tuile « " + titre + " » est inconnu."
          );
        }
        const nature = WS.natureTuile(type);
        const cle = String(tuile.cle || "").trim();
        if (!cle) {
          throw new Error("Renseigne la clé de la tuile « " + titre + " ».");
        }
        if (!WS.MOTIF_CLE.test(cle)) {
          throw new Error(
            "La clé « " + cle + " » de la tuile « " + titre + " » est "
            + "invalide : 1 à 8 lettres, chiffres ou soulignés."
          );
        }
        const pin = String(
          tuile.arduino_pin === undefined || tuile.arduino_pin === null
            ? ""
            : tuile.arduino_pin
        ).trim();
        const texteTypeMesure = String(
          tuile.type_mesure === undefined || tuile.type_mesure === null
            ? ""
            : tuile.type_mesure
        ).trim();
        if (nature === "texte") {
          if (pin) {
            throw new Error(
              "La tuile texte « " + titre + " » ne peut pas avoir de voie "
              + "physique."
            );
          }
          if (texteTypeMesure) {
            throw new Error(
              "La tuile texte « " + titre + " » ne peut pas avoir de type "
              + "de mesure."
            );
          }
        }
        if (pin && !pinValide.test(pin)) {
          throw new Error(
            "La voie « " + pin + " » de la tuile « " + titre + " » est "
            + "invalide : lettres, chiffres ou soulignés uniquement."
          );
        }
        if (texteTypeMesure && !WS.LIBELLES_TYPE[texteTypeMesure]) {
          throw new Error(
            "Le type de mesure de la tuile « " + titre + " » est inconnu."
          );
        }

        const cleConnue = clesUtilisees[cle];
        if (cleConnue && cleConnue.nature !== nature) {
          throw new Error(
            "La clé « " + cle + " » est partagée entre des tuiles de "
            + "natures différentes (numérique, voyant ou texte)."
          );
        }
        if (!cleConnue) {
          clesUtilisees[cle] = { nature: nature, pin: null, type: null };
        }
        if (pin) {
          const typeEffectif = texteTypeMesure
            || WS.typeMesureParDefaut(pin, type);
          const entreeCle = clesUtilisees[cle];
          if (entreeCle.pin !== null) {
            if (entreeCle.pin !== pin) {
              throw new Error(
                "La clé « " + cle + " » est associée à plusieurs voies "
                + "différentes."
              );
            }
            if (entreeCle.type !== typeEffectif) {
              throw new Error(
                "La clé « " + cle + " » est associée à plusieurs types "
                + "de mesure différents."
              );
            }
          } else {
            entreeCle.pin = pin;
            entreeCle.type = typeEffectif;
          }
          const voieConnue = voiesUtilisees[pin];
          if (voieConnue && voieConnue.type !== typeEffectif) {
            throw new Error(
              "La voie « " + pin + " » est utilisée avec plusieurs types "
              + "de mesure différents."
            );
          }
          if (!voieConnue) {
            voiesUtilisees[pin] = { cle: cle, type: typeEffectif };
          }
        }
        if (type === "jauge") {
          const min = nombreDepuisTexte(tuile.min);
          const max = nombreDepuisTexte(tuile.max);
          if (min === null || max === null) {
            throw new Error(
              "Le minimum et le maximum de la jauge « " + titre + " » "
              + "doivent être des nombres."
            );
          }
          if (!(min < max)) {
            throw new Error(
              "Pour la jauge « " + titre + " », le minimum doit être "
              + "inférieur au maximum."
            );
          }
        }
        if (type === "graphe") {
          const textePoints = String(
            tuile.points_max === undefined || tuile.points_max === null
              ? ""
              : tuile.points_max
          ).trim();
          if (!/^[+-]?\d+$/.test(textePoints)) {
            throw new Error(
              "Le nombre de points maximal du graphe « " + titre + " » "
              + "doit être un entier."
            );
          }
          const pointsMax = parseInt(textePoints, 10);
          if (pointsMax < 10 || pointsMax > 5000) {
            throw new Error(
              "Le nombre de points maximal du graphe « " + titre + " » "
              + "doit être compris entre 10 et 5000."
            );
          }
        }
        if (tuile.precision !== undefined && tuile.precision !== null
            && String(tuile.precision).trim() !== "") {
          const textePrecision = String(tuile.precision).trim();
          if (!/^[+-]?\d+$/.test(textePrecision)) {
            throw new Error(
              "La précision de la tuile « " + titre + " » doit être un entier."
            );
          }
          const valeurPrecision = parseInt(textePrecision, 10);
          if (valeurPrecision < 0 || valeurPrecision > 10) {
            throw new Error(
              "La précision de la tuile « " + titre + " » doit être "
              + "comprise entre 0 et 10."
            );
          }
        }
      }
    );

    const aParametre = WS.validerParametresCommandes(etat.commandes);
    const modeCommande = String(etat.mode || "") === "commande";
    const avecTuiles = Array.isArray(etat.tuiles) && etat.tuiles.length > 0;
    if (modeCommande && (avecTuiles || aParametre)) {
      const codes = {};
      (Array.isArray(etat.commandes) ? etat.commandes : []).forEach(
        function (commande) {
          if (!commande || typeof commande !== "object") {
            return;
          }
          const code = String(commande.arduino || "").trim();
          if (!code) {
            return;
          }
          if (code === "stop") {
            throw new Error(
              "Le code « stop » est réservé à l'arrêt des commandes "
              + "périodiques."
            );
          }
          if (codes[code]) {
            throw new Error(
              "La commande Arduino « " + code + " » est utilisée "
              + "plusieurs fois."
            );
          }
          codes[code] = true;
        }
      );
    }

    (Array.isArray(etat.commandes) ? etat.commandes : []).forEach(
      function (commande, indice) {
        if (!commande || commande.mode !== "periodique") {
          return;
        }
        if (!String(commande.texte_bouton || "").trim()
            && !String(commande.arduino || "").trim()) {
          return;
        }
        const numero = indice + 1;
        const texteIntervalle = String(
          commande.intervalle_ms === undefined
            || commande.intervalle_ms === null
            ? ""
            : commande.intervalle_ms
        ).trim();
        if (!/^[+-]?\d+$/.test(texteIntervalle)) {
          throw new Error(
            "L'intervalle de la commande " + numero
            + " doit être un nombre entier de millisecondes."
          );
        }
        const intervalle = parseInt(texteIntervalle, 10);
        if (intervalle < WS.INTERVALLE_MIN || intervalle > WS.INTERVALLE_MAX) {
          throw new Error(
            "L'intervalle de la commande " + numero + " doit être compris "
            + "entre " + WS.INTERVALLE_MIN + " et " + WS.INTERVALLE_MAX
            + " ms."
          );
        }
      }
    );
  }

  function etatFormulaire() {
    const etat = {
      version: WS.VERSION_SAUVEGARDE,
      mode: modeActuel(),
      nom_sortie: nomSortie.value,
      titre: titreGraphe.value,
      precision: precision.value,
      car_par_ligne: carParLigne.value,
      tableur: tableur.checked,
      tableau_masjuscule: tableauMajuscule.checked,
      stop_possible: stopPossible.checked,
      abscisse_is_saisie: abscisseSaisie.checked,
      axes: {
        x_grandeur: axeXGrandeur.value,
        x_unite: axeXUnite.value,
        y_grandeur: axeYGrandeur.value,
        y_unite: axeYUnite.value
      },
      axe_x_point: axeXPoint.slice(),
      commandes: commandes.map(function (element) {
        const parametre = parametreCommande(element);
        if (parametre) {
          return {
            texte_bouton: element.entreeTexte.value,
            arduino: element.entreeArduino.value,
            mode: "unique",
            parametre: parametre
          };
        }
        const commande = {
          texte_bouton: element.entreeTexte.value,
          arduino: element.entreeArduino.value,
          mode: element.casePeriodique.checked ? "periodique" : "unique"
        };
        if (element.casePeriodique.checked) {
          commande.intervalle_ms = valeurEntiere(element.entreeIntervalle.value);
        }
        return commande;
      }),
      tuiles: tuiles.map(function (element) {
        const inconnus = champsTuilesInconnus[element.id] || {};
        const tuile = {};
        Object.keys(inconnus).forEach(function (cle) {
          tuile[cle] = copierValeur(inconnus[cle]);
        });

        const type = element.selectType.value;
        Object.assign(tuile, {
          id: element.id,
          cle: element.entreeCle.value.trim(),
          type: type,
          titre: element.entreeTitre.value.trim(),
          grandeur: element.entreeGrandeur.value.trim(),
          unite: element.entreeUnite.value.trim(),
          arduino_pin: element.entreeVoie.value.trim()
        });
        if (element.selectMesure.value) {
          tuile.type_mesure = element.selectMesure.value;
        }
        if (type === "graphe") {
          if (element.valeur !== undefined) {
            tuile.valeur = copierValeur(element.valeur);
          }
        } else if (element.entreeValeur) {
          const valeurInitiale = element.entreeValeur.value.trim();
          if (valeurInitiale !== "") {
            tuile.valeur = valeurInitiale;
          }
        }
        if (type === "jauge") {
          tuile.min = valeurNumerique(element.entreeMin.value);
          tuile.max = valeurNumerique(element.entreeMax.value);
        }
        if (type === "graphe") {
          const points = element.pointsMax === undefined
            ? 300
            : element.pointsMax;
          tuile.points_max = valeurEntiere(points);
        }
        if (element.precision !== undefined) {
          tuile.precision = copierValeur(element.precision);
        }
        return tuile;
      }),
      series: series.map(function (element) {
        return {
          grandeur: element.entreeGrandeur.value,
          unite: element.entreeUnite.value,
          arduino_pin: element.modele.pin,
          arduino_type: element.modele.type
        };
      }),
      arduino: {
        actif: true,
        nom: arduinoNom.value,
        vref: arduinoVref.value,
        adc_max: arduinoAdc.value,
        abscisse_pin: arduinoAbscissePin.value,
        abscisse_type: arduinoAbscisseType.value,
        duree: arduinoDuree.value,
        points: arduinoPoints.value,
        rapide: arduinoRapide.checked,
        declenchement_front: arduinoDeclenchementFront.checked,
        declenchement_pin: arduinoDeclenchementPin.value,
        declenchement_sens: arduinoDeclenchementSens.value
      }
    };

    Object.keys(clesInconnues).forEach(function (cle) {
      if (!Object.prototype.hasOwnProperty.call(etat, cle)) {
        etat[cle] = copierValeur(clesInconnues[cle]);
      }
    });
    return etat;
  }

  /* --- Chargement d'une configuration -------------------------------- */

  function chargerEtat(etat) {
    if (!etat || typeof etat !== "object" || Array.isArray(etat)) {
      throw new Error("La sauvegarde ne contient pas un objet JSON.");
    }

    function texte(valeur, defaut) {
      return (valeur === undefined || valeur === null)
        ? String(defaut)
        : String(valeur);
    }

    function booleen(valeur, defaut) {
      return (valeur === undefined || valeur === null)
        ? Boolean(defaut)
        : Boolean(valeur);
    }

    nomSortie.value = texte(etat.nom_sortie, WS.NOM_SORTIE_DEFAUT);
    titreGraphe.value = texte(etat.titre, "Tension");
    precision.value = texte(etat.precision, "3");
    carParLigne.value = texte(etat.car_par_ligne, "70");
    tableur.checked = booleen(etat.tableur, false);
    tableauMajuscule.checked = booleen(etat.tableau_masjuscule, false);
    stopPossible.checked = booleen(etat.stop_possible, false);
    abscisseSaisie.checked = booleen(etat.abscisse_is_saisie, true);

    const axes = (etat.axes && typeof etat.axes === "object"
      && !Array.isArray(etat.axes)) ? etat.axes : {};
    const axeXGrandeurSauvee = texte(axes.x_grandeur, "t");
    const axeXUniteSauvee = texte(axes.x_unite, "s");
    const axeYGrandeurSauvee = texte(axes.y_grandeur, "U");
    const axeYUniteSauvee = texte(axes.y_unite, "V");

    const point = (Array.isArray(etat.axe_x_point)
      && etat.axe_x_point.length === 2)
      ? etat.axe_x_point
      : ["", ""];
    axeXPoint = [texte(point[0], ""), texte(point[1], "")];

    clesInconnues = {};
    champsTuilesInconnus = {};
    Object.keys(etat).forEach(function (cle) {
      if (!CLES_RACINE_CONNUES[cle]) {
        clesInconnues[cle] = copierValeur(etat[cle]);
      }
    });

    viderListes();

    (Array.isArray(etat.commandes) ? etat.commandes : []).forEach(
      function (commande) {
        if (!commande || typeof commande !== "object"
            || Array.isArray(commande)) {
          return;
        }
        ajouterCommande(
          texte(commande.texte_bouton, ""),
          texte(commande.arduino, ""),
          texte(commande.mode, "unique"),
          commande.intervalle_ms,
          (commande.parametre && typeof commande.parametre === "object"
            && !Array.isArray(commande.parametre))
            ? commande.parametre : null
        );
      }
    );

    (Array.isArray(etat.series) ? etat.series : []).forEach(
      function (serie) {
        if (!serie || typeof serie !== "object" || Array.isArray(serie)) {
          return;
        }
        ajouterSerie(
          texte(serie.grandeur, ""),
          texte(serie.unite, ""),
          texte(serie.arduino_pin, ""),
          texte(serie.arduino_type, WS.TYPE_PAR_DEFAUT)
        );
      }
    );

    (Array.isArray(etat.tuiles) ? etat.tuiles : []).forEach(
      function (tuile) {
        if (!tuile || typeof tuile !== "object" || Array.isArray(tuile)) {
          return;
        }
        const inconnus = {};
        Object.keys(tuile).forEach(function (cle) {
          if (!CHAMPS_TUILE_CONNUS[cle]) {
            inconnus[cle] = copierValeur(tuile[cle]);
          }
        });
        const element = ajouterTuile(tuile);
        if (Object.keys(inconnus).length) {
          champsTuilesInconnus[element.id] = inconnus;
        }
      }
    );

    const ard = (etat.arduino && typeof etat.arduino === "object"
      && !Array.isArray(etat.arduino)) ? etat.arduino : {};
    arduinoNom.value = texte(ard.nom, "");
    arduinoVref.value = texte(ard.vref, "5.0");
    arduinoAdc.value = texte(ard.adc_max, "1023");
    arduinoAbscissePin.value = texte(ard.abscisse_pin, "");
    const typeAbscisse = texte(ard.abscisse_type, WS.TYPE_PAR_DEFAUT);
    arduinoAbscisseType.value = WS.LIBELLES_TYPE[typeAbscisse]
      ? typeAbscisse
      : WS.TYPE_PAR_DEFAUT;
    arduinoDuree.value = texte(ard.duree, "10000");
    arduinoPoints.value = texte(ard.points, "100");
    arduinoRapide.checked = booleen(ard.rapide, false);
    arduinoDeclenchementFront.checked = booleen(
      ard.declenchement_front, false
    );
    arduinoDeclenchementPin.value = texte(ard.declenchement_pin, "2");
    arduinoDeclenchementSens.value =
      texte(ard.declenchement_sens, "montant") === "descendant"
        ? "descendant"
        : "montant";

    let mode = texte(etat.mode, "temporel");
    if (WS.MODES.indexOf(mode) === -1) {
      mode = "temporel";
    }
    const radio = modeRadios.find(function (element) {
      return element.value === mode;
    });
    if (radio) {
      radio.checked = true;
    }
    modePrecedent = mode;

    // Les axes sont appliqués après le mode pour ne pas être écrasés.
    if (mode === "temporel") {
      axeXGrandeur.value = "t";
      axeXUnite.value = "s";
    } else {
      axeXGrandeur.value = axeXGrandeurSauvee;
      axeXUnite.value = axeXUniteSauvee;
    }
    axeYGrandeur.value = axeYGrandeurSauvee;
    axeYUnite.value = axeYUniteSauvee;

    appliquerMode();
    majApercu();
  }

  function compterConfiguration(etat) {
    let nbSeries = 0;
    let nbCommandes = 0;
    let nbTuiles = 0;

    (Array.isArray(etat.series) ? etat.series : []).forEach(
      function (serie) {
        if (serie && typeof serie === "object" && !Array.isArray(serie)
            && String(serie.grandeur || "").trim()) {
          nbSeries += 1;
        }
      }
    );
    (Array.isArray(etat.commandes) ? etat.commandes : []).forEach(
      function (commande) {
        if (commande && typeof commande === "object"
            && !Array.isArray(commande)
            && (String(commande.texte_bouton || "").trim()
              || String(commande.arduino || "").trim())) {
          nbCommandes += 1;
        }
      }
    );
    if (etat.mode === "commande") {
      (Array.isArray(etat.tuiles) ? etat.tuiles : []).forEach(
        function (tuile) {
          if (tuile && typeof tuile === "object" && !Array.isArray(tuile)
              && (String(tuile.cle || "").trim()
                || String(tuile.titre || "").trim()
                || String(tuile.grandeur || "").trim())) {
            nbTuiles += 1;
          }
        }
      );
    }

    return { series: nbSeries, commandes: nbCommandes, tuiles: nbTuiles };
  }

  function confirmerRemplacement() {
    if (!Object.keys(codeUtilisateur).length) {
      return true;
    }
    return window.confirm(
      "La configuration actuelle sera remplacée.\n\n"
      + "Le code Arduino conservé sera également perdu."
    );
  }

  function confirmerCodeUtilisateur(config) {
    if (!Object.keys(codeUtilisateur).length || seriesEsquisse === null) {
      return true;
    }
    if (config.series.length === seriesEsquisse
        && config.commandes.length === commandesEsquisse) {
      return true;
    }
    return window.confirm(
      "Le nombre de séries ou de commandes a changé depuis le "
      + "chargement de l'esquisse.\n\n"
      + "Le code conservé sera réinjecté par indice "
      + "(lire_serie_1, lire_serie_2, …) ; les zones en trop seront "
      + "ignorées et les nouvelles séries utiliseront le code par "
      + "défaut.\n\nContinuer la génération ?"
    );
  }

  /* --- Import et export ----------------------------------------------- */

  async function exporterConfiguration() {
    try {
      const etat = etatFormulaire();
      validerTuiles(etat);
      const contenu = JSON.stringify(etat, null, 2) + "\n";
      const nomJson = WS.nomConfigurationJSON(
        nomSortie.value, WS.NOM_SORTIE_DEFAUT
      );
      const resultat = await WS.sauvegarderJSON(nomJson, contenu);
      definirStatut("Configuration enregistrée : " + resultat.nom);
      afficherToast("Configuration enregistrée.");
    } catch (erreur) {
      if (!WS.estAnnulation(erreur)) {
        afficherErreur(
          "Enregistrement impossible",
          erreur && erreur.message ? erreur.message : String(erreur)
        );
      }
    }
  }

  async function importerConfiguration(fichier) {
    const texteFichier = await fichier.text();
    let etat;
    try {
      etat = JSON.parse(texteFichier);
    } catch (erreur) {
      throw new Error("Le fichier JSON est illisible : " + erreur.message);
    }
    if (!etat || typeof etat !== "object" || Array.isArray(etat)) {
      throw new Error("Le fichier JSON ne contient pas une configuration.");
    }
    if (!confirmerRemplacement()) {
      return false;
    }

    chargerEtat(etat);
    codeUtilisateur = {};
    esquisseChargee = null;
    seriesEsquisse = null;
    commandesEsquisse = null;
    majApercu();
    definirStatut(
      "Configuration chargée (sans code Arduino) : " + fichier.name
    );
    afficherToast("Configuration chargée.");
    return true;
  }

  function corpsCalculNumeriqueParDefaut(texte) {
    const nettoye = String(texte === undefined || texte === null ? "" : texte)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, "")
      .trim();
    return /^return\s+NAN\s*;\s*$/.test(nettoye);
  }

  function tuilesTexteRetourPersonnalise(etat, contenu, zones) {
    const cles = [];
    (Array.isArray(etat.tuiles) ? etat.tuiles : []).forEach(function (tuile) {
      if (!tuile || typeof tuile !== "object" || Array.isArray(tuile)) {
        return;
      }
      if (WS.natureTuile(tuile.type) !== "texte") {
        return;
      }
      const cle = String(tuile.cle || "").trim();
      if (!cle || !/^[A-Za-z0-9_]+$/.test(cle)) {
        return;
      }
      const nom = "calculer_" + cle;
      const fonctionNumerique = new RegExp(
        "\\bfloat\\s+" + nom + "\\s*\\("
      );
      if (!fonctionNumerique.test(contenu)) {
        return;
      }
      const corps = zones && Object.prototype.hasOwnProperty.call(zones, nom)
        ? String(zones[nom])
        : "";
      if (corps.trim() && !corpsCalculNumeriqueParDefaut(corps)) {
        cles.push(cle);
      }
    });
    return cles;
  }

  async function importerEsquisse(fichier) {
    const contenu = await fichier.text();
    const etat = WS.extraireConfigEsquisse(contenu);
    if (etat === null) {
      throw new Error(
        "Cette esquisse ne contient pas de configuration embarquée.\n\n"
        + "Seules les esquisses générées par cette version de l'outil "
        + "peuvent être rechargées."
      );
    }

    let version = parseInt(String(etat.version_esquisse), 10);
    if (!Number.isFinite(version)) {
      version = WS.VERSION_ESQUISSE;
    }
    if (version > WS.VERSION_ESQUISSE) {
      throw new Error(
        "Cette esquisse a été générée par une version plus récente "
        + "de l'outil et ne peut pas être rechargée."
      );
    }

    const zones = WS.extraireZonesUtilisateur(contenu);
    WS.synchroniserEtatEsquisse(etat, contenu, zones);
    const retoursPersonnalises = tuilesTexteRetourPersonnalise(
      etat, contenu, zones
    );
    if (!confirmerRemplacement()) {
      return false;
    }

    chargerEtat(etat);
    codeUtilisateur = zones;
    esquisseChargee = fichier.name;
    const compte = compterConfiguration(etat);
    seriesEsquisse = compte.series;
    commandesEsquisse = compte.commandes;
    majApercu();

    if (Object.keys(zones).length) {
      definirStatut(
        "Esquisse chargée avec code utilisateur : " + fichier.name
      );
    } else {
      definirStatut("Esquisse chargée : " + fichier.name);
    }
    afficherToast("Esquisse chargée.");
    if (retoursPersonnalises.length) {
      afficherErreur(
        "Type de retour modifié",
        "La ou les tuiles texte suivantes utilisaient une fonction "
        + "calculer_*() numérique : "
        + retoursPersonnalises.map(function (cle) {
          return "calculer_" + cle;
        }).join(", ") + ".\n\nLe type de retour devient String : "
        + "vérifie le code conservé avant de générer l'esquisse."
      );
    }
    return true;
  }

  /* --- Génération ----------------------------------------------------- */

  async function parcourirDossier() {
    try {
      const dossier = await WS.choisirRepertoire();
      definirStatut("Dossier de sortie : " + dossier.name);
      afficherToast(
        "Les fichiers seront écrits dans « " + dossier.name + " »."
      );
    } catch (erreur) {
      if (WS.estAnnulation(erreur)) {
        return;
      }
      if (erreur && (erreur.code === "PAS_API"
          || erreur.name === "SecurityError")) {
        afficherToast(
          "Ce navigateur ne permet pas de choisir un dossier : "
          + "les fichiers seront téléchargés."
        );
        return;
      }
      afficherErreur(
        "Dossier inaccessible",
        erreur && erreur.message ? erreur.message : String(erreur)
      );
    }
  }

  async function genererArduino() {
    if (generationEnCours) {
      return;
    }

    let config;
    let etat;
    let nomEsquisse;
    let ino;
    try {
      const nom = WS.validerNomSortie(nomSortie.value);
      nomSortie.value = nom;
      config = collecterConfig(true);
      etat = etatFormulaire();
      validerTuiles(etat);
      if (!confirmerCodeUtilisateur(config)) {
        return;
      }
      nomEsquisse = config.arduino.nom
        || nomSansExtension(config.nom_html);
      ino = WS.construireArduino(
        config,
        nomEsquisse,
        etat,
        codeUtilisateur
      );
    } catch (erreur) {
      afficherErreur(
        "Génération impossible",
        erreur && erreur.message ? erreur.message : String(erreur)
      );
      return;
    }

    generationEnCours = true;
    try {
      const resultat = await WS.ecrireGeneration({
        ino: ino,
        nomEsquisse: nomEsquisse
      });

      seriesEsquisse = config.series.length;
      commandesEsquisse = config.commandes.length;

      definirStatut("Fichier généré : " + resultat.cheminIno);

      if (resultat.mode === "dossier") {
        afficherToast("Fichier écrit dans le dossier choisi.");
      } else {
        afficherToast("Fichier téléchargé.");
      }
    } catch (erreur) {
      if (!WS.estAnnulation(erreur)) {
        afficherErreur(
          "Génération impossible",
          erreur && erreur.message ? erreur.message : String(erreur)
        );
      }
    } finally {
      generationEnCours = false;
    }
  }

  async function genererHtml() {
    if (generationEnCours) {
      return;
    }

    let config;
    try {
      const nom = WS.validerNomSortie(nomSortie.value);
      nomSortie.value = nom;
      config = collecterConfig(true, false);
      validerTuiles(etatFormulaire());
    } catch (erreur) {
      afficherErreur(
        "Génération impossible",
        erreur && erreur.message ? erreur.message : String(erreur)
      );
      return;
    }

    generationEnCours = true;
    try {
      const html = WS.construirePage(config);
      const nomHtml = WS.nomFichierHtml(config.nom_html);
      const resultat = await WS.ecrireGeneration({
        html: html,
        nomHtml: nomHtml
      });

      definirStatut(
        "Ancienne page HTML générée : " + resultat.cheminHtml
      );

      if (resultat.mode === "dossier") {
        afficherToast("Fichier écrit dans le dossier choisi.");
      } else {
        afficherToast("Fichier téléchargé.");
      }
    } catch (erreur) {
      if (!WS.estAnnulation(erreur)) {
        afficherErreur(
          "Génération impossible",
          erreur && erreur.message ? erreur.message : String(erreur)
        );
      }
    } finally {
      generationEnCours = false;
    }
  }

  /* --- Aperçus -------------------------------------------------------- */

  function planifierApercu() {
    window.clearTimeout(apercuTimer);
    apercuTimer = window.setTimeout(majApercu, 160);
  }

  function afficherApercu(element, code, langage) {
    if (element.textContent === code) {
      return;
    }
    element.innerHTML = WS.coloriser(code, langage);
  }

  function majApercu() {
    const config = collecterConfig();
    const etat = etatFormulaire();

    let texteConfiguration;
    try {
      texteConfiguration = JSON.stringify(etat, null, 2) + "\n";
    } catch (erreur) {
      texteConfiguration = "{\n  \"erreur\": "
        + JSON.stringify(erreur.message) + "\n}\n";
    }
    afficherApercu(apercuConfiguration, texteConfiguration, "js");

    let codeArduino;
    try {
      const nom = config.arduino.nom || nomSansExtension(config.nom_html);
      codeArduino = WS.construireArduino(
        config, nom, etat, codeUtilisateur
      );
    } catch (erreur) {
      codeArduino = "// Aperçu Arduino indisponible : " + erreur.message + "\n";
    }
    afficherApercu(apercuArduino, codeArduino, "cpp");
  }

  /* --- Réinitialisation ----------------------------------------------- */

  function reinitialiser() {
    nomSortie.value = WS.NOM_SORTIE_DEFAUT;

    const radioTemporel = modeRadios.find(function (radio) {
      return radio.value === "temporel";
    });
    if (radioTemporel) {
      radioTemporel.checked = true;
    }
    modePrecedent = "temporel";
    axeXPoint = ["", ""];

    titreGraphe.value = "Tension";
    precision.value = "3";
    carParLigne.value = "70";
    tableur.checked = false;
    tableauMajuscule.checked = false;
    stopPossible.checked = false;
    abscisseSaisie.checked = true;

    axeXGrandeur.value = "t";
    axeXUnite.value = "s";
    axeYGrandeur.value = "U";
    axeYUnite.value = "V";

    arduinoNom.value = "";
    arduinoVref.value = "5.0";
    arduinoAdc.value = "1023";
    arduinoAbscissePin.value = "";
    arduinoAbscisseType.value = WS.TYPE_PAR_DEFAUT;
    arduinoDuree.value = "10000";
    arduinoPoints.value = "100";
    arduinoRapide.checked = false;
    arduinoDeclenchementFront.checked = false;
    arduinoDeclenchementPin.value = "2";
    arduinoDeclenchementSens.value = "montant";

    clesInconnues = {};
    champsTuilesInconnus = {};
    viderListes();
    ajouterCommande("Démarrer", "start");
    ajouterSerie("U", "V", null, "tension");

    appliquerMode();
    majApercu();
  }

  /* --- Branchements --------------------------------------------------- */

  function configurerEvenements() {
    modeRadios.forEach(function (radio) {
      radio.addEventListener("change", function () {
        if (radio.checked) {
          changerMode(radio.value);
        }
      });
    });

    abscisseSaisie.addEventListener("change", majArduinoUi);
    arduinoDeclenchementFront.addEventListener("change", majArduinoUi);

    fenetre.addEventListener("input", planifierApercu);
    fenetre.addEventListener("change", planifierApercu);

    btnAjouterCommande.addEventListener("click", function () {
      ajouterCommande("", "");
      const derniere = commandes[commandes.length - 1];
      if (derniere) {
        derniere.entreeTexte.focus();
      }
    });

    btnAjouterTuile.addEventListener("click", function () {
      ajouterTuile({});
      const derniere = tuiles[tuiles.length - 1];
      if (derniere) {
        derniere.entreeCle.focus();
      }
    });

    btnAjouterSerie.addEventListener("click", function () {
      ajouterSerie("", "", null, WS.TYPE_PAR_DEFAUT);
      const derniere = series[series.length - 1];
      if (derniere) {
        derniere.entreeGrandeur.focus();
      }
    });

    btnCopierSerie.addEventListener("click", function () {
      const premiere = series.find(function (element) {
        return element.entreeGrandeur.value.trim();
      });
      if (!premiere) {
        afficherToast("Ajoute d'abord une série avec une grandeur.");
        return;
      }
      axeYGrandeur.value = premiere.entreeGrandeur.value.trim();
      axeYUnite.value = premiere.entreeUnite.value.trim();
      definirStatut("Axe Y mis à jour depuis la première série.");
      planifierApercu();
    });

    btnParcourir.addEventListener("click", function () {
      parcourirDossier();
    });

    btnGenerer.addEventListener("click", function () {
      genererArduino();
    });

    btnGenererHtml.addEventListener("click", function () {
      genererHtml();
    });

    btnQuitter.addEventListener("click", function () {
      afficherToast("Fenêtre de démonstration : rechargez la page pour repartir à zéro.");
    });

    fichierJson.addEventListener("change", async function () {
      const fichier = fichierJson.files && fichierJson.files[0];
      if (!fichier) {
        return;
      }
      try {
        await importerConfiguration(fichier);
      } catch (erreur) {
        afficherErreur(
          "Chargement impossible",
          erreur && erreur.message ? erreur.message : String(erreur)
        );
      } finally {
        fichierJson.value = "";
      }
    });

    fichierIno.addEventListener("change", async function () {
      const fichier = fichierIno.files && fichierIno.files[0];
      if (!fichier) {
        return;
      }
      try {
        await importerEsquisse(fichier);
      } catch (erreur) {
        afficherErreur(
          "Chargement impossible",
          erreur && erreur.message ? erreur.message : String(erreur)
        );
      } finally {
        fichierIno.value = "";
      }
    });

    document.querySelectorAll(".controle").forEach(function (controle) {
      controle.addEventListener("click", function () {
        afficherToast("Fenêtre de démonstration : cette action n'est pas branchée.");
      });
    });
  }

  /* --- Démarrage ------------------------------------------------------ */

  configurerMenu();
  configurerOnglets();
  configurerEvenements();
  reinitialiser();
  definirStatut("Prêt.");
})(window.WebSciences);
