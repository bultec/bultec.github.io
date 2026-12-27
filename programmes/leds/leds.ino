/* allumage de leds par réception de commandes envoyées par la bibliothèque Web-Sciences
 * une led rouge (en série avec une résistance de 220 ohms) sur le pin 4
 * une led verte (en série avec une résistance de 220 ohms) sur le pin 5
 * commandes acceptées: rouge, vert, stop
 *
 * Chaque commande renvoie l'état des leds au format CLE=valeur attendu
 * par les tuiles de l'interface de mesures :
 *   ROUGE=1 (allumée) ou ROUGE=0 (éteinte)
 *   VERT=1 (allumée) ou VERT=0 (éteinte)
 *   ETAT=message
 *
    Pin 4   Pin 5
      |       |
     +++     +++
     | |     | |
     | |     | |
     +++     +++
      |       |
    --+--   --+--
    \   /   \   /
     \ /     \ /
     -+-     -+-
      |       |
      |       |
     -+-     -+-
     GND     GND
 */

const int pin_led_rouge = 4;
const int pin_led_verte = 5;

void setup() {
  pinMode(pin_led_rouge, OUTPUT);
  pinMode(pin_led_verte, OUTPUT);
  Serial.begin(9600);
  // L'interface envoie les commandes sans fin de ligne : on lit jusqu'à
  // un court silence après le dernier caractère.
  Serial.setTimeout(100);
}

void envoyerEtat(String message) {
  Serial.print("ROUGE=");
  Serial.println(digitalRead(pin_led_rouge));
  Serial.print("VERT=");
  Serial.println(digitalRead(pin_led_verte));
  Serial.print("ETAT=");
  Serial.println(message);
}

void loop() {
  /* la boucle attend une commande reçue sur la liaison série,
   * réagit en conséquence (allume ou éteint les leds)
   * et renvoie l'état des leds et un message
   */
  if (Serial.available()) {
    String chaine = Serial.readString();
    chaine.trim();
    if (chaine == "rouge") {
      digitalWrite(pin_led_rouge, HIGH);
      envoyerEtat("led rouge allumee");
    }
    else if (chaine == "vert") {
      digitalWrite(pin_led_verte, HIGH);
      envoyerEtat("led verte allumee");
    }
    else if (chaine == "stop") {
      digitalWrite(pin_led_rouge, LOW);
      digitalWrite(pin_led_verte, LOW);
      envoyerEtat("leds eteintes");
    }
    else {
      Serial.println("ETAT=commande non reconnue");
    }
  }
}
