// Mise en forme des rapports. Les valeurs absentes ("null", "N/A") ne sont pas affichées.
const LAMPS = {
  ABSIndLampStatus: "ABS",
  airbagIndLamp: "Airbag",
  brakeFluid: "Liquide de frein",
  TPMServiceWarningStatus: "Surveillance des pneus",
  MIL_OnRq_BPCM: "Batterie haute tension",
  HEV_LMP_RQ: "Système électrique",
  TurtleModeSts: "Mode tortue (puissance réduite)",
};
const TYRES = { tirePressureLF: "avant gauche", tirePressureRF: "avant droit", tirePressureLR: "arrière gauche", tirePressureRR: "arrière droit" };

const node = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const empty = (v) => v === null || v === undefined || v === "" || v === "null" || v === "N/A";
const list = (rows) => {
  const dl = node("dl");
  for (const [k, v, cls] of rows) dl.append(node("dt", k), node("dd", v, cls));
  return dl;
};
const number = (v, unit) => `${Math.round(Number(v)).toLocaleString("fr-FR")} ${unit}`;
const date = (ms) => new Date(ms).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function flatten(items, out = {}) {
  for (const i of items || []) {
    if (i.items) flatten(i.items, out);
    else out[i.itemKey] = i.value;
  }
  return out;
}

function healthCard(card) {
  const v = flatten(card.items);
  const summary = [];
  if (!empty(v.odometer)) summary.push(["Kilométrage", number(v.odometer, "km")]);
  if (!empty(v.daysToService)) summary.push(["Prochain entretien", number(v.daysToService, "jours")]);
  if (!empty(v.distanceToService)) summary.push(["ou dans", number(v.distanceToService, "km")]);
  if (!empty(v.isServiceNeeded)) {
    const needed = Number(v.isServiceNeeded) !== 0;
    summary.push(["Entretien requis", needed ? "Oui" : "Non", needed ? "alert" : "ok"]);
  }
  const lamps = Object.entries(LAMPS).filter(([k]) => !empty(v[k])).map(([k, label]) =>
    Number(v[k]) === 0 ? [label, "rien à signaler", "ok"] : [label, "à vérifier", "alert"]);
  const tyres = Object.entries(TYRES).filter(([k]) => !empty(v[k])).map(([k, label]) => [`Pneu ${label}`, String(v[k])]);

  const out = [];
  if (card.timestamp) out.push(node("p", "Relevé du " + date(card.timestamp)));
  out.push(list(summary), node("h3", "Voyants"), lamps.length ? list(lamps) : node("p", "Aucune information transmise."));
  out.push(node("h3", "Pression des pneus"), tyres.length ? list(tyres) : node("p", "Non transmise par la voiture."));
  return out;
}

const HIDDEN = /^(vin|eventId|correlationId|userId|uid)$/i;  // visibles dans les données brutes
const WORDS = {
  timestamp: "Date", nickname: "Surnom", make: "Marque", model: "Modèle", year: "Année", odometer: "Compteur",
  distance_to_empty: "Autonomie", state_of_charge: "Batterie (%)", plugged_in: "Branchée", charging: "En charge",
  charging_status: "État de recharge", battery_voltage: "Batterie 12 V", ignition_on: "Contact", location: "Position",
  latitude: "Latitude", longitude: "Longitude", updated: "Mis à jour", items: "Éléments", status: "État",
  enabled_services: "Services actifs", supported_commands: "Commandes prises en charge", door_driver_locked: "Porte conducteur verrouillée",
  door_passenger_locked: "Porte passager verrouillée", trunk_locked: "Coffre verrouillé", hvac_on: "Climatisation",
};
const label = (k) => WORDS[k] || String(k).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const isObject = (v) => v !== null && typeof v === "object";

