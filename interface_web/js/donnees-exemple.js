"use strict";

/*
 * Jeu de données de démonstration pour l'étape 1.
 *
 * La configuration reprend la structure du JSON exporté par
 * cree_interface_mesure et du bloc CONFIG_JSON embarqué dans le fichier
 * .ino. Les mesures sont fictives : charge puis décharge d'un
 * condensateur à travers une résistance, sur une dizaine de secondes.
 */
window.INTERFACE_DEMO = (function () {
  const config = {
    version: 2,
    mode: "temporel",
    nom_sortie: "charge_rc.html",
    ouvrir_apres: false,
    titre: "Charge et décharge d'un condensateur",
    precision: "3",
    car_par_ligne: "70",
    tableur: false,
    tableau_masjuscule: false,
    stop_possible: true,
    abscisse_is_saisie: true,
    axes: {
      x_grandeur: "t",
      x_unite: "s",
      y_grandeur: "U",
      y_unite: "V"
    },
    axe_x_point: ["t", "s"],
    commandes: [
      { texte_bouton: "Démarrer", arduino: "start" },
      { texte_bouton: "Arrêter", arduino: "stop" }
    ],
    series: [
      {
        grandeur: "Uc",
        unite: "V",
        arduino_pin: "A0",
        arduino_type: "tension"
      },
      {
        grandeur: "Ur",
        unite: "V",
        arduino_pin: "A1",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "Charge_RC",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "10000",
      points: "100",
      rapide: false,
      declenchement_front: false
    }
  };

  const nombrePoints = 100;
  const duree = 10;
  const tau = 1.2;
  const bascule = 5;
  const tensionAlimentation = 5;
  const abscisse = [];
  const valeurs = [[], []];

  const tensionCharge = function (temps) {
    return tensionAlimentation * (1 - Math.exp(-temps / tau));
  };

  for (let i = 0; i < nombrePoints; i += 1) {
    const t = (duree * i) / (nombrePoints - 1);
    let uc;
    let ur;
    if (t <= bascule) {
      uc = tensionCharge(t);
      ur = tensionAlimentation - uc;
    } else {
      const ucBascule = tensionCharge(bascule);
      uc = ucBascule * Math.exp(-(t - bascule) / tau);
      ur = -uc;
    }
    abscisse.push(Number(t.toFixed(4)));
    valeurs[0].push(Number(uc.toFixed(4)));
    valeurs[1].push(Number(ur.toFixed(4)));
  }

  return {
    config: config,
    mesures: {
      abscisse: abscisse,
      valeurs: valeurs
    }
  };
})();
