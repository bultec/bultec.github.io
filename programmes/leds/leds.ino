/* ------------------------------------------------------------------
 * Esquisse Arduino générée par cree_interface_mesure.py
 * Interface HTML : leds.html
 * Esquisse : leds
 * Mode : commande
 *
 * Les parties marquées TODO sont à adapter au montage réel
 * avant le téléversement.
 * ------------------------------------------------------------------ */

/*
CONFIG_JSON_BEGIN
{
  "version": 2,
  "mode": "commande",
  "nom_sortie": "leds",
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
      "texte_bouton": "Rouge",
      "arduino": "rouge",
      "mode": "unique"
    },
    {
      "texte_bouton": "Vert",
      "arduino": "vert",
      "mode": "unique"
    },
    {
      "texte_bouton": "Stop",
      "arduino": "eteindre",
      "mode": "unique"
    }
  ],
  "tuiles": [
    {
      "id": "tuile-1",
      "cle": "ROUGE",
      "type": "voyant",
      "titre": "Led rouge",
      "grandeur": "",
      "unite": "",
      "arduino_pin": "4",
      "type_mesure": "numerique",
      "valeur": "0"
    },
    {
      "id": "tuile-2",
      "cle": "VERT",
      "type": "voyant",
      "titre": "Led verte",
      "grandeur": "",
      "unite": "",
      "arduino_pin": "5",
      "type_mesure": "numerique",
      "valeur": "0"
    },
    {
      "id": "tuile-3",
      "cle": "ETAT",
      "type": "texte",
      "titre": "Message Arduino",
      "grandeur": "",
      "unite": "",
      "arduino_pin": ""
    }
  ],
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
    "duree": "10000",
    "points": "100",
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

// --- broches des tuiles ---
const int PIN_ROUGE = 4;  // ROUGE : Numérique (0/1)
const int PIN_VERT = 5;  // VERT : Numérique (0/1)

// --- mesures du cycle courant ---
float mesure_ROUGE = NAN;
float mesure_VERT = NAN;
String mesure_ETAT = "";

// --- dialogue série non bloquant ---
const unsigned long SILENCE_COMMANDE_MS = 100;
String tampon_commande = "";
unsigned long dernier_octet = 0;
bool commande_en_cours = false;
bool periodique_active = false;
unsigned long intervalle_periodique = 1000;
unsigned long dernier_cycle = 0;

void setup() {
  Serial.begin(9600);
  // >>> ZONE UTILISATEUR : setup
  // TODO : initialisations matérielles exécutées au démarrage.
  pinMode(PIN_ROUGE, OUTPUT);
  pinMode(PIN_VERT, OUTPUT);
  // <<< FIN ZONE UTILISATEUR : setup
  delay(1);
}

// --- actions des commandes ---
void action_rouge() {
  // >>> ZONE UTILISATEUR : action_rouge
  // TODO : action matérielle du bouton « Rouge ».
  digitalWrite(PIN_ROUGE, HIGH);
  // <<< FIN ZONE UTILISATEUR : action_rouge
}

void action_vert() {
  // >>> ZONE UTILISATEUR : action_vert
  // TODO : action matérielle du bouton « Vert ».
  // L'acquisition des tuiles est ajoutée automatiquement après cette action.
  digitalWrite(PIN_VERT, HIGH);
  // <<< FIN ZONE UTILISATEUR : action_vert
}

void action_eteindre() {
  // >>> ZONE UTILISATEUR : action_eteindre
  // TODO : action matérielle du bouton « Stop ».
  // L'acquisition des tuiles est ajoutée automatiquement après cette action.
  digitalWrite(PIN_ROUGE, LOW);
  digitalWrite(PIN_VERT, LOW);
  // <<< FIN ZONE UTILISATEUR : action_eteindre
}

// --- lecture des tuiles ---
float lire_ROUGE() {
  // >>> ZONE UTILISATEUR : lire_ROUGE
  mesure_ROUGE = digitalRead(PIN_ROUGE);
  return mesure_ROUGE;
  // <<< FIN ZONE UTILISATEUR : lire_ROUGE
}

float lire_VERT() {
  // >>> ZONE UTILISATEUR : lire_VERT
  mesure_VERT = digitalRead(PIN_VERT);
  return mesure_VERT;
  // <<< FIN ZONE UTILISATEUR : lire_VERT
}

// --- calcul des tuiles sans broche ---
String calculer_ETAT() {
  // >>> ZONE UTILISATEUR : calculer_ETAT
  // Mesures disponibles : mesure_ROUGE, mesure_VERT
  // TODO : retourner le texte à publier pour la clé ETAT.
  String chaine;
  if ((mesure_ROUGE == 1) && (mesure_VERT == 1)) {
    chaine = "Deux leds allumées";
  }
  else {
    if (mesure_VERT == 1) {
      chaine = "Led verte allumée";
    }
    else {
      if (mesure_ROUGE == 1) {
        chaine = "Led rouge allumée";
      }
      else {
        chaine = "Deux leds éteintes";
      }
    }
  }
  return chaine;
  // <<< FIN ZONE UTILISATEUR : calculer_ETAT
}

void publier_texte(const char *cle, String valeur) {
  valeur.replace('\r', ' ');
  valeur.replace('\n', ' ');
  Serial.print(cle);
  Serial.print("=");
  Serial.println(valeur);
}

// --- acquisition et publication du cycle ---
void acquerir_mesures() {
  mesure_ROUGE = lire_ROUGE();
  mesure_VERT = lire_VERT();
  mesure_ETAT = calculer_ETAT();
}

void publier_mesures() {
  if (isfinite(mesure_ROUGE)) {
    Serial.print("ROUGE=");
    if (fabs(mesure_ROUGE) < 0.0005) {
      Serial.println("arret");
    } else if (fabs(mesure_ROUGE - 1.0) < 0.0005) {
      Serial.println("marche");
    } else if (fabs(mesure_ROUGE - 2.0) < 0.0005) {
      Serial.println("alerte");
    } else {
      Serial.println(mesure_ROUGE, 3);
    }
  }
  if (isfinite(mesure_VERT)) {
    Serial.print("VERT=");
    if (fabs(mesure_VERT) < 0.0005) {
      Serial.println("arret");
    } else if (fabs(mesure_VERT - 1.0) < 0.0005) {
      Serial.println("marche");
    } else if (fabs(mesure_VERT - 2.0) < 0.0005) {
      Serial.println("alerte");
    } else {
      Serial.println(mesure_VERT, 3);
    }
  }
  publier_texte("ETAT", mesure_ETAT);
}

void arreter_mesure() {
  // >>> ZONE UTILISATEUR : arreter_mesure
  // TODO : actions exécutées à l'arrêt d'une commande périodique
  // (relais, sortie de charge, moteur...).
  // <<< FIN ZONE UTILISATEUR : arreter_mesure
}

void arreter_periodique() {
  periodique_active = false;
  arreter_mesure();
  Serial.println("end");
}

void traiter_commande(String commande) {
  if (commande == "stop") {
    arreter_periodique();
    return;
  }
  if (commande == "rouge") {
    if (periodique_active) {
      arreter_periodique();
    }
    action_rouge();
    acquerir_mesures();
    publier_mesures();
    Serial.println("end");
  }
  else if (commande == "vert") {
    if (periodique_active) {
      arreter_periodique();
    }
    action_vert();
    acquerir_mesures();
    publier_mesures();
    Serial.println("end");
  }
  else if (commande == "eteindre") {
    if (periodique_active) {
      arreter_periodique();
    }
    action_eteindre();
    acquerir_mesures();
    publier_mesures();
    Serial.println("end");
  }
  else {
    Serial.println("commande non reconnue");
  }
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if ((c != '\n') && (c != '\r')) {
      tampon_commande += c;
      commande_en_cours = true;
    }
    dernier_octet = millis();
  }
  if (commande_en_cours
      && (millis() - dernier_octet >= SILENCE_COMMANDE_MS)) {
    String commande = tampon_commande;
    tampon_commande = "";
    commande_en_cours = false;
    traiter_commande(commande);
  }
  if (!commande_en_cours && periodique_active
      && (millis() - dernier_cycle >= intervalle_periodique)) {
    dernier_cycle = millis();
    acquerir_mesures();
    publier_mesures();
  }
}
