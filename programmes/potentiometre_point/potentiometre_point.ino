/* ------------------------------------------------------------------
 * Esquisse Arduino générée par cree_interface_mesure.py
 * Interface HTML : potentiometre_point.html
 * Esquisse : potentiometre_point
 * Mode : point
 *
 * Les parties marquées TODO sont à adapter au montage réel
 * avant le téléversement.
 * ------------------------------------------------------------------ */

/*
CONFIG_JSON_BEGIN
{
  "version": 2,
  "mode": "point",
  "nom_sortie": "potentiometre_point",
  "titre": "Montage potentiométrique",
  "precision": "3",
  "car_par_ligne": "70",
  "tableur": false,
  "tableau_masjuscule": false,
  "stop_possible": true,
  "abscisse_is_saisie": true,
  "axes": {
    "x_grandeur": "X",
    "x_unite": "",
    "y_grandeur": "U",
    "y_unite": "V"
  },
  "axe_x_point": [
    "",
    ""
  ],
  "commandes": [
    {
      "texte_bouton": "Mesure",
      "arduino": "mesure",
      "mode": "unique"
    }
  ],
  "tuiles": [],
  "series": [
    {
      "grandeur": "U",
      "unite": "V",
      "arduino_pin": "A0",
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
    "duree": "20000",
    "points": "250",
    "rapide": false,
    "declenchement_front": false
  },
  "version_esquisse": 1
}
CONFIG_JSON_END
*/

// --- code global (includes, constantes, objets) ---
// >>> ZONE UTILISATEUR : global
// Place ici les includes, constantes ou objets nécessaires
// au montage (ex. : #include <Servo.h>).
// <<< FIN ZONE UTILISATEUR : global

// --- conversion analogique-numérique ---
const float VREF = 5.0;
const int ADC_MAX = 1023;

// --- broches des séries mesurées ---
const int PIN_SERIE_1 = A0;  // U (V)

// --- mesures du cycle courant ---
float mesure_serie_1 = NAN;

void setup() {
  Serial.begin(9600);
  // >>> ZONE UTILISATEUR : setup
  // TODO : initialisations matérielles exécutées au démarrage.
  // Exemple : pinMode(PIN_LED_ROUGE, OUTPUT);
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
  // U (V)
  // >>> ZONE UTILISATEUR : lire_serie_1
  mesure_serie_1 = analogRead(PIN_SERIE_1) * VREF / ADC_MAX;
  return mesure_serie_1;
  // <<< FIN ZONE UTILISATEUR : lire_serie_1
}

// --- acquisition du cycle ---
void acquerir_mesures() {
  mesure_serie_1 = lire_serie_1();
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
  // pinMode(PIN_CONDENSATEUR, OUTPUT);
  // if (commande == "charge") {
  //   digitalWrite(PIN_CONDENSATEUR, HIGH);
  // } else {
  //   digitalWrite(PIN_CONDENSATEUR, LOW);
  // }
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

void envoyer_mesure(String commande) {
  declencher_mesure(commande);
  acquerir_mesures();

  Serial.println(String(mesure_serie_1, 3));
  arreter_mesure(commande);
}

void loop() {
  if (!Serial.available()) {
    return;
  }
  String commande = lire_commande();
  if (commande == "mesure") {
    envoyer_mesure(commande);
  }
  else {
    Serial.println("commande non reconnue");
  }
}
