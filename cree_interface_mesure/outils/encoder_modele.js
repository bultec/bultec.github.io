/*
 * Encode source/web_sciences_complet.html dans js/modele-page.js.
 * À relancer après une modification du modèle HTML :
 *
 *     node source/cree_interface_mesure/outils/encoder_modele.js
 */

"use strict";

const fs = require("fs");
const path = require("path");

const dossierOutil = __dirname;
const dossierInterface = path.resolve(dossierOutil, "..");
const dossierSource = path.resolve(dossierInterface, "..");

const source = path.join(dossierSource, "web_sciences_complet.html");
const destination = path.join(dossierInterface, "js", "modele-page.js");

const html = fs.readFileSync(source, "utf8").replace(/\r\n?/g, "\n");
let chaine = JSON.stringify(html);
chaine = chaine
  .replace(/<\//g, "<\\/")
  .replace(/\u2028/g, "\\u2028")
  .replace(/\u2029/g, "\\u2029");

const contenu = [
  "window.WebSciences = window.WebSciences || {};",
  "",
  "(function (WS) {",
  '  "use strict";',
  "",
  "  /* Copie de source/web_sciences_complet.html, encodée pour rester",
  "     utilisable depuis un fichier local (file://). */",
  "  WS.MODELE_PAGE = " + chaine + ";",
  '  WS.MARQUEUR_PAGE = "// --- inserer ici ---";',
  "})(window.WebSciences);",
  ""
].join("\n");

fs.writeFileSync(destination, contenu, "utf8");
console.log("Modèle encodé : " + destination);
console.log(html.length + " caractères HTML, " + contenu.length + " caractères JavaScript.");
