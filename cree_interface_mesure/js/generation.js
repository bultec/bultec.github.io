/* =====================================================================
   Génération des fichiers, validation, import/export et accès disque.
   ===================================================================== */

window.WebSciences = window.WebSciences || {};

(function (WS) {
  "use strict";

  const MOTIF_ZONE_DEBUT = /^\s*\/\/\s*>>>\s*ZONE UTILISATEUR\s*:\s*([A-Za-z0-9_]+)\s*$/;
  const MOTIF_ZONE_FIN = /^\s*\/\/\s*<<<\s*FIN ZONE UTILISATEUR\s*:\s*([A-Za-z0-9_]+)\s*$/;
  const EXPRESSION_LECTURE_DEFAUT = "(?:analogRead\\(\\s*([A-Za-z0-9_]+)\\s*\\)\\s*\\*\\s*VREF\\s*/\\s*ADC_MAX|analogRead\\(\\s*([A-Za-z0-9_]+)\\s*\\)|digitalRead\\(\\s*([A-Za-z0-9_]+)\\s*\\)|pulseIn\\(\\s*([A-Za-z0-9_]+)\\s*,\\s*HIGH\\s*,\\s*30000\\s*\\))";
  const MOTIF_LECTURE_DEFAUT = new RegExp(
    "^return\\s+" + EXPRESSION_LECTURE_DEFAUT + "\\s*;\\s*$", "s"
  );
  const MOTIF_LECTURE_AFFECTEE = new RegExp(
    "^mesure_[A-Za-z0-9_]+\\s*=\\s*" + EXPRESSION_LECTURE_DEFAUT
    + "\\s*;\\s*return\\s+mesure_[A-Za-z0-9_]+\\s*;\\s*$",
    "s"
  );
  const PIN_VALIDE = /^[A-Za-z0-9_]+$/;
  const NOM_ESQUISSE_VALIDE = /^[A-Za-z0-9_.-]+$/;
  const MOTS_RESERVES_C = {};
  (
    "alignas alignof and and_eq asm auto bitand bitor bool boolean break "
    + "byte case catch char class compl const constexpr continue default "
    + "delete do double dynamic_cast else enum explicit export extern false "
    + "float for friend goto if inline int long mutable namespace new "
    + "noexcept not not_eq nullptr operator or or_eq private protected "
    + "public register reinterpret_cast return short signed sizeof static "
    + "static_assert static_cast struct switch template this thread_local "
    + "throw true try typedef typeid typename union unsigned using virtual "
    + "void volatile wchar_t while word xor xor_eq"
  ).split(" ").forEach(function (mot) {
    MOTS_RESERVES_C[mot] = true;
  });

  function nombreParametre(valeur) {
    const texte = String(valeur === undefined || valeur === null ? "" : valeur)
      .trim().replace(",", ".");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(texte)) {
      return null;
    }
    const nombre = Number(texte);
    return isFinite(nombre) ? nombre : null;
  }

  function validerParametreCommande(commande, indice, variables) {
    const parametre = commande.parametre;
    if (!parametre || typeof parametre !== "object" || Array.isArray(parametre)) {
      throw new Error(
        "Le paramètre de la commande " + indice + " est invalide."
      );
    }
    if (String(commande.mode === undefined || commande.mode === null
      ? "unique" : commande.mode) !== "unique") {
      throw new Error(
        "La commande " + indice + " avec paramètre doit être de mode "
        + "« unique »."
      );
    }
    const code = String(commande.arduino === undefined
      || commande.arduino === null ? "" : commande.arduino).trim();
    if (!code) {
      throw new Error(
        "La commande " + indice + " avec paramètre n'a pas de code Arduino."
      );
    }
    if (code.indexOf(":") !== -1) {
      throw new Error(
        "Le code Arduino de la commande " + indice + " avec paramètre ne "
        + "doit pas contenir « : »."
      );
    }
    if (code === "stop") {
      throw new Error(
        "Le code « stop » est réservé à l'arrêt des commandes périodiques."
      );
    }
    const type = String(parametre.type === undefined || parametre.type === null
      || parametre.type === "" ? "nombre" : parametre.type).trim();
    if (type !== "nombre") {
      throw new Error(
        "Le type du paramètre de la commande " + indice
        + " doit être « nombre »."
      );
    }
    const variable = String(parametre.variable === undefined
      || parametre.variable === null ? "" : parametre.variable).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)
        || MOTS_RESERVES_C[variable]) {
      throw new Error(
        "La variable du paramètre de la commande " + indice + " est "
        + "invalide : lettres, chiffres ou soulignés, sans commencer par "
        + "un chiffre ni être un mot réservé."
      );
    }
    if (variables[variable]) {
      throw new Error(
        "La variable « " + variable + " » du paramètre est utilisée "
        + "plusieurs fois."
      );
    }
    variables[variable] = true;

    function nombreRequis(cle, libelle) {
      const brut = parametre[cle];
      const texte = String(brut === undefined || brut === null ? "" : brut)
        .trim();
      const valeur = nombreParametre(texte);
      if (valeur === null) {
        throw new Error(
          libelle + " du paramètre de la commande " + indice
          + " doit être un nombre."
        );
      }
      return valeur;
    }

    function nombreOptionnel(cle, libelle) {
      const brut = parametre[cle];
      if (brut === undefined || brut === null || String(brut).trim() === "") {
        return null;
      }
      return nombreRequis(cle, libelle);
    }

    const defaut = nombreRequis("defaut", "La valeur par défaut");
    const minimum = nombreOptionnel("min", "Le minimum");
    const maximum = nombreOptionnel("max", "Le maximum");
    const pas = nombreOptionnel("pas", "Le pas");
    if (pas !== null && pas <= 0) {
      throw new Error(
        "Le pas du paramètre de la commande " + indice
        + " doit être strictement positif."
      );
    }
    if (minimum !== null && maximum !== null && minimum > maximum) {
      throw new Error(
        "Pour le paramètre de la commande " + indice + ", le minimum doit "
        + "être inférieur ou égal au maximum."
      );
    }
    if (minimum !== null && defaut < minimum) {
      throw new Error(
        "La valeur par défaut du paramètre de la commande " + indice
        + " doit être supérieure ou égale au minimum."
      );
    }
    if (maximum !== null && defaut > maximum) {
      throw new Error(
        "La valeur par défaut du paramètre de la commande " + indice
        + " doit être inférieure ou égale au maximum."
      );
    }
  }

  function validerParametresCommandes(commandes) {
    const variables = {};
    let aParametre = false;
    (Array.isArray(commandes) ? commandes : []).forEach(function (commande,
      index) {
      if (!commande || typeof commande !== "object"
          || Array.isArray(commande)) {
        return;
      }
      if (commande.parametre !== undefined && commande.parametre !== null) {
        aParametre = true;
        validerParametreCommande(commande, index + 1, variables);
      }
    });
    return aParametre;
  }

  let repertoire = null;

  /* --- Validation ---------------------------------------------------- */

  function validerNomSortie(nom, defaut) {
    let resultat = String(nom === undefined || nom === null ? "" : nom).trim();
    if (!resultat) {
      if (defaut) {
        resultat = defaut;
      } else {
        throw new Error("Indique un nom de sortie.");
      }
    }
    if (/[\\/:*?"<>|]/.test(resultat)) {
      throw new Error(
        "Le nom de sortie ne doit pas contenir de chemin ni de "
        + "caractères interdits."
      );
    }
    if (/[. ]$/.test(resultat)) {
      throw new Error(
        "Le nom de sortie ne doit pas se terminer par un point "
        + "ou un espace."
      );
    }
    return resultat;
  }

  function nomFichierHtml(nom, defaut) {
    let resultat = validerNomSortie(nom, defaut);
    if (!/\.html?$/i.test(resultat)) {
      resultat += ".html";
    }
    return resultat;
  }

  function nomConfigurationJSON(nomSortie, defaut) {
    const nom = validerNomSortie(nomSortie, defaut || WS.NOM_SORTIE_DEFAUT);
    return nom.replace(/\.[^./\\]*$/, "") + ".json";
  }

  function validerConfig(config) {
    const mode = config.mode;
    if (WS.MODES.indexOf(mode) === -1) {
      throw new Error("Mode inconnu : " + mode + ".");
    }
    validerParametresCommandes(config.commandes);
    if (mode === "commande") {
      return;
    }
    if (!config.series || !config.series.length) {
      throw new Error("Ajoute au moins une série de mesures.");
    }
    if (!config.commandes || !config.commandes.length) {
      throw new Error("Ajoute au moins une commande Arduino.");
    }
    const axeX = config.axes[0] || {};
    const axeY = config.axes[1] || {};
    if (!String(axeX.grandeur || "").trim()) {
      throw new Error("Renseigne la grandeur de l'axe X.");
    }
    if (!String(axeY.grandeur || "").trim()) {
      throw new Error("Renseigne la grandeur de l'axe Y.");
    }
  }

  function validerArduino(config) {
    const ard = config.arduino || {};

    const nom = String(ard.nom || "");
    if (nom) {
      const valide = NOM_ESQUISSE_VALIDE.test(nom)
        && /[A-Za-z0-9]/.test(nom)
        && !nom.startsWith(".")
        && !nom.endsWith(".");
      if (!valide) {
        throw new Error(
          "Le nom de l'esquisse ne peut contenir que des lettres, "
          + "des chiffres, des points, des tirets et des soulignés "
          + "(sans point au début ni à la fin)."
        );
      }
    }

    if (config.mode === "commande") {
      return;
    }

    if (config.mode === "point" && !config.abscisse_is_saisie) {
      const abscissePin = String(ard.abscisse_pin || "").trim();
      if (abscissePin && !PIN_VALIDE.test(abscissePin)) {
        throw new Error(
          "La broche de l'abscisse est invalide : lettres, chiffres "
          + "ou soulignés uniquement."
        );
      }
    }

    if (config.mode === "temporel" && ard.declenchement_front) {
      const pinBrut = ard.declenchement_pin;
      const declenchementPin = String(
        pinBrut === undefined || pinBrut === null ? "2" : pinBrut
      ).trim();
      if (!declenchementPin) {
        throw new Error("Renseigne la broche de déclenchement.");
      }
      if (!PIN_VALIDE.test(declenchementPin)) {
        throw new Error(
          "La broche de déclenchement est invalide : lettres, chiffres "
          + "ou soulignés uniquement."
        );
      }
      const sensBrut = ard.declenchement_sens;
      const sens = String(
        sensBrut === undefined || sensBrut === null ? "montant" : sensBrut
      );
      if (sens !== "montant" && sens !== "descendant") {
        throw new Error(
          "Le sens du déclenchement doit être « montant » ou "
          + "« descendant »."
        );
      }
    }

    (ard.series || []).forEach(function (reglage, indice) {
      const pin = String((reglage && reglage.pin) || "").trim();
      if (pin && !PIN_VALIDE.test(pin)) {
        throw new Error(
          "La broche de la série " + (indice + 1) + " est invalide : "
          + "lettres, chiffres ou soulignés uniquement."
        );
      }
    });
  }

  /* --- Construction de la page --------------------------------------- */

  function construirePage(config, codeJavascript) {
    const modele = WS.MODELE_PAGE;
    const marqueur = WS.MARQUEUR_PAGE;
    if (typeof modele !== "string" || !marqueur) {
      throw new Error("Le modèle de page HTML est introuvable.");
    }
    if (modele.indexOf(marqueur) === -1) {
      throw new Error(
        "Le marqueur « " + marqueur + " » est absent du modèle de page."
      );
    }
    const code = codeJavascript === undefined
      ? WS.construireJavascript(config)
      : codeJavascript;
    return modele.replace(marqueur, function () {
      return code;
    });
  }

  /* --- Extraction depuis une esquisse --------------------------------- */

  function extraireConfigEsquisse(contenu) {
    const lignes = String(contenu).split(/\r\n|\r|\n/);
    let collecte = [];
    let dansBloc = false;

    for (let i = 0; i < lignes.length; i += 1) {
      const nettoyee = lignes[i].trim();
      if (nettoyee === WS.MARQUEUR_JSON_DEBUT) {
        collecte = [];
        dansBloc = true;
        continue;
      }
      if (nettoyee === WS.MARQUEUR_JSON_FIN && dansBloc) {
        const texte = collecte.join("\n");
        let etat;
        try {
          etat = JSON.parse(texte);
        } catch (erreur) {
          throw new Error(
            "La configuration embarquée dans l'esquisse est illisible : "
            + erreur.message
          );
        }
        if (!etat || typeof etat !== "object" || Array.isArray(etat)) {
          throw new Error(
            "La configuration embarquée dans l'esquisse n'est pas "
            + "un objet JSON."
          );
        }
        return etat;
      }
      if (dansBloc) {
        collecte.push(lignes[i]);
      }
    }

    if (dansBloc) {
      throw new Error(
        "Le bloc de configuration embarqué dans l'esquisse est incomplet."
      );
    }
    return null;
  }

  function extraireSetupSansZone(lignes) {
    let debut = -1;
    for (let i = 0; i < lignes.length; i += 1) {
      if (/^\s*void\s+setup\s*\(\s*\)\s*\{/.test(lignes[i])) {
        debut = i + 1;
        break;
      }
    }
    if (debut === -1) {
      return null;
    }

    let fin = -1;
    for (let i = debut; i < lignes.length; i += 1) {
      if (/^\}\s*$/.test(lignes[i])) {
        fin = i;
        break;
      }
    }
    if (fin === -1) {
      return null;
    }

    const corps = lignes.slice(debut, fin).filter(function (ligne) {
      const texte = ligne.trim();
      return texte !== "Serial.begin(9600);" && texte !== "delay(1);";
    });
    while (corps.length && !corps[0].trim()) {
      corps.shift();
    }
    while (corps.length && !corps[corps.length - 1].trim()) {
      corps.pop();
    }
    return corps.length ? corps.join("\n") : null;
  }

  function extraireZonesUtilisateur(contenu) {
    const zones = {};
    const lignes = String(contenu).split(/\r\n|\r|\n/);
    let nomCourant = null;
    let lignesCourantes = [];

    for (let i = 0; i < lignes.length; i += 1) {
      const debut = lignes[i].match(MOTIF_ZONE_DEBUT);
      if (debut) {
        nomCourant = debut[1];
        lignesCourantes = [];
        continue;
      }
      const fin = lignes[i].match(MOTIF_ZONE_FIN);
      if (fin && nomCourant !== null && fin[1] === nomCourant) {
        zones[nomCourant] = lignesCourantes.join("\n");
        nomCourant = null;
        lignesCourantes = [];
        continue;
      }
      if (nomCourant !== null) {
        lignesCourantes.push(lignes[i]);
      }
    }

    if (!Object.prototype.hasOwnProperty.call(zones, "setup")) {
      const setup = extraireSetupSansZone(lignes);
      if (setup !== null) {
        zones.setup = setup;
      }
    }
    return zones;
  }

  /* --- Alignement de l'état sur les constantes du code ---------------- */

  function valeurConstante(contenu, nom) {
    const motif = new RegExp(
      "^[ \\t]*const[ \\t]+[A-Za-z_][A-Za-z0-9_ \\t]*[ \\t]+"
      + nom + "[ \\t]*=[ \\t]*([^;\\r\\n]+?)[ \\t]*;",
      "m"
    );
    const correspondance = String(contenu).match(motif);
    return correspondance === null ? null : correspondance[1].trim();
  }

  function lireEntierLitteral(texte) {
    const valeur = String(texte).trim();
    if (!/^[+-]?\d+[uUlL]*$/.test(valeur)) {
      return null;
    }
    return parseInt(valeur.replace(/[uUlL]+$/, ""), 10);
  }

  function lireDecimalLitteral(texte) {
    let valeur = String(texte).trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fFlL]?$/.test(valeur)) {
      return null;
    }
    valeur = valeur.replace(/[fFlL]$/, "");
    const nombre = parseFloat(valeur);
    return Number.isFinite(nombre) ? nombre : null;
  }

  function texteDecimal(nombre) {
    const texte = String(nombre);
    return Number.isInteger(nombre) ? texte + ".0" : texte;
  }

  function infererLecture(corps) {
    if (!String(corps).trim()) {
      return { type: null, pin: null };
    }
    const texte = String(corps)
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, "")
      .trim();
    const correspondance = texte.match(MOTIF_LECTURE_DEFAUT)
      || texte.match(MOTIF_LECTURE_AFFECTEE);
    if (correspondance === null) {
      return { type: null, pin: null };
    }
    const types = ["tension", "brut", "numerique", "duree"];
    for (let i = 1; i <= types.length; i += 1) {
      if (correspondance[i] !== undefined) {
        return { type: types[i - 1], pin: correspondance[i] };
      }
    }
    return { type: null, pin: null };
  }

  function synchroniserEtatEsquisse(etat, contenu, zones) {
    if (!etat || typeof etat !== "object" || Array.isArray(etat)) {
      return etat;
    }
    const source = String(contenu);
    zones = zones || {};

    let ard = etat.arduino;
    if (!ard || typeof ard !== "object") {
      ard = {};
      etat.arduino = ard;
    }

    const vref = valeurConstante(source, "VREF");
    if (vref !== null) {
      const valeur = lireDecimalLitteral(vref);
      if (valeur !== null && valeur >= 0.1 && valeur <= 100) {
        ard.vref = texteDecimal(valeur);
      }
    }

    const adcMax = valeurConstante(source, "ADC_MAX");
    if (adcMax !== null) {
      const valeur = lireEntierLitteral(adcMax);
      if (valeur !== null && valeur >= 1 && valeur <= 65535) {
        ard.adc_max = String(valeur);
      }
    }

    const series = Array.isArray(etat.series)
      ? etat.series.filter(function (serie) {
        return serie && typeof serie === "object"
          && String(serie.grandeur || "").trim();
      })
      : [];

    series.forEach(function (serie, indice) {
      const lecture = infererLecture(zones["lire_serie_" + (indice + 1)] || "");
      if (lecture.type !== null) {
        serie.arduino_type = lecture.type;
      }
      const fonctionCalcul = new RegExp(
        "\\bfloat\\s+calculer_serie_" + (indice + 1) + "\\s*\\("
      ).test(source);
      if (fonctionCalcul) {
        delete serie.arduino_pin;
        return;
      }
      const pinConstante = valeurConstante(
        source, "PIN_SERIE_" + (indice + 1)
      );
      if (pinConstante !== null && PIN_VALIDE.test(pinConstante)) {
        serie.arduino_pin = pinConstante;
      } else if (lecture.pin !== null) {
        serie.arduino_pin = lecture.pin;
      }
    });

    const lectureAbscisse = infererLecture(zones.lire_abscisse || "");
    if (lectureAbscisse.type !== null) {
      ard.abscisse_type = lectureAbscisse.type;
    }
    const fonctionCalculAbscisse
      = /\bfloat\s+calculer_abscisse\s*\(/.test(source);
    if (fonctionCalculAbscisse) {
      delete ard.abscisse_pin;
    } else {
      const pinAbscisse = valeurConstante(source, "PIN_ABSCISSE");
      if (pinAbscisse !== null && PIN_VALIDE.test(pinAbscisse)) {
        ard.abscisse_pin = pinAbscisse;
      } else if (lectureAbscisse.pin !== null) {
        ard.abscisse_pin = lectureAbscisse.pin;
      }
    }

    const duree = valeurConstante(source, "DUREE_MS");
    if (duree !== null) {
      const valeur = lireEntierLitteral(duree);
      if (valeur !== null && valeur >= 1 && valeur <= 3600000) {
        ard.duree = String(valeur);
      }
    }

    const points = valeurConstante(source, "N_POINTS");
    if (points !== null) {
      const valeur = lireEntierLitteral(points);
      if (valeur !== null && valeur >= 1 && valeur <= 10000) {
        ard.points = String(valeur);
      }
    }

    const tuiles = Array.isArray(etat.tuiles) ? etat.tuiles : [];
    tuiles.forEach(function (tuile) {
      if (!tuile || typeof tuile !== "object" || Array.isArray(tuile)) {
        return;
      }
      const cle = String(tuile.cle || "").trim();
      if (!cle) {
        return;
      }
      if (WS.natureTuile(tuile.type) === "texte") {
        delete tuile.arduino_pin;
        delete tuile.type_mesure;
        return;
      }
      const lecture = infererLecture(zones["lire_" + cle] || "");
      if (lecture.type !== null) {
        tuile.type_mesure = lecture.type;
      }
      const pinConstante = valeurConstante(source, "PIN_" + cle);
      const fonctionCalcul = new RegExp(
        "\\b(?:float|String)\\s+calculer_"
        + cle.replace(/[^A-Za-z0-9_]/g, "") + "\\s*\\("
      ).test(source);
      if (fonctionCalcul) {
        delete tuile.arduino_pin;
      } else if (pinConstante !== null && PIN_VALIDE.test(pinConstante)) {
        tuile.arduino_pin = pinConstante;
      } else if (lecture.pin !== null) {
        tuile.arduino_pin = lecture.pin;
      }
    });

    if (String(etat.mode || "") === "temporel") {
      ard.rapide = source.includes("unsigned long temps[N_POINTS];");
      ard.declenchement_front = source.includes(
        "bool attendre_declenchement()"
      );
      const pinDeclenchement = valeurConstante(source, "pin_declenchement")
        || valeurConstante(source, "PIN_DECLENCHEMENT");
      if (pinDeclenchement !== null && PIN_VALIDE.test(pinDeclenchement)) {
        ard.declenchement_pin = pinDeclenchement;
      } else if (
        ard.declenchement_pin === undefined
        || ard.declenchement_pin === null
      ) {
        ard.declenchement_pin = "2";
      }
      if (/etat_precedent\s*==\s*HIGH\s*&&\s*etat_courant\s*==\s*LOW/.test(
        source
      )) {
        ard.declenchement_sens = "descendant";
      } else if (
        /etat_precedent\s*==\s*LOW\s*&&\s*etat_courant\s*==\s*HIGH/.test(
          source
        )
      ) {
        ard.declenchement_sens = "montant";
      } else if (
        ard.declenchement_sens === undefined
        || ard.declenchement_sens === null
      ) {
        ard.declenchement_sens = "montant";
      }
      etat.stop_possible = source.includes("bool commande_stop_recue()");
    }

    return etat;
  }

  /* --- Accès aux fichiers --------------------------------------------- */

  function estAnnulation(erreur) {
    return Boolean(
      erreur && (erreur.name === "AbortError" || erreur.code === 20)
    );
  }

  function telecharger(nom, contenu, type) {
    const blob = new Blob([contenu], {
      type: type || "application/octet-stream"
    });
    const url = URL.createObjectURL(blob);
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = nom;
    lien.rel = "noopener";
    lien.style.display = "none";
    document.body.append(lien);
    lien.click();
    lien.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 10000);
  }

  async function choisirRepertoire() {
    if (typeof window.showDirectoryPicker !== "function") {
      const erreur = new Error(
        "Ce navigateur ne permet pas de choisir un dossier. "
        + "Les fichiers seront téléchargés."
      );
      erreur.code = "PAS_API";
      throw erreur;
    }
    const dossier = await window.showDirectoryPicker({ mode: "readwrite" });
    repertoire = dossier;
    return dossier;
  }

  async function ecrireGeneration(resultat) {
    const html = resultat.html;
    const nomHtml = resultat.nomHtml;
    const ino = resultat.ino;
    const nomEsquisse = resultat.nomEsquisse;

    if (typeof window.showDirectoryPicker === "function") {
      let dossier = repertoire;
      if (!dossier) {
        try {
          dossier = await window.showDirectoryPicker({ mode: "readwrite" });
          repertoire = dossier;
        } catch (erreur) {
          if (estAnnulation(erreur)) {
            throw erreur;
          }
          dossier = null;
        }
      }

      if (dossier) {
        let cheminHtml = null;
        let cheminIno = null;

        if (html) {
          const fichierHtml = await dossier.getFileHandle(nomHtml, {
            create: true
          });
          const fluxHtml = await fichierHtml.createWritable();
          await fluxHtml.write(html);
          await fluxHtml.close();
          cheminHtml = dossier.name + "/" + nomHtml;
        }

        if (ino && nomEsquisse) {
          const dossierEsquisse = await dossier.getDirectoryHandle(
            nomEsquisse, { create: true }
          );
          const fichierIno = await dossierEsquisse.getFileHandle(
            nomEsquisse + ".ino", { create: true }
          );
          const fluxIno = await fichierIno.createWritable();
          await fluxIno.write(ino);
          await fluxIno.close();
          cheminIno = dossier.name + "/" + nomEsquisse + "/"
            + nomEsquisse + ".ino";
        }

        return {
          mode: "dossier",
          dossier: dossier.name,
          cheminHtml: cheminHtml,
          cheminIno: cheminIno
        };
      }
    }

    let cheminHtml = null;
    if (html) {
      telecharger(nomHtml, html, "text/html;charset=utf-8");
      cheminHtml = nomHtml;
    }
    let cheminIno = null;
    if (ino) {
      telecharger(nomEsquisse + ".ino", ino, "text/plain;charset=utf-8");
      cheminIno = nomEsquisse + ".ino";
    }
    return {
      mode: "telechargement",
      dossier: null,
      cheminHtml: cheminHtml,
      cheminIno: cheminIno
    };
  }

  async function sauvegarderJSON(nom, contenu) {
    if (typeof window.showSaveFilePicker === "function") {
      try {
        const fichier = await window.showSaveFilePicker({
          suggestedName: nom,
          types: [{
            description: "Configuration JSON",
            accept: { "application/json": [".json"] }
          }]
        });
        const flux = await fichier.createWritable();
        await flux.write(contenu);
        await flux.close();
        return { mode: "fichier", nom: fichier.name };
      } catch (erreur) {
        if (estAnnulation(erreur)) {
          throw erreur;
        }
      }
    }
    telecharger(nom, contenu, "application/json;charset=utf-8");
    return { mode: "telechargement", nom: nom };
  }

  /* --- Export --------------------------------------------------------- */

  WS.validerNomSortie = validerNomSortie;
  WS.nomFichierHtml = nomFichierHtml;
  WS.nomConfigurationJSON = nomConfigurationJSON;
  WS.validerConfig = validerConfig;
  WS.validerArduino = validerArduino;
  WS.validerParametresCommandes = validerParametresCommandes;
  WS.construirePage = construirePage;
  WS.extraireConfigEsquisse = extraireConfigEsquisse;
  WS.extraireZonesUtilisateur = extraireZonesUtilisateur;
  WS.synchroniserEtatEsquisse = synchroniserEtatEsquisse;
  WS.estAnnulation = estAnnulation;
  WS.telecharger = telecharger;
  WS.choisirRepertoire = choisirRepertoire;
  WS.ecrireGeneration = ecrireGeneration;
  WS.sauvegarderJSON = sauvegarderJSON;
  WS.repertoireCourant = function () {
    return repertoire;
  };
})(window.WebSciences);
