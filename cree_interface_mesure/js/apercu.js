/* =====================================================================
   Construction du JavaScript « my_init » et de l'esquisse Arduino, puis
   coloration syntaxique. Les deux constructeurs alimentent les aperçus et
   la génération des fichiers.
   ===================================================================== */

window.WebSciences = window.WebSciences || {};

(function (WS) {
  "use strict";

  /* --- Petits utilitaires -------------------------------------------- */

  function entier(valeur, defaut) {
    const nombre = parseInt(String(valeur).trim(), 10);
    return Number.isFinite(nombre) ? nombre : defaut;
  }

  function decimal(valeur, defaut) {
    const nombre = parseFloat(String(valeur).trim().replace(",", "."));
    return Number.isFinite(nombre) ? nombre : defaut;
  }

  function normaliserType(type, tension) {
    if (typeof type === "string"
        && Object.prototype.hasOwnProperty.call(WS.LIBELLES_TYPE, type)) {
      return type;
    }
    if (tension === false) {
      return "brut";
    }
    return WS.TYPE_PAR_DEFAUT;
  }

  function expressionLecture(pin, type) {
    if (type === "tension") {
      return "analogRead(" + pin + ") * VREF / ADC_MAX";
    }
    if (type === "numerique") {
      return "digitalRead(" + pin + ")";
    }
    if (type === "duree") {
      return "pulseIn(" + pin + ", HIGH, 30000)";
    }
    return "analogRead(" + pin + ")";
  }

  function cppChaine(valeur) {
    const texte = String(valeur)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, " ")
      .replace(/\n/g, " ");
    return '"' + texte + '"';
  }

  function cppNombre(valeur) {
    let texte = String(Number(valeur));
    if (!texte.includes(".") && !texte.includes("e") && !texte.includes("E")) {
      texte += ".0";
    }
    return texte;
  }

  /* --- JavaScript de la page de mesure ------------------------------- */

  function jsChaine(valeur) {
    return JSON.stringify(String(valeur))
      .replace(/<\//g, "<\\/")
      .replace(/\u2028/g, "\\u2028")
      .replace(/\u2029/g, "\\u2029");
  }

  function jsObjet(objet, cles) {
    return "{" + cles.map(function (cle) {
      return cle + ": " + jsChaine(objet[cle]);
    }).join(", ") + "}";
  }

  function jsListeObjets(objets, cles) {
    if (!objets || !objets.length) {
      return "[]";
    }
    const elements = objets.map(function (objet) {
      return jsObjet(objet, cles);
    });
    if (elements.length === 1) {
      return "[" + elements[0] + "]";
    }
    return "[\n" + elements.map(function (element) {
      return "    " + element;
    }).join(",\n") + "\n]";
  }

  function jsAxes(axes) {
    const axeX = (axes && axes[0]) || {};
    const axeY = (axes && axes[1]) || {};
    return "[{grandeur: " + jsChaine(axeX.grandeur || "")
      + ", unite: " + jsChaine(axeX.unite || "") + "},\n"
      + "            {grandeur: " + jsChaine(axeY.grandeur || "")
      + ", unite: " + jsChaine(axeY.unite || "") + "}]";
  }

  function construireJavascript(config) {
    const mode = config.mode;
    const declenchementFront = Boolean(
      config.arduino && config.arduino.declenchement_front
    );
    const stopPossible = Boolean(config.stop_possible) || declenchementFront;
    const lignes = [
      "// --- configuration générée par cree_interface_mesure ---",
      "var mode = " + jsChaine(mode) + ";",
      "",
      "var commandes = " + jsListeObjets(config.commandes, ["texte_bouton", "arduino"]) + ";"
    ];

    if (mode !== "commande") {
      lignes.push(
        "",
        "var series = " + jsListeObjets(config.series, ["grandeur", "unite"]) + ";",
        "",
        "var titre_graphe = " + jsChaine(config.titre_graphe) + ";",
        "var axes = " + jsAxes(config.axes) + ";",
        "",
        "var precision = " + entier(config.precision, 3) + ";",
        "var car_par_ligne = " + entier(config.car_par_ligne, 70) + ";",
        "var tableur = " + (config.tableur ? "true" : "false") + ";",
        "var tableau_masjuscule = " + (config.tableau_masjuscule ? "true" : "false") + ";"
      );
      if (mode === "temporel") {
        lignes.push(
          "var stop_possible = " + (stopPossible ? "true" : "false") + ";"
        );
      } else if (mode === "point") {
        lignes.push(
          "var abscisse_is_saisie = "
          + (config.abscisse_is_saisie ? "true" : "false") + ";"
        );
      }
    }

    return lignes.join("\n") + "\n";
  }

  /* --- Esquisse Arduino ---------------------------------------------- */

  function zone(nom, corps, indent) {
    indent = indent || "";
    return [indent + "// >>> ZONE UTILISATEUR : " + nom]
      .concat(corps)
      .concat([indent + "// <<< FIN ZONE UTILISATEUR : " + nom]);
  }

  function corpsUtilisateur(zones, nom, defaut) {
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        return texte.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    return defaut.slice();
  }

  const EXPRESSION_LECTURE_DEFAUT = "(?:analogRead\\(\\s*[A-Za-z0-9_]+\\s*\\)\\s*\\*\\s*VREF\\s*/\\s*ADC_MAX|analogRead\\(\\s*[A-Za-z0-9_]+\\s*\\)|digitalRead\\(\\s*[A-Za-z0-9_]+\\s*\\)|pulseIn\\(\\s*[A-Za-z0-9_]+\\s*,\\s*HIGH\\s*,\\s*30000\\s*\\))";
  const MOTIF_LECTURE_DEFAUT = new RegExp(
    "^return\\s+" + EXPRESSION_LECTURE_DEFAUT + "\\s*;\\s*$", "s"
  );
  const MOTIF_LECTURE_AFFECTEE = new RegExp(
    "^mesure_[A-Za-z0-9_]+\\s*=\\s*" + EXPRESSION_LECTURE_DEFAUT
    + "\\s*;\\s*return\\s+mesure_[A-Za-z0-9_]+\\s*;\\s*$",
    "s"
  );
  const MOTIF_BROCHE_RETOUR = /^([ \t]*(?:return\s+|mesure_[A-Za-z0-9_]+\s*=\s*)(?:analogRead|digitalRead|pulseIn)\(\s*)[A-Za-z0-9_]+/m;

  function estLectureDefaut(corps) {
    const texte = String(corps)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, "")
      .trim();
    return MOTIF_LECTURE_DEFAUT.test(texte)
      || MOTIF_LECTURE_AFFECTEE.test(texte);
  }

  function corpsLecture(zones, nom, type, constante, variable) {
    const expression = expressionLecture(constante, type);
    const defaut = variable
      ? [
        "  " + variable + " = " + expression + ";",
        "  return " + variable + ";"
      ]
      : ["  return " + expression + ";"];
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        if (estLecturePartagee(texte)) {
          return defaut;
        }
        let resultat = texte;
        if (estLectureDefaut(texte)) {
          resultat = texte.replace(
            MOTIF_BROCHE_RETOUR,
            function (tout, debut) { return debut + constante; }
          );
        }
        return resultat.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    return defaut;
  }

  function natureTuile(type) {
    if (typeof WS.natureTuile === "function") {
      return WS.natureTuile(type);
    }
    if (type === "voyant") {
      return "voyant";
    }
    if (type === "texte") {
      return "texte";
    }
    return "nombre";
  }

  function typeMesureTuile(tuile, pin) {
    const brut = (tuile && tuile.type_mesure !== undefined
      && tuile.type_mesure !== null)
      ? String(tuile.type_mesure).trim()
      : "";
    if (brut && Object.prototype.hasOwnProperty.call(WS.LIBELLES_TYPE, brut)) {
      return brut;
    }
    if (typeof WS.typeMesureParDefaut === "function") {
      return WS.typeMesureParDefaut(pin, tuile && tuile.type);
    }
    if (natureTuile(tuile && tuile.type) === "voyant") {
      return "numerique";
    }
    const texte = String(pin === undefined || pin === null ? "" : pin).trim();
    if (!texte || texte.charAt(0) === "A") {
      return WS.TYPE_PAR_DEFAUT;
    }
    return "numerique";
  }

  function preparerTuiles(etat, config) {
    let source = [];
    if (etat && Array.isArray(etat.tuiles) && etat.tuiles.length) {
      source = etat.tuiles;
    } else if (config && Array.isArray(config.tuiles)) {
      source = config.tuiles;
    }
    const definitions = [];
    const parCle = {};
    source.forEach(function (tuile) {
      if (!tuile || typeof tuile !== "object" || Array.isArray(tuile)) {
        return;
      }
      const cle = String(
        tuile.cle === undefined || tuile.cle === null ? "" : tuile.cle
      ).trim();
      if (!cle || !WS.MOTIF_CLE.test(cle)) {
        return;
      }
      const pin = String(
        tuile.arduino_pin === undefined || tuile.arduino_pin === null
          ? ""
          : tuile.arduino_pin
      ).trim();
      const pinValide = /^[A-Za-z0-9_]+$/.test(pin) ? pin : "";
      const nature = natureTuile(
        WS.LIBELLES_TUILE[tuile.type] ? tuile.type : WS.TYPE_TUILE_DEFAUT
      );
      let definition = parCle[cle];
      if (!definition) {
        definition = {
          cle: cle,
          pin: "",
          type: typeMesureTuile(tuile, ""),
          nature: nature,
          titre: String(tuile.titre === undefined || tuile.titre === null
            ? "" : tuile.titre).trim() || cle,
          unite: String(tuile.unite === undefined || tuile.unite === null
            ? "" : tuile.unite).trim()
        };
        parCle[cle] = definition;
        definitions.push(definition);
      }
      if (definition.nature !== "texte"
          && pinValide && !definition.pin) {
        definition.pin = pinValide;
        definition.type = typeMesureTuile(tuile, pinValide);
      }
    });
    const proprietaires = {};
    definitions.forEach(function (definition) {
      if (!definition.pin) {
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(
        proprietaires, definition.pin
      )) {
        proprietaires[definition.pin] = definition.cle;
        definition.proprietaire = definition.cle;
        definition.voiePartagee = false;
      } else {
        definition.proprietaire = proprietaires[definition.pin];
        definition.voiePartagee = true;
        definition.type = parCle[definition.proprietaire].type;
      }
    });
    return definitions;
  }

  const MOTIF_LECTURE_PARTAGEE = /^return\s+mesure_[A-Za-z0-9_]+\s*;\s*$/s;
  const MOTIF_RETOUR_MESURE = /(return\s+)mesure_[A-Za-z0-9_]+/;

  function estLecturePartagee(texte) {
    const nettoye = String(texte)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, "")
      .trim();
    return MOTIF_LECTURE_PARTAGEE.test(nettoye);
  }

  function corpsLecturePartagee(zones, nom, proprietaire) {
    const defaut = [
      "  // Même voie que " + proprietaire
        + " : mesure lue une seule fois par cycle.",
      "  return mesure_" + proprietaire + ";"
    ];
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        let resultat = texte;
        if (estLectureDefaut(texte)) {
          return defaut;
        }
        if (estLecturePartagee(texte)) {
          resultat = texte.replace(
            MOTIF_RETOUR_MESURE,
            function (tout, debut) {
              return debut + "mesure_" + proprietaire;
            }
          );
        }
        return resultat.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    return defaut;
  }

  function commentairesDisponibles(autres, cle) {
    const defaut = [];
    if (autres.length) {
      defaut.push(
        "  // Mesures disponibles : "
        + autres.map(function (autre) { return "mesure_" + autre; }).join(", ")
      );
    } else {
      defaut.push("  // Aucune autre mesure n'est disponible.");
    }
    return defaut;
  }

  function corpsCalcul(zones, nom, cle, disponibles) {
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        return texte.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    const autres = (disponibles || []).filter(function (autre) {
      return autre !== cle;
    });
    const defaut = commentairesDisponibles(autres, cle);
    defaut.push(
      "  // TODO : calculer la valeur à publier pour la clé " + cle + ".",
      "  // Tant que le résultat vaut NAN, cette clé n'est pas publiée.",
      "  return NAN;"
    );
    return defaut;
  }

  function corpsCalculTexte(zones, nom, cle, disponibles) {
    const autres = (disponibles || []).filter(function (autre) {
      return autre !== cle;
    });
    const defaut = commentairesDisponibles(autres, cle);
    defaut.push(
      "  // TODO : retourner le texte à publier pour la clé " + cle + ".",
      '  return "";'
    );
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        const nettoye = texte
          .replace(/\/\*[\s\S]*?\*\//g, " ")
          .replace(/\/\/[^\n]*/g, "")
          .trim();
        if (/^return\s+NAN\s*;\s*$/.test(nettoye)) {
          return defaut;
        }
        return texte.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    return defaut;
  }

  function corpsCalculSerie(zones, nom, cible, disponibles) {
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        return texte.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    const autres = (disponibles || []).filter(function (autre) {
      return autre !== cible;
    });
    const defaut = [];
    if (autres.length) {
      defaut.push(
        "  // Mesures disponibles : " + autres.join(", ")
      );
    } else {
      defaut.push("  // Aucune autre mesure n'est disponible.");
    }
    defaut.push(
      "  // TODO : calculer la valeur à publier pour la série "
      + cible.replace(/^mesure_serie_/, "") + ".",
      "  // Tant que le résultat vaut NAN, la valeur reste non finie.",
      "  return NAN;"
    );
    return defaut;
  }

  function corpsCalculAbscisse(zones, nom, disponibles) {
    if (zones && Object.prototype.hasOwnProperty.call(zones, nom)) {
      const texte = String(zones[nom]);
      if (texte.trim()) {
        return texte.replace(/\n+$/, "").split("\n");
      }
      return [];
    }
    const autres = (disponibles || []).filter(function (autre) {
      return autre !== "mesure_abscisse";
    });
    const defaut = [];
    if (autres.length) {
      defaut.push(
        "  // Mesures disponibles : " + autres.join(", ")
      );
    } else {
      defaut.push("  // Aucune autre mesure n'est disponible.");
    }
    defaut.push(
      "  // TODO : calculer la valeur de l'abscisse envoyée par l'Arduino.",
      "  // Tant que le résultat vaut NAN, la valeur reste non finie.",
      "  return NAN;"
    );
    return defaut;
  }

  function commentaireLigne(texte) {
    return String(texte === undefined || texte === null ? "" : texte)
      .replace(/\r?\n/g, " ")
      .replace(/\r/g, " ");
  }

  function nomFonctionCommande(commande) {
    let texte = String(commande).replace(/[^A-Za-z0-9_]/g, "_");
    texte = texte.replace(/^_+|_+$/g, "");
    if (!texte) {
      texte = "commande";
    }
    if (/^[0-9]/.test(texte)) {
      texte = "commande_" + texte;
    }
    return "action_" + texte;
  }

  function nomsFonctionsCommandes(commandes) {
    const noms = [];
    const utilises = new Set();
    commandes.forEach(function (commande) {
      const base = nomFonctionCommande(commande.arduino || "");
      let nom = base;
      let suffixe = 2;
      while (utilises.has(nom)) {
        nom = base + "_" + suffixe;
        suffixe += 1;
      }
      utilises.add(nom);
      noms.push(nom);
    });
    return noms;
  }

  function nombreParametre(valeur) {
    const texte = String(valeur === undefined || valeur === null ? "" : valeur)
      .trim().replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(texte)) {
      return null;
    }
    const nombre = Number(texte);
    return isFinite(nombre) ? nombre : null;
  }

  function parametreFirmware(commande) {
    const parametre = commande && commande.parametre;
    if (!parametre || typeof parametre !== "object" || Array.isArray(parametre)) {
      return null;
    }
    const variable = String(parametre.variable === undefined
      || parametre.variable === null ? "" : parametre.variable).trim();
    const defaut = nombreParametre(parametre.defaut);
    if (!variable || defaut === null) {
      return null;
    }
    const resultat = {
      libelle: String(parametre.libelle === undefined
        || parametre.libelle === null ? "" : parametre.libelle).trim(),
      variable: variable,
      unite: String(parametre.unite === undefined
        || parametre.unite === null ? "" : parametre.unite).trim(),
      defaut: defaut,
      min: null,
      max: null,
      pas: null
    };
    ["min", "max", "pas"].forEach(function (cle) {
      const brut = parametre[cle];
      if (brut === undefined || brut === null
          || String(brut).trim() === "") {
        return;
      }
      resultat[cle] = nombreParametre(brut);
    });
    return resultat;
  }

  function commandesFirmware(config, etat) {
    const etatCommandes = (etat && Array.isArray(etat.commandes))
      ? etat.commandes
      : null;
    if (etatCommandes) {
      const propres = [];
      etatCommandes.forEach(function (commande) {
        if (!commande || typeof commande !== "object"
            || Array.isArray(commande)) {
          return;
        }
        const texte = String(
          commande.texte_bouton === undefined || commande.texte_bouton === null
            ? "" : commande.texte_bouton
        ).trim();
        const arduino = String(
          commande.arduino === undefined || commande.arduino === null
            ? "" : commande.arduino
        ).trim();
        if (!texte || !arduino) {
          return;
        }
        const mode = commande.mode === "periodique"
          ? "periodique" : "unique";
        let intervalle = entier(
          commande.intervalle_ms, WS.INTERVALLE_DEFAUT
        );
        intervalle = Math.min(
          WS.INTERVALLE_MAX, Math.max(WS.INTERVALLE_MIN, intervalle)
        );
        propres.push((function () {
          const propre = {
            texte_bouton: texte,
            arduino: arduino,
            mode: mode,
            intervalle_ms: intervalle
          };
          const parametre = parametreFirmware(commande);
          if (parametre) {
            propre.parametre = parametre;
            propre.mode = "unique";
          }
          return propre;
        })());
      });
      if (propres.length
          || !(config.commandes && config.commandes.length)) {
        return propres;
      }
    }
    return (config.commandes || []).map(function (commande) {
      const mode = commande.mode === "periodique"
        ? "periodique" : "unique";
      let intervalle = entier(
        commande.intervalle_ms, WS.INTERVALLE_DEFAUT
      );
      intervalle = Math.min(
        WS.INTERVALLE_MAX, Math.max(WS.INTERVALLE_MIN, intervalle)
      );
      const propre = {
        texte_bouton: String(commande.texte_bouton || ""),
        arduino: String(commande.arduino || "").trim(),
        mode: mode,
        intervalle_ms: intervalle
      };
      const parametre = parametreFirmware(commande);
      if (parametre) {
        propre.parametre = parametre;
        propre.mode = "unique";
      }
      return propre;
    });
  }

  function lignesGlobalesTuiles(definitions, vref, adcMax, commandes) {
    const lignes = [];
    const utiliseTension = definitions.some(function (definition) {
      return definition.pin && definition.type === "tension";
    });
    if (utiliseTension) {
      lignes.push(
        "// --- conversion analogique-numérique ---",
        "const float VREF = " + cppNombre(vref) + ";",
        "const int ADC_MAX = " + adcMax + ";",
        ""
      );
    }
    if (definitions.some(function (definition) { return definition.pin; })) {
      lignes.push("// --- broches des tuiles ---");
      definitions.forEach(function (definition) {
        if (!definition.pin) {
          return;
        }
        let commentaire = definition.cle + " : "
          + WS.LIBELLES_TYPE[definition.type];
        if (definition.voiePartagee) {
          commentaire += " (même voie que " + definition.proprietaire + ")";
        }
        lignes.push(
          "const int PIN_" + definition.cle + " = " + definition.pin
          + ";  // " + commentaire
        );
      });
      lignes.push("");
    }
    const parametres = (commandes || []).filter(function (commande) {
      return commande && typeof commande === "object"
        && commande.parametre && typeof commande.parametre === "object"
        && !Array.isArray(commande.parametre);
    }).map(function (commande) {
      return commande.parametre;
    });
    if (parametres.length) {
      lignes.push("// --- paramètres des commandes ---");
      parametres.forEach(function (parametre) {
        let commentaire = parametre.libelle || parametre.variable;
        if (parametre.unite) {
          commentaire += " (" + parametre.unite + ")";
        }
        lignes.push(
          "float " + parametre.variable + " = "
          + cppNombre(parametre.defaut) + ";  // " + commentaire
        );
      });
      lignes.push("");
    }
    lignes.push("// --- mesures du cycle courant ---");
    definitions.forEach(function (definition) {
      if (definition.nature === "texte") {
        lignes.push('String mesure_' + definition.cle + ' = "";');
      } else {
        lignes.push("float mesure_" + definition.cle + " = NAN;");
      }
    });
    lignes.push(
      "",
      "// --- dialogue série non bloquant ---",
      "const unsigned long SILENCE_COMMANDE_MS = 100;",
      'String tampon_commande = "";',
      "unsigned long dernier_octet = 0;",
      "bool commande_en_cours = false;",
      "bool periodique_active = false;",
      "unsigned long intervalle_periodique = 1000;",
      "unsigned long dernier_cycle = 0;",
      ""
    );
    return lignes;
  }

  function lignesCorpsTuiles(definitions, commandes, zones) {
    const nomsFonctions = nomsFonctionsCommandes(commandes);
    const cles = definitions.map(function (definition) {
      return definition.cle;
    });
    const avecBroche = definitions.filter(function (definition) {
      return Boolean(definition.pin);
    });
    const proprietaires = avecBroche.filter(function (definition) {
      return !definition.voiePartagee;
    });
    const partagees = avecBroche.filter(function (definition) {
      return definition.voiePartagee;
    });
    const calculees = definitions.filter(function (definition) {
      return !definition.pin;
    });
    const lignes = [];

    if (commandes.length) {
      lignes.push("// --- actions des commandes ---");
      commandes.forEach(function (commande, indice) {
        lignes.push("void " + nomsFonctions[indice] + "() {");
        lignes.push.apply(lignes, zone(
          nomsFonctions[indice],
          corpsUtilisateur(zones, nomsFonctions[indice], [
            "  // TODO : action matérielle du bouton « "
            + commande.texte_bouton + " ».",
            "  // L'acquisition des tuiles est ajoutée automatiquement "
            + "après cette action."
          ]),
          "  "
        ));
        lignes.push("}", "");
      });
    }

    if (avecBroche.length) {
      lignes.push("// --- lecture des tuiles ---");
      avecBroche.forEach(function (definition) {
        const nom = "lire_" + definition.cle;
        lignes.push("float " + nom + "() {");
        if (definition.voiePartagee) {
          lignes.push.apply(lignes, zone(
            nom,
            corpsLecturePartagee(
              zones, nom, definition.proprietaire
            ),
            "  "
          ));
        } else {
          lignes.push.apply(lignes, zone(
            nom,
            corpsLecture(
              zones, nom, definition.type, "PIN_" + definition.cle,
              "mesure_" + definition.cle
            ),
            "  "
          ));
        }
        lignes.push("}", "");
      });
    }

    if (calculees.length) {
      lignes.push("// --- calcul des tuiles sans broche ---");
      calculees.forEach(function (definition) {
        const nom = "calculer_" + definition.cle;
        const texte = definition.nature === "texte";
        lignes.push((texte ? "String " : "float ") + nom + "() {");
        lignes.push.apply(lignes, zone(
          nom,
          texte
            ? corpsCalculTexte(zones, nom, definition.cle, cles)
            : corpsCalcul(zones, nom, definition.cle, cles),
          "  "
        ));
        lignes.push("}", "");
      });
    }

    if (definitions.some(function (definition) {
      return definition.nature === "texte";
    })) {
      lignes.push(
        "void publier_texte(const char *cle, String valeur) {",
        "  valeur.replace('\\r', ' ');",
        "  valeur.replace('\\n', ' ');",
        "  Serial.print(cle);",
        '  Serial.print("=");',
        "  Serial.println(valeur);",
        "}",
        ""
      );
    }

    lignes.push(
      "// --- acquisition et publication du cycle ---",
      "void acquerir_mesures() {"
    );
    proprietaires.concat(partagees).forEach(function (definition) {
      lignes.push(
        "  mesure_" + definition.cle + " = lire_" + definition.cle + "();"
      );
    });
    calculees.forEach(function (definition) {
      lignes.push(
        "  mesure_" + definition.cle + " = calculer_" + definition.cle + "();"
      );
    });
    lignes.push("}", "", "void publier_mesures() {");
    definitions.forEach(function (definition) {
      const mesure = "mesure_" + definition.cle;
      if (definition.nature === "texte") {
        lignes.push(
          "  publier_texte(" + cppChaine(definition.cle)
          + ", " + mesure + ");"
        );
        return;
      }
      if (definition.nature === "voyant") {
        lignes.push(
          "  if (isfinite(" + mesure + ")) {",
          "    Serial.print(" + cppChaine(definition.cle + "=") + ");",
          "    if (fabs(" + mesure + ") < 0.0005) {",
          '      Serial.println("arret");',
          "    } else if (fabs(" + mesure + " - 1.0) < 0.0005) {",
          '      Serial.println("marche");',
          "    } else if (fabs(" + mesure + " - 2.0) < 0.0005) {",
          '      Serial.println("alerte");',
          "    } else {",
          "      Serial.println(" + mesure + ", 3);",
          "    }",
          "  }"
        );
        return;
      }
      lignes.push(
        "  if (isfinite(" + mesure + ")) {",
        "    Serial.print(" + cppChaine(definition.cle + "=") + ");",
        "    Serial.println(" + mesure + ", 3);",
        "  }"
      );
    });
    lignes.push("}", "");

    lignes.push("void arreter_mesure() {");
    lignes.push.apply(lignes, zone(
      "arreter_mesure",
      corpsUtilisateur(zones, "arreter_mesure", [
        "  // TODO : actions exécutées à l'arrêt d'une commande périodique",
        "  // (relais, sortie de charge, moteur...)."
      ]),
      "  "
    ));
    lignes.push(
      "}",
      "",
      "void arreter_periodique() {",
      "  periodique_active = false;",
      "  arreter_mesure();",
      '  Serial.println("end");',
      "}",
      ""
    );
    const commandesParametrees = [];
    commandes.forEach(function (commande, indice) {
      if (commande.parametre && typeof commande.parametre === "object"
          && !Array.isArray(commande.parametre)) {
        commandesParametrees.push({ commande: commande, indice: indice });
      }
    });
    if (commandesParametrees.length) {
      lignes.push(
        "bool lire_nombre(String texte, float *resultat) {",
        "  texte.trim();",
        "  if (texte.length() == 0) {",
        "    return false;",
        "  }",
        "  bool point = false;",
        "  bool chiffre = false;",
        "  for (unsigned int i = 0; i < texte.length(); i++) {",
        "    char c = texte.charAt(i);",
        "    if (((c == '-') || (c == '+')) && (i == 0)) {",
        "      continue;",
        "    }",
        "    if ((c == '.') && !point) {",
        "      point = true;",
        "      continue;",
        "    }",
        "    if ((c < '0') || (c > '9')) {",
        "      return false;",
        "    }",
        "    chiffre = true;",
        "  }",
        "  if (!chiffre) {",
        "    return false;",
        "  }",
        "  *resultat = texte.toFloat();",
        "  return true;",
        "}",
        ""
      );
    }
    lignes.push(
      "void traiter_commande(String commande) {",
      '  if (commande == "stop") {',
      "    arreter_periodique();",
      "    return;",
      "  }"
    );
    commandesParametrees.forEach(function (entree) {
      const commande = entree.commande;
      const parametre = commande.parametre;
      const code = String(commande.arduino);
      const nomFonction = nomsFonctions[entree.indice];
      lignes.push(
        "  if (commande.startsWith(" + cppChaine(code + ":") + ")) {",
        "    float nombre;",
        "    if (!lire_nombre(commande.substring(" + (code.length + 1)
          + "), &nombre)) {",
        '      Serial.println("parametre invalide");',
        "      return;",
        "    }"
      );
      const bornes = [];
      if (parametre.min !== null && parametre.min !== undefined) {
        bornes.push("nombre < " + cppNombre(parametre.min));
      }
      if (parametre.max !== null && parametre.max !== undefined) {
        bornes.push("nombre > " + cppNombre(parametre.max));
      }
      if (bornes.length) {
        lignes.push(
          "    if (" + bornes.join(" || ") + ") {",
          '      Serial.println("parametre invalide");',
          "      return;",
          "    }"
        );
      }
      lignes.push(
        "    " + parametre.variable + " = nombre;",
        "    if (!periodique_active) {",
        "      acquerir_mesures();",
        "    }",
        '    Serial.println("parametre recu");',
        "    " + nomFonction + "();",
        "    return;",
        "  }"
      );
    });
    const commandesSimples = [];
    commandes.forEach(function (commande, indice) {
      if (!(commande.parametre && typeof commande.parametre === "object"
          && !Array.isArray(commande.parametre))) {
        commandesSimples.push({ commande: commande, indice: indice });
      }
    });
    commandesSimples.forEach(function (entree, position) {
      const commande = entree.commande;
      const mot = position === 0 ? "if" : "else if";
      lignes.push(
        "  " + mot + " (commande == " + cppChaine(commande.arduino) + ") {",
        "    if (periodique_active) {",
        "      arreter_periodique();",
        "    }",
        "    " + nomsFonctions[entree.indice] + "();",
        "    acquerir_mesures();",
        "    publier_mesures();"
      );
      if (commande.mode === "periodique") {
        lignes.push(
          "    periodique_active = true;",
          "    intervalle_periodique = "
          + entier(commande.intervalle_ms, WS.INTERVALLE_DEFAUT) + "UL;",
          "    dernier_cycle = millis();"
        );
      } else {
        lignes.push('    Serial.println("end");');
      }
      lignes.push("  }");
    });
    if (commandesSimples.length) {
      lignes.push(
        "  else {",
        '    Serial.println("commande non reconnue");',
        "  }"
      );
    } else {
      lignes.push('  Serial.println("commande non reconnue");');
    }
    lignes.push(
      "}",
      "",
      "void loop() {",
      "  while (Serial.available()) {",
      "    char c = Serial.read();",
      "    if ((c != '\\n') && (c != '\\r')) {",
      "      tampon_commande += c;",
      "      commande_en_cours = true;",
      "    }",
      "    dernier_octet = millis();",
      "  }",
      "  if (commande_en_cours",
      "      && (millis() - dernier_octet >= SILENCE_COMMANDE_MS)) {",
      "    String commande = tampon_commande;",
      '    tampon_commande = "";',
      "    commande_en_cours = false;",
      "    traiter_commande(commande);",
      "  }",
      "  if (!commande_en_cours && periodique_active",
      "      && (millis() - dernier_cycle >= intervalle_periodique)) {",
      "    dernier_cycle = millis();",
      "    acquerir_mesures();",
      "    publier_mesures();",
      "  }",
      "}",
      ""
    );
    return lignes;
  }

  function construireArduino(config, nomEsquisse, etat, zones) {
    zones = zones || {};
    const mode = config.mode;
    const series = config.series || [];
    const commandes = config.commandes || [];
    const ard = config.arduino || {};
    const vref = decimal(ard.vref, 5);
    const adcMax = entier(ard.adc_max, 1023);
    const reglages = ard.series || [];
    const abscissePin = String(ard.abscisse_pin || "").trim();
    const abscisseType = normaliserType(ard.abscisse_type);
    const dureeMs = entier(ard.duree_ms, 10000);
    const nPoints = entier(ard.points, 100);
    const rapide = Boolean(ard.rapide);
    const declenchementFront = Boolean(ard.declenchement_front);
    const declenchementPin = (
      String(ard.declenchement_pin || "").trim() || "2"
    ).replace(/\*\//g, "* /");
    const declenchementSens = ard.declenchement_sens === "descendant"
      ? "descendant"
      : "montant";
    const nomHtmlBrut = String(config.nom_html || "").trim();
    const nomHtml = (nomHtmlBrut
      ? (/\.html?$/i.test(nomHtmlBrut) ? nomHtmlBrut : nomHtmlBrut + ".html")
      : "").replace(/\*\//g, "* /");
    const nom = String(nomEsquisse || ard.nom || "esquisse").replace(/\*\//g, "* /");
    const abscisseArduino = mode === "point" && !config.abscisse_is_saisie;
    const avecStop = mode === "temporel"
      && (Boolean(config.stop_possible) || declenchementFront);
    const definitions = preparerTuiles(etat, config);
    const commandesFirmwareListe = mode === "commande"
      ? commandesFirmware(config, etat)
      : [];
    const avecParametre = commandesFirmwareListe.some(function (commande) {
      return commande.parametre && typeof commande.parametre === "object";
    });
    const avecTuiles = mode === "commande"
      && (definitions.length > 0 || avecParametre);
    const commandesTuiles = avecTuiles ? commandesFirmwareListe : [];

    const broches = series.map(function (serie, indice) {
      const reglage = (reglages[indice]
        && typeof reglages[indice] === "object"
        && !Array.isArray(reglages[indice])) ? reglages[indice] : null;
      let pin;
      if (reglage && Object.prototype.hasOwnProperty.call(reglage, "pin")
          && reglage.pin !== null && reglage.pin !== undefined) {
        pin = String(reglage.pin).trim();
      } else {
        pin = "A" + indice;
      }
      return [pin, normaliserType(reglage && reglage.type)];
    });
    const nbSeries = broches.length;
    const utiliseTension = broches.some(function (broche) {
      return Boolean(broche[0]) && broche[1] === "tension";
    }) || (abscisseArduino && Boolean(abscissePin)
      && abscisseType === "tension");

    const nomInterface = (nomHtml || nom + ".html")
      .replace(/\.html?$/i, "");
    const lignes = [
      "/* ------------------------------------------------------------------",
      " * Esquisse Arduino générée par cree_interface_mesure",
      " * Interface : " + nomInterface,
      " * Esquisse : " + nom,
      " * Mode : " + mode,
      " *",
      " * Les parties marquées TODO sont à adapter au montage réel",
      " * avant le téléversement.",
      " * ------------------------------------------------------------------ */",
      ""
    ];

    lignes.push("/*");
    lignes.push(WS.MARQUEUR_JSON_DEBUT);
    const donnees = Object.assign({}, etat || {});
    if (donnees.version_esquisse === undefined) {
      donnees.version_esquisse = WS.VERSION_ESQUISSE;
    }
    const json = JSON.stringify(donnees, null, 2).replace(/\*\//g, "*\\/");
    lignes.push.apply(lignes, json.split("\n"));
    lignes.push(WS.MARQUEUR_JSON_FIN);
    lignes.push("*/", "");

    lignes.push("// --- code global (includes, constantes, objets) ---");
    lignes.push.apply(lignes, zone("global", corpsUtilisateur(zones, "global", [
      "// Place ici les includes, constantes ou objets nécessaires",
      "// au montage (ex. : #include <Servo.h>)."
    ])));
    lignes.push("");

    if (mode !== "commande") {
      if (utiliseTension) {
        lignes.push(
          "// --- conversion analogique-numérique ---",
          "const float VREF = " + cppNombre(vref) + ";",
          "const int ADC_MAX = " + adcMax + ";",
          ""
        );
      }
      if (broches.some(function (broche) { return Boolean(broche[0]); })) {
        lignes.push("// --- broches des séries mesurées ---");
        broches.forEach(function (broche, indice) {
          if (!broche[0]) {
            return;
          }
          const serie = series[indice] || {};
          let commentaire = String(serie.grandeur || "");
          if (serie.unite) {
            commentaire += " (" + serie.unite + ")";
          }
          if (broche[1] !== "tension") {
            commentaire += " - " + WS.LIBELLES_TYPE[broche[1]];
          }
          lignes.push(
            "const int PIN_SERIE_" + (indice + 1) + " = " + broche[0]
            + ";  // " + commentaire
          );
        });
      }
      if (abscisseArduino && abscissePin) {
        if (broches.some(function (broche) { return Boolean(broche[0]); })) {
          lignes.push("");
        }
        lignes.push(
          "// --- broche de l'abscisse envoyée par l'Arduino ---",
          "const int PIN_ABSCISSE = " + abscissePin + ";"
        );
      }
      lignes.push(
        "",
        "// --- mesures du cycle courant ---"
      );
      if (abscisseArduino) {
        lignes.push("float mesure_abscisse = NAN;");
      }
      for (let indice = 1; indice <= nbSeries; indice += 1) {
        lignes.push("float mesure_serie_" + indice + " = NAN;");
      }
      lignes.push("");
    } else if (avecTuiles) {
      lignes.push.apply(
        lignes,
        lignesGlobalesTuiles(
          definitions, vref, adcMax, commandesTuiles
        )
      );
    }

    if (mode === "temporel") {
      lignes.push(
        "// --- acquisition temporelle ---",
        "const unsigned long DUREE_MS = " + dureeMs + ";",
        "const int N_POINTS = " + nPoints + ";",
        "// intervalle en microsecondes : multiplier avant de diviser",
        "// évite d'arrondir une durée inférieure à 1 ms (ex. 250 ms / 100)",
        "const unsigned long INTERVALLE_US = DUREE_MS * 1000UL / N_POINTS;",
        "// le temps est envoyé en secondes pour l'axe t (s)",
        "// (si DUREE_MS * 1000 < N_POINTS, les mesures s'enchaînent sans attente)",
        ""
      );
      if (rapide) {
        const octets = nPoints * (4 + 4 * Math.max(1, nbSeries));
        lignes.push(
          "// Mémoire estimée pour l'acquisition rapide : " + octets + " octets."
        );
        if (octets > 1600) {
          lignes.push(
            "// ATTENTION : réduis N_POINTS ou le nombre de séries "
            + "(RAM limitée sur Arduino Uno)."
          );
        }
        lignes.push("");
      }
    }

    lignes.push(
      "void setup() {",
      "  Serial.begin(9600);"
    );
    lignes.push.apply(lignes, zone(
      "setup",
      corpsUtilisateur(zones, "setup", [
        "  // TODO : initialisations matérielles exécutées au démarrage.",
        "  // Exemple : pinMode(PIN_LED_ROUGE, OUTPUT);"
      ]),
      "  "
    ));
    lignes.push(
      "  delay(1);",
      "}"
    );
    if (!avecTuiles) {
      lignes.push(
        "",
        "String lire_commande() {",
        "  // La page HTML n'envoie pas de fin de ligne : on attend un court",
        "  // silence après le dernier caractère reçu.",
        '  String commande = "";',
        "  unsigned long dernier = millis();",
        "  while (millis() - dernier < 100) {",
        "    if (Serial.available()) {",
        "      char c = Serial.read();",
        "      if ((c != '\\n') && (c != '\\r')) {",
        "        commande += c;",
        "      }",
        "      dernier = millis();",
        "    }",
        "  }",
        "  return commande;",
        "}",
        ""
      );
    } else {
      lignes.push("");
    }

    if (avecStop) {
      lignes.push(
        'String tampon_serie = "";',
        "",
        "bool commande_stop_recue() {",
        "  while (Serial.available()) {",
        "    char c = Serial.read();",
        "    if ((c != '\\n') && (c != '\\r')) {",
        "      tampon_serie += c;",
        "    }",
        "  }",
        '  bool stop = (tampon_serie.indexOf("stop") != -1);',
        "  if (stop || (tampon_serie.length() > 16)) {",
        '    tampon_serie = "";',
        "  }",
        "  return stop;",
        "}",
        ""
      );
    }

    if (mode !== "commande") {
      const mesuresDisponibles = [];
      if (abscisseArduino) {
        mesuresDisponibles.push("mesure_abscisse");
      }
      broches.forEach(function (broche, indice) {
        mesuresDisponibles.push("mesure_serie_" + (indice + 1));
      });
      const seriesPhysiques = [];
      const seriesCalculees = [];
      broches.forEach(function (broche, indice) {
        if (broche[0]) {
          seriesPhysiques.push(indice);
        } else {
          seriesCalculees.push(indice);
        }
      });

      lignes.push("// --- lecture et calcul des séries ---");
      broches.forEach(function (broche, indice) {
        const numero = indice + 1;
        const serie = series[indice] || {};
        let commentaire = String(serie.grandeur || "");
        if (serie.unite) {
          commentaire += " (" + serie.unite + ")";
        }
        if (broche[0]) {
          lignes.push("float lire_serie_" + numero + "() {");
          if (commentaire) {
            lignes.push("  // " + commentaire);
          }
          lignes.push.apply(lignes, zone(
            "lire_serie_" + numero,
            corpsLecture(
              zones,
              "lire_serie_" + numero,
              broche[1],
              "PIN_SERIE_" + numero,
              "mesure_serie_" + numero
            ),
            "  "
          ));
        } else {
          lignes.push("float calculer_serie_" + numero + "() {");
          if (commentaire) {
            lignes.push("  // " + commentaire);
          }
          lignes.push.apply(lignes, zone(
            "calculer_serie_" + numero,
            corpsCalculSerie(
              zones,
              "calculer_serie_" + numero,
              "mesure_serie_" + numero,
              mesuresDisponibles
            ),
            "  "
          ));
        }
        lignes.push("}", "");
      });

      if (abscisseArduino) {
        if (abscissePin) {
          lignes.push(
            "// --- lecture de l'abscisse ---",
            "float lire_abscisse() {"
          );
          lignes.push.apply(lignes, zone(
            "lire_abscisse",
            corpsLecture(
              zones, "lire_abscisse", abscisseType, "PIN_ABSCISSE",
              "mesure_abscisse"
            ),
            "  "
          ));
        } else {
          lignes.push(
            "// --- calcul de l'abscisse ---",
            "float calculer_abscisse() {"
          );
          lignes.push.apply(lignes, zone(
            "calculer_abscisse",
            corpsCalculAbscisse(
              zones, "calculer_abscisse", mesuresDisponibles
            ),
            "  "
          ));
        }
        lignes.push("}", "");
      }

      lignes.push(
        "// --- acquisition du cycle ---",
        "void acquerir_mesures() {"
      );
      if (abscisseArduino && abscissePin) {
        lignes.push("  mesure_abscisse = lire_abscisse();");
      }
      seriesPhysiques.forEach(function (indice) {
        const numero = indice + 1;
        lignes.push(
          "  mesure_serie_" + numero + " = lire_serie_" + numero + "();"
        );
      });
      if (abscisseArduino && !abscissePin) {
        lignes.push("  mesure_abscisse = calculer_abscisse();");
      }
      seriesCalculees.forEach(function (indice) {
        const numero = indice + 1;
        lignes.push(
          "  mesure_serie_" + numero + " = calculer_serie_" + numero + "();"
        );
      });
      lignes.push("}", "");
    }

    if (mode !== "commande") {
      lignes.push(
        "// --- déclenchement de la mesure ---",
        "void declencher_mesure(String commande) {"
      );
      lignes.push.apply(lignes, zone("declencher_mesure", corpsUtilisateur(
        zones,
        "declencher_mesure",
        [
          "  // TODO : placer ici le code exécuté avant chaque mesure",
          "  // (mode point) ou avant chaque acquisition (mode temporel).",
          "  //",
          "  // Capteur à ultrasons :",
          "  // pinMode(PIN_TRIGGER, OUTPUT);",
          "  // digitalWrite(PIN_TRIGGER, HIGH);",
          "  // delayMicroseconds(10);",
          "  // digitalWrite(PIN_TRIGGER, LOW);",
          "  // pinMode(PIN_TRIGGER, INPUT);",
          "  //",
          "  // Charge d'un condensateur :",
          "  // pinMode(PIN_CONDENSATEUR, OUTPUT);",
          '  // if (commande == "charge") {',
          "  //   digitalWrite(PIN_CONDENSATEUR, HIGH);",
          "  // } else {",
          "  //   digitalWrite(PIN_CONDENSATEUR, LOW);",
          "  // }"
        ]
      ), "  "));
      lignes.push(
        "}",
        "",
        "// --- arrêt de la mesure ---",
        "void arreter_mesure(String commande) {"
      );
      lignes.push.apply(lignes, zone("arreter_mesure", corpsUtilisateur(
        zones,
        "arreter_mesure",
        [
          "  // TODO : actions exécutées après la mesure.",
          "  // Exemple : sortie de charge remise à l'état bas.",
          "  // digitalWrite(PIN_CONDENSATEUR, LOW);"
        ]
      ), "  "));
      lignes.push("}", "");
    }

    if (mode === "temporel" && declenchementFront) {
      const frontMontant = declenchementSens !== "descendant";
      const conditionFront = frontMontant
        ? "etat_precedent == LOW && etat_courant == HIGH"
        : "etat_precedent == HIGH && etat_courant == LOW";
      const libelleFront = frontMontant
        ? "front montant (0 -> 1)"
        : "front descendant (1 -> 0)";
      lignes.push(
        "// --- attente du déclenchement ---",
        "bool attendre_declenchement() {",
        "  bool ok = true;"
      );
      lignes.push.apply(lignes, zone(
        "attendre_declenchement",
        corpsUtilisateur(zones, "attendre_declenchement", [
          "  // Attente d'un " + libelleFront + " sur l'entrée.",
          "  // Le niveau au repos est fixé par le montage "
          + "(pas de pull-up interne).",
          "  const int pin_declenchement = " + declenchementPin + ";",
          "  pinMode(pin_declenchement, INPUT);",
          "  bool etat_precedent = digitalRead(pin_declenchement);",
          "  while (ok) {",
          "    bool etat_courant = digitalRead(pin_declenchement);",
          "    if (" + conditionFront + ") {",
          "      break;",
          "    }",
          "    etat_precedent = etat_courant;",
          "    if (commande_stop_recue()) {",
          "      ok = false;",
          "    }",
          "  }"
        ]),
        "  "
      ));
      lignes.push("  return ok;", "}", "");
    }

    if (mode === "point") {
      lignes.push(
        "void envoyer_mesure(String commande) {",
        "  declencher_mesure(commande);",
        "  acquerir_mesures();",
        ""
      );
      const morceaux = [];
      if (abscisseArduino) {
        morceaux.push("String(mesure_abscisse, 3)");
      }
      for (let indice = 1; indice <= nbSeries; indice += 1) {
        morceaux.push("String(mesure_serie_" + indice + ", 3)");
      }
      lignes.push('  Serial.println(' + morceaux.join(' + "," + ') + ");");
      lignes.push("  arreter_mesure(commande);");
      lignes.push("}", "");
    } else if (mode === "temporel") {
      lignes.push("void faire_acquisition(String commande) {");
      if (declenchementFront) {
        lignes.push(
          "  if (!attendre_declenchement()) {",
          '    Serial.println("end");',
          "    return;",
          "  }"
        );
      }
      lignes.push(
        "  declencher_mesure(commande);",
        ""
      );

      if (rapide) {
        lignes.push("  unsigned long temps[N_POINTS];");
        for (let indice = 1; indice <= nbSeries; indice += 1) {
          lignes.push("  float valeurs_" + indice + "[N_POINTS];");
        }
        lignes.push(
          "  int n = 0;",
          "  unsigned long debut = micros();",
          "",
          "  for (int i = 0; i < N_POINTS; i++) {",
          "    unsigned long echeance = (unsigned long)i * INTERVALLE_US;",
          "    while (micros() - debut < echeance) { }",
          "    temps[n] = micros() - debut;",
          "    acquerir_mesures();"
        );
        for (let indice = 1; indice <= nbSeries; indice += 1) {
          lignes.push(
            "    valeurs_" + indice + "[n] = mesure_serie_" + indice + ";"
          );
        }
        lignes.push("    n = n + 1;");
        if (avecStop) {
          lignes.push(
            "    if (commande_stop_recue()) {",
            "      break;",
            "    }"
          );
        }
        lignes.push(
          "  }",
          "",
          "  for (int i = 0; i < n; i++) {",
          "    Serial.print(temps[i] / 1000000.0, 4);"
        );
        for (let indice = 1; indice <= nbSeries; indice += 1) {
          lignes.push(
            '    Serial.print(",");',
            "    Serial.print(valeurs_" + indice + "[i], 3);"
          );
        }
        lignes.push("    Serial.println();", "  }");
      } else {
        lignes.push(
          "  unsigned long debut = millis();",
          "",
          "  for (int i = 0; i < N_POINTS; i++) {",
          "    unsigned long echeance = (unsigned long)i * INTERVALLE_US / 1000UL;"
        );
        if (avecStop) {
          lignes.push(
            "    while (millis() - debut < echeance) {",
            "      if (commande_stop_recue()) {",
            "        arreter_mesure(commande);",
            '        Serial.println("end");',
            "        return;",
            "      }",
            "    }"
          );
        } else {
          lignes.push("    while (millis() - debut < echeance) { }");
        }
        lignes.push(
          "",
          "    unsigned long t_ms = millis() - debut;",
          "    acquerir_mesures();",
          "",
          "    Serial.print(t_ms / 1000.0, 4);"
        );
        for (let indice = 1; indice <= nbSeries; indice += 1) {
          lignes.push(
            '    Serial.print(",");',
            "    Serial.print(mesure_serie_" + indice + ", 3);"
          );
        }
        lignes.push("    Serial.println();", "  }");
      }

      lignes.push(
        "  arreter_mesure(commande);",
        '  Serial.println("end");',
        "}",
        ""
      );
    }

    if (mode === "commande") {
      if (avecTuiles) {
        lignes.push.apply(
          lignes,
          lignesCorpsTuiles(definitions, commandesTuiles, zones)
        );
      } else {
        const nomsFonctions = nomsFonctionsCommandes(commandes);
        if (commandes.length) {
          lignes.push("// --- actions des commandes ---");
          commandes.forEach(function (commande, indice) {
            lignes.push("void " + nomsFonctions[indice] + "() {");
            lignes.push.apply(lignes, zone(
              nomsFonctions[indice],
              corpsUtilisateur(zones, nomsFonctions[indice], [
                "  // TODO : action matérielle du bouton « "
                + commande.texte_bouton + " ».",
                "  // Cette fonction doit envoyer la réponse attendue par la page.",
                '  Serial.println("OK");'
              ]),
              "  "
            ));
            lignes.push("}", "");
          });
        }
        lignes.push(
          "void loop() {",
          "  if (!Serial.available()) {",
          "    return;",
          "  }",
          "  String commande = lire_commande();"
        );
        if (commandes.length) {
          commandes.forEach(function (commande, indice) {
            const mot = indice === 0 ? "if" : "else if";
            lignes.push(
              "  " + mot + " (commande == " + cppChaine(commande.arduino) + ") {",
              "    " + nomsFonctions[indice] + "();",
              "  }"
            );
          });
          lignes.push(
            "  else {",
            '    Serial.println("commande non reconnue");',
            "  }"
          );
        } else {
          lignes.push(
            "  // TODO : ajouter ici le traitement des commandes",
            '  Serial.println("commande non reconnue");'
          );
        }
        lignes.push("}", "");
      }
    } else {
      lignes.push(
        "void loop() {",
        "  if (!Serial.available()) {",
        "    return;",
        "  }",
        "  String commande = lire_commande();"
      );
      if (commandes.length) {
        commandes.forEach(function (commande, indice) {
          const mot = indice === 0 ? "if" : "else if";
          lignes.push(
            "  " + mot + " (commande == " + cppChaine(commande.arduino) + ") {"
          );
          if (mode === "point") {
            lignes.push("    envoyer_mesure(commande);");
          } else {
            lignes.push("    faire_acquisition(commande);");
          }
          lignes.push("  }");
        });
        lignes.push(
          "  else {",
          '    Serial.println("commande non reconnue");',
          "  }"
        );
      } else {
        lignes.push('  Serial.println("commande non reconnue");');
      }
      lignes.push("}", "");
    }

    return lignes.join("\n");
  }

  /* --- Coloration syntaxique ----------------------------------------- */

  const MOTIF_JS_SOURCE = /(?<commentaire>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<chaine>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(?<nombre>\b(?:0[xX][0-9A-Fa-f]+|0[bB][01]+|0[oO][0-7]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|(?<motcle>\b(?:var|let|const|function|return|if|else|for|while|do|switch|case|break|continue|new|delete|typeof|instanceof|in|of|class|extends|super|this|try|catch|finally|throw|async|await|yield|import|export|from|default|static)\b)|(?<litteral>\b(?:true|false|null|undefined|NaN|Infinity)\b)/g;

  const MOTIF_CPP_SOURCE = /(?<commentaire>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<chaine>"(?:\\.|[^"\\\n])*")|(?<preproc>^[ \t]*#[ \t]*\w+)|(?<nombre>\b(?:0[xX][0-9A-Fa-f]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|(?<motcle>\b(?:void|setup|loop|if|else|for|while|do|switch|case|break|continue|return|const|unsigned|signed|long|short|int|float|double|bool|boolean|char|byte|String|true|false|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|analogRead|analogWrite|digitalRead|digitalWrite|pinMode|delay|delayMicroseconds|millis|micros|Serial|begin|available|read|print|println|indexOf|length)\b)|(?<litteral>\b(?:NULL|nullptr)\b)/gm;

  const GROUPES = ["commentaire", "chaine", "preproc", "nombre", "motcle", "litteral"];

  function echapper(texte) {
    return texte
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function coloriser(texte, langage) {
    const source = langage === "cpp" ? MOTIF_CPP_SOURCE : MOTIF_JS_SOURCE;
    const motif = new RegExp(source.source, source.flags);
    let html = "";
    let dernier = 0;
    let correspondance = motif.exec(texte);

    while (correspondance !== null) {
      if (correspondance.index > dernier) {
        html += echapper(texte.slice(dernier, correspondance.index));
      }
      const groupe = correspondance.groups || {};
      const categorie = GROUPES.find(function (nom) {
        return groupe[nom] !== undefined;
      });
      const morceau = echapper(correspondance[0]);
      if (categorie) {
        html += '<span class="' + categorie + '">' + morceau + "</span>";
      } else {
        html += morceau;
      }
      dernier = motif.lastIndex;
      correspondance = motif.exec(texte);
    }

    html += echapper(texte.slice(dernier));
    return html;
  }

  /* --- Export --------------------------------------------------------- */

  WS.construireJavascript = construireJavascript;
  WS.construireArduino = construireArduino;
  WS.coloriser = coloriser;
  WS.normaliserType = normaliserType;
})(window.WebSciences);