// Sens des codes d'après la bibliothèque py-uconnect. Aucun texte inventé pour les codes inconnus.
const CODES = {
  RDL: "Verrouiller les portes", RDU: "Déverrouiller les portes",
  REON: "Démarrage à distance", REOFF: "Arrêt à distance",
  HBLF: "Klaxon et phares", ROLIGHTS: "Allumer les phares",
  ROPRECOND: "Préchauffage / pré-climatisation", ROPRECOND_OFF: "Arrêt du préchauffage",
  ROHVACON: "Climatisation à température choisie", ROHVACOFF: "Arrêt de la climatisation",
  ROCOMFORTON: "Mode confort : marche", ROCOMFORTOFF: "Mode confort : arrêt", ACV: "Ventilation de l'habitacle",
  ROTRUNKLOCK: "Verrouiller le coffre", ROTRUNKUNLOCK: "Ouvrir le coffre",
  ROLIFTGATELOCK: "Verrouiller le hayon", ROLIFTGATEUNLOCK: "Ouvrir le hayon",
  ROCLRPERSDATA: "Effacer les données personnelles de la voiture",
  VF: "Localiser la voiture", VF_B: "Localiser la voiture (variante)",
  DEEPREFRESH: "Actualiser la batterie", DEEPREFRESH2: "Actualiser la batterie (version 2)",
  CNOW: "Charger maintenant", CNOW2: "Charger maintenant (version 2)", START_CHARGE: "Démarrer la charge",
  CPCOOP: "Programmation de la recharge", BCPCHRG: "Programmation de la recharge", BCPPLUS: "Programmation de la recharge",
  CPCHRG2: "Programmation de la recharge", CPPLUSPHEV: "Programmation de la recharge (hybride rechargeable)",
  CPPLUSBEV: "Programmation de la recharge (électrique)", CPPLUS: "Programmation de la recharge", CP: "Programmation de la recharge",
  CSETTING2: "Réglage de la limite de charge", TRIPREPORT: "Rapport de trajets", SDV: "Envoi d'une destination au GPS",
  SVLA: "Localisation du véhicule volé", ECALL: "Appel d'urgence", BCALL: "Appel d'assistance",
  // Rapprochés du descriptif Fiat du pack Connect PLUS.
  ROSECUREDELIVERY: "Livraison sécurisée dans la voiture",
  TA: "Notification d'alarme antivol",
  NAV_OB_TRAFFIC: "Navigation : trafic",
  NAV_OB_WEATHER: "Navigation : météo",
  NAV_OB_SPEED_CAMERA: "Navigation : radars",
  NAV_OB_SEARCH: "Navigation : recherche en ligne",
  NAV_OB_FUEL_FINDER: "Navigation : stations",
  NAV_OB_PARKING_FINDER: "Navigation : parkings",
  EVROUT: "Itinéraire pour véhicule électrique",
  EVROUT1: "Itinéraire pour véhicule électrique",
  ALEXAVA: "Assistant vocal Alexa",
  MOTA_TRIP: "Mise à jour des cartes à distance (trajet)",
  MOTA_CELL: "Mise à jour des cartes à distance (réseau mobile)",
  MOTA_WIFI: "Mise à jour des cartes à distance (Wi-Fi)",
};
// Déduit du nom du code uniquement : affiché avec « (probable) ».
const GUESSES = {
  ASSIST: "Appel d'assistance depuis la voiture",
  ROCRANKINHIBITON: "Blocage du démarrage", ROCRANKINHIBITOFF: "Déblocage du démarrage",
  TA_SUP: "Alarme antivol : mise en pause", DTC: "Codes de défaut (diagnostic)",
  VHS: "État de santé du véhicule", WIFIHOTSPOT: "Point d'accès Wi-Fi de la voiture", SVLAAPP: "Véhicule volé, dans l'application",
  CHRGSETTING: "Réglages de recharge", EVNOT: "Notifications du véhicule électrique",
  FLEET: "Gestion de flotte", FLEETENROLL: "Inscription à une flotte", TUTORIALS: "Tutoriels",
};
const meaning = (c) => CODES[c] || (GUESSES[c] && GUESSES[c] + " (probable)");
const CODE_KEYS = /^(enabled_services|supported_commands|service)$/;

function codeList(codes) {
  const dl = node("dl");
  for (const c of codes) {
    const dt = node("dt", meaning(c) || "Sens inconnu"), dd = node("dd", c);
    dt.className = meaning(c) ? "name" : "";
    dl.append(dt, dd);
  }
  return dl;
}

function scalar(k, v) {
  if (CODE_KEYS.test(k) && meaning(v)) return node("span", `${meaning(v)} · ${v}`);
  if (typeof v === "boolean") return node("span", v ? "Oui" : "Non");
  if (/time|date|Ts$/i.test(k) && Number(v) > 1e12) return node("span", date(Number(v)));
  return node("span", String(v));
}

function generic(data, key = "") {
  if (!isObject(data)) return empty(data) ? node("p", "Aucune information.") : scalar(key, data);
  if (Array.isArray(data)) {
    if (!data.length) return node("p", "Aucun élément.");
    if (CODE_KEYS.test(key) && data.every((x) => !isObject(x))) return codeList(data);
    if (data.every((x) => !isObject(x))) return node("p", data.join(", "));
    const box = node("div");
    for (const x of data) { const card = node("div", undefined, "item"); card.append(generic(x, key)); box.append(card); }
    return box;
  }
  const entries = Object.entries(data).filter(([k, v]) => !HIDDEN.test(k) && !empty(v));
  if (!entries.length) return node("p", "Aucune information.");
  const box = node("div");
  const dl = node("dl");
  for (const [k, v] of entries.filter(([, v]) => !isObject(v))) {
    const dd = node("dd");
    dd.append(scalar(k, v));
    const dt = node("dt", label(k));
    // Libellé ou valeur longs : l'un sous l'autre, sur toute la largeur.
    if (dt.textContent.length > 24 || dd.textContent.length > 22) { dt.className = "long"; dd.className = "long"; }
    dl.append(dt, dd);
  }
  if (dl.children.length) box.append(dl);
  for (const [k, v] of entries.filter(([, v]) => isObject(v))) box.append(node("h3", label(k)), generic(v, k));
  return box;
}

window.renderReport = (data) => (data && data.reportCard ? healthCard(data.reportCard) : [generic(data)]);
