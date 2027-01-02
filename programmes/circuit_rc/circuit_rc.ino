/* ------------------------------------------------------------------
 * Esquisse Arduino générée par cree_interface_mesure
 * Interface : circuit_rc
 * Esquisse : circuit_rc
 * Mode : temporel
 *
 * Les parties marquées TODO sont à adapter au montage réel
 * avant le téléversement.
 * ------------------------------------------------------------------ */

/*
CONFIG_JSON_BEGIN
{
  "version": 2,
  "mode": "temporel",
  "nom_sortie": "circuit_rc",
  "titre": "Tension",
  "precision": "3",
  "car_par_ligne": "70",
  "tableur": false,
  "tableau_masjuscule": false,
  "stop_possible": false,
  "abscisse_is_saisie": true,
  "axes": {
    "x_grandeur": "t",
    "x_unite": "s",
    "y_grandeur": "U",
    "y_unite": "V"
  },
  "axe_x_point": [
    "",
    ""
  ],
  "commandes": [
    {
      "texte_bouton": "Charge",
      "arduino": "charge",
      "mode": "unique"
    },
    {
      "texte_bouton": "Décharge",
      "arduino": "decharge",
      "mode": "unique"
    }
  ],
  "tuiles": [],
  "series": [
    {
      "grandeur": "E",
      "unite": "V",
      "arduino_pin": "A0",
      "arduino_type": "tension"
    },
    {
      "grandeur": "Uc",
      "unite": "V",
      "arduino_pin": "A1",
      "arduino_type": "tension"
    }
  ],
  "arduino": {
    "actif": true,
    "nom": "",
    "vref": "5.0",
    "adc_max": "1023",
    "abscisse_pin": "",
    "abscisse_type": "tension",
    "duree": "7000",
    "points": "80",
    "rapide": false,
    "declenchement_front": false,
    "declenchement_pin": "2",
    "declenchement_sens": "montant"
  },
  "version_esquisse": 1
}
CONFIG_JSON_END
*/

// --- code global (includes, constantes, objets) ---
// >>> ZONE UTILISATEUR : global
// Place ici les includes, constantes ou objets nécessaires
const int PIN_CONDENSATEUR = 3;
// <<< FIN ZONE UTILISATEUR : global

// --- conversion analogique-numérique ---
const float VREF = 5.0;
const int ADC_MAX = 1023;

// --- broches des séries mesurées ---
const int PIN_SERIE_1 = A0;  // E (V)
const int PIN_SERIE_2 = A1;  // Uc (V)

// --- mesures du cycle courant ---
float mesure_serie_1 = NAN;
float mesure_serie_2 = NAN;

// --- acquisition temporelle ---
const unsigned long DUREE_MS = 7000;
const int N_POINTS = 80;
// intervalle en microsecondes : multiplier avant de diviser
// évite d'arrondir une durée inférieure à 1 ms (ex. 250 ms / 100)
const unsigned long INTERVALLE_US = DUREE_MS * 1000UL / N_POINTS;
// le temps est envoyé en secondes pour l'axe t (s)
// (si DUREE_MS * 1000 < N_POINTS, les mesures s'enchaînent sans attente)

void setup() {
  Serial.begin(9600);
  // >>> ZONE UTILISATEUR : setup
  // TODO : initialisations matérielles exécutées au démarrage.
  pinMode(PIN_CONDENSATEUR, OUTPUT);
  // <<< FIN ZONE UTILISATEUR : setup
  delay(1);
}

String lire_commande() {
  // La page HTML n'envoie pas de fin de ligne : on attend un court
  // silence après le dernier caractère reçu.
  String commande = "";
  unsigned long dernier = millis();
  while (millis() - dernier < 100) {
    if (Serial.available()) {
      char c = Serial.read();
      if ((c != '\n') && (c != '\r')) {
        commande += c;
      }
      dernier = millis();
    }
  }
  return commande;
}

// --- lecture et calcul des séries ---
float lire_serie_1() {
  // E (V)
  // >>> ZONE UTILISATEUR : lire_serie_1
  mesure_serie_1 = analogRead(PIN_SERIE_1) * VREF / ADC_MAX;
  return mesure_serie_1;
  // <<< FIN ZONE UTILISATEUR : lire_serie_1
}

float lire_serie_2() {
  // Uc (V)
  // >>> ZONE UTILISATEUR : lire_serie_2
  mesure_serie_2 = analogRead(PIN_SERIE_2) * VREF / ADC_MAX;
  return mesure_serie_2;
  // <<< FIN ZONE UTILISATEUR : lire_serie_2
}

// --- acquisition du cycle ---
void acquerir_mesures() {
  mesure_serie_1 = lire_serie_1();
  mesure_serie_2 = lire_serie_2();
}

// --- déclenchement de la mesure ---
void declencher_mesure(String commande) {
  // >>> ZONE UTILISATEUR : declencher_mesure
  // TODO : placer ici le code exécuté avant chaque mesure
  // (mode point) ou avant chaque acquisition (mode temporel).
  //
  // Capteur à ultrasons :
  // pinMode(PIN_TRIGGER, OUTPUT);
  // digitalWrite(PIN_TRIGGER, HIGH);
  // delayMicroseconds(10);
  // digitalWrite(PIN_TRIGGER, LOW);
  // pinMode(PIN_TRIGGER, INPUT);
  //
  // Charge d'un condensateur :
  if (commande == "charge") {
    digitalWrite(PIN_CONDENSATEUR, HIGH);
  } else {
    digitalWrite(PIN_CONDENSATEUR, LOW);
  }
  // <<< FIN ZONE UTILISATEUR : declencher_mesure
}

// --- arrêt de la mesure ---
void arreter_mesure(String commande) {
  // >>> ZONE UTILISATEUR : arreter_mesure
  // TODO : actions exécutées après la mesure.
  // Exemple : sortie de charge remise à l'état bas.
  // digitalWrite(PIN_CONDENSATEUR, LOW);
  // <<< FIN ZONE UTILISATEUR : arreter_mesure
}

void faire_acquisition(String commande) {
  declencher_mesure(commande);

  unsigned long debut = millis();

  for (int i = 0; i < N_POINTS; i++) {
    unsigned long echeance = (unsigned long)i * INTERVALLE_US / 1000UL;
    while (millis() - debut < echeance) { }

    unsigned long t_ms = millis() - debut;
    acquerir_mesures();

    Serial.print(t_ms / 1000.0, 4);
    Serial.print(",");
    Serial.print(mesure_serie_1, 3);
    Serial.print(",");
    Serial.print(mesure_serie_2, 3);
    Serial.println();
  }
  arreter_mesure(commande);
  Serial.println("end");
}

void loop() {
  if (!Serial.available()) {
    return;
  }
  String commande = lire_commande();
  if (commande == "charge") {
    faire_acquisition(commande);
  }
  else if (commande == "decharge") {
    faire_acquisition(commande);
  }
  else {
    Serial.println("commande non reconnue");
  }
}
