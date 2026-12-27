"use strict";

/*
 * Configurations de démonstration de l'interface web.
 *
 * Chaque entrée est sélectionnée avec le paramètre d'URL ?demo=nom,
 * par exemple interface_web/index.html?demo=temporel. Les configurations
 * reprennent celles des pages de démonstration et d'exemples du site.
 * Aucune mesure n'est chargée : elles décrivent l'expérience prête pour
 * l'acquisition série.
 */
window.INTERFACE_DEMOS = {
  temporel: {
    version: 2,
    mode: "temporel",
    titre: "Montage potentiométrique",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: true,
    axes: {
      x_grandeur: "t",
      x_unite: "ms",
      y_grandeur: "U",
      y_unite: "V"
    },
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "U",
        unite: "V",
        arduino_pin: "A0",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "potentiometre_tempo",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "20000",
      points: "250",
      rapide: false,
      declenchement_front: false
    }
  },

  point: {
    version: 2,
    mode: "point",
    titre: "Montage potentiométrique",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    abscisse_is_saisie: true,
    axes: {
      x_grandeur: "X",
      x_unite: "",
      y_grandeur: "U",
      y_unite: "V"
    },
    axe_x_point: ["X", ""],
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "U",
        unite: "V",
        arduino_pin: "A0",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "potentiometre_point",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "10000",
      points: "100",
      rapide: false,
      declenchement_front: false
    }
  },

  commande: {
    version: 2,
    mode: "commande",
    titre: "Commande de deux leds",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    axes: {
      x_grandeur: "t",
      x_unite: "s",
      y_grandeur: "",
      y_unite: ""
    },
    commandes: [
      { texte_bouton: "Rouge", arduino: "rouge" },
      { texte_bouton: "Vert", arduino: "vert" },
      { texte_bouton: "Stop", arduino: "stop" }
    ],
    series: [],
    tuiles: [
      {
        id: "tuile-rouge",
        cle: "ROUGE",
        type: "voyant",
        titre: "Led rouge",
        valeur: 0,
        arduino_pin: "4",
        type_mesure: "numerique"
      },
      {
        id: "tuile-verte",
        cle: "VERT",
        type: "voyant",
        titre: "Led verte",
        valeur: 0,
        arduino_pin: "5",
        type_mesure: "numerique"
      },
      {
        id: "tuile-message",
        cle: "ETAT",
        type: "texte",
        titre: "Message Arduino"
      }
    ],
    arduino: {
      actif: true,
      nom: "leds",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "10000",
      points: "100",
      rapide: false,
      declenchement_front: false
    }
  },

  circuit_rc: {
    version: 2,
    mode: "temporel",
    titre: "Circuit RC",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    axes: {
      x_grandeur: "t",
      x_unite: "ms",
      y_grandeur: "U",
      y_unite: "V"
    },
    commandes: [
      { texte_bouton: "Charge", arduino: "charge" },
      { texte_bouton: "Décharge", arduino: "decharge" }
    ],
    series: [
      {
        grandeur: "Uc",
        unite: "V",
        arduino_pin: "A0",
        arduino_type: "tension"
      },
      {
        grandeur: "E",
        unite: "V",
        arduino_pin: "A1",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "circuit_rc",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "7000",
      points: "50",
      rapide: false,
      declenchement_front: false
    }
  },

  celerite_us_1: {
    version: 2,
    mode: "point",
    titre: "Célérité des ultrasons dans l'air",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    abscisse_is_saisie: true,
    axes: {
      x_grandeur: "d",
      x_unite: "cm",
      y_grandeur: "Δt",
      y_unite: "µs"
    },
    axe_x_point: ["d", "cm"],
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "Δt",
        unite: "µs",
        arduino_pin: "4",
        arduino_type: "duree"
      }
    ],
    arduino: {
      actif: true,
      nom: "capteur_us",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "10000",
      points: "100",
      rapide: false,
      declenchement_front: false
    }
  },

  celerite_us_2: {
    version: 2,
    mode: "temporel",
    titre: "Célérité des ultrasons",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    axes: {
      x_grandeur: "t",
      x_unite: "µs",
      y_grandeur: "E",
      y_unite: "sans unité"
    },
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "E",
        unite: "sans unité",
        arduino_pin: "4",
        arduino_type: "numerique"
      }
    ],
    arduino: {
      actif: true,
      nom: "capteur_us_tempo",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "5",
      points: "200",
      rapide: true,
      declenchement_front: false
    }
  },

  mariotte: {
    version: 2,
    mode: "point",
    titre: "Loi de Mariotte",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: false,
    abscisse_is_saisie: true,
    axes: {
      x_grandeur: "V",
      x_unite: "mL",
      y_grandeur: "P",
      y_unite: "hPa"
    },
    axe_x_point: ["V", "mL"],
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "P",
        unite: "hPa",
        arduino_pin: "A0",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "capteur_pression_2",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "10000",
      points: "100",
      rapide: false,
      declenchement_front: false
    }
  },

  newton: {
    version: 2,
    mode: "temporel",
    titre: "Evolution de la température d'un système au contact d'un thermostat",
    precision: "3",
    car_par_ligne: "70",
    tableau_masjuscule: false,
    stop_possible: true,
    axes: {
      x_grandeur: "t",
      x_unite: "ms",
      y_grandeur: "T",
      y_unite: "°C"
    },
    commandes: [
      { texte_bouton: "Mesure", arduino: "mesure" }
    ],
    series: [
      {
        grandeur: "T",
        unite: "°C",
        arduino_pin: "A0",
        arduino_type: "tension"
      }
    ],
    arduino: {
      actif: true,
      nom: "capteur_temperature",
      vref: "5.0",
      adc_max: "1023",
      abscisse_pin: "",
      abscisse_type: "tension",
      duree: "400000",
      points: "50",
      rapide: false,
      declenchement_front: false
    }
  }
};
