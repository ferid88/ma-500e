// Accueil : carte, voiture animée, fiche contextuelle et boutons principaux.
(() => {
  const TARGET = 22; // seuil d'affichage chauffer / rafraîchir (°C)
  const STYLE = "https://tiles.openfreemap.org/styles/liberty";
  let data = null, yaw = 145, drag = null, lights = false, popLock = false, map = null;
  let endsAt = 0, total = 0, held = false, hold = null, readAt = 0, override = null, ctxTimer = null;

  // Personnalisation facultative, lue dans local/perso.js (jamais envoyé sur GitHub).
  const perso = window.PERSO || {};
  if (perso.name) $("name").textContent = ` ${perso.name}`;
  if (perso.trim) $("model").textContent = `Fiat 500e · ${perso.trim}`;
  let photo = null;
  try { photo = localStorage.getItem("hero"); } catch { /* stockage indisponible */ }
  if (photo || perso.hero) $("hero").src = photo || perso.hero;
  $("pName").value = perso.name || "";
  $("pPlate").value = perso.plate || "";
  $("pTrim").value = perso.trim || "";
  $("pSave").addEventListener("click", () => {
    const saved = { name: $("pName").value.trim(), plate: $("pPlate").value.trim().toUpperCase(), trim: $("pTrim").value };
    try {
      localStorage.setItem("perso", JSON.stringify(saved));
      localStorage.removeItem("hero"); // la photo de connexion sera refaite
      location.reload();
    } catch { $("error").textContent = "Impossible d'enregistrer sur ce téléphone."; }
  });
  const two = (n) => String(n).padStart(2, "0");
  const left = () => Math.max(0, Math.round((endsAt - Date.now()) / 1000));
  const cool = () => data?.outside != null && data.outside > TARGET;
  const locked = () => (override && Date.now() < override.until ? override.value : data?.locked ?? null);

  // Date de la dernière position envoyée par la voiture.
  function seen(value) {
    const d = new Date(typeof value === "number" ? value : String(value).replace(" ", "T"));
    if (Number.isNaN(d.getTime())) return "";
    const day = d.toDateString() === new Date().toDateString() ? "" : `le ${two(d.getDate())}/${two(d.getMonth() + 1)} `;
    return `${day}à ${two(d.getHours())}:${two(d.getMinutes())}`;
  }

  // Place la croix en bas à droite, le pointillé depuis la voiture et centre la carte sur la croix.
  function layout() {
    const scene = $("scene"), W = scene.clientWidth, H = scene.clientHeight;
    if (!W) return;
    const sheet = H - $("sheet").offsetTop;
    scene.style.setProperty("--sheet", `${sheet}px`);
    $("ctx").style.top = `${$("top").offsetTop + $("top").offsetHeight + 14}px`; // sous l'adresse, quelle que soit sa hauteur
    const car = $("carbox"), from = [car.offsetLeft + car.offsetWidth * 0.5, car.offsetTop + car.offsetHeight * 0.9];
    // La croix reste sous la voiture, avec de l'air entre la bulle et le panneau du bas.
    const x = W * 0.74, y = Math.max(from[1] - 10, Math.min(from[1] + 55, H - sheet - $("bubble").offsetHeight - 64));
    const at = !!data?.location;
    $("bubble").style.top = `${y + 34}px`;
    Object.assign($("pin").style, { left: `${x}px`, top: `${y}px` });
    $("pin").hidden = !at;
    $("bubble").hidden = !at;
    $("leaderPath").setAttribute("d", at ? `M${from[0]} ${from[1]} Q${from[0] + 10} ${y + 8} ${x - 20} ${y + 2}` : "");
    map?.resize();
    map?.setPadding({ left: Math.max(0, 2 * x - W), right: 0, top: Math.max(0, 2 * y - H), bottom: Math.max(0, H - 2 * y) });
  }

  // Noms des rues plus gros et plus fréquents que dans le style d'origine.
  function bigNames() {
    for (const l of map.getStyle().layers) {
      if (!l.id.startsWith("highway-name")) continue;
      map.setLayerZoomRange(l.id, 12, 24);
      map.setLayoutProperty(l.id, "text-size", 15);
      map.setLayoutProperty(l.id, "symbol-spacing", 180);
      map.setPaintProperty(l.id, "text-color", "#2f3437");
      map.setPaintProperty(l.id, "text-halo-color", "#fff");
      map.setPaintProperty(l.id, "text-halo-width", 2);
    }
  }

  function context() {
    const s = Math.sin((yaw * Math.PI) / 180), c = Math.cos((yaw * Math.PI) / 180);
    const doors = locked() == null ? "Portes : état inconnu" : locked() ? "Portes verrouillées" : "Portes déverrouillées";
    const trunk = data.trunk_locked == null ? "Coffre : état inconnu" : data.trunk_locked ? "Coffre verrouillé" : "Coffre non verrouillé";
    const battery = data.battery == null ? "Batterie inconnue" : `Batterie ${data.battery} %`;
    const plug = data.plugged_in == null ? "Prise : état inconnu" : data.plugged_in ? (data.charging ? "En charge" : "Branchée") : "Débranchée";
    if (s > 0.75) return ["Avant", lights ? "Commande phares envoyée" : "Phares", "Bouton « Phares » pour la repérer"];
    if (s < -0.75) return ["Arrière", trunk, doors];
    if (c >= 0) return ["Côté", doors, trunk];
    return ["Recharge", `${plug} · ${battery}`, doors];
  }

  function render() {
    if (!data) return;
    const l = left(), on = l > 0, air = cool() ? "#6cc7ff" : "#ff9a3c";
    $("doors").textContent = locked() == null ? "Portes : état inconnu" : locked() ? "Portes verrouillées 🔒" : "Portes déverrouillées 🔓";
    $("seen").textContent = data.location?.updated && seen(data.location.updated) ? `· vue ${seen(data.location.updated)}` : "";
    drawCar($("carsvg"), yaw, { heating: on, air, lights, popLock, locked: locked(), plugged: data.plugged_in, charging: data.charging });
    popLock = false;
    const [side, main, sub] = context();
    $("ctxSide").textContent = side;
    $("ctxMain").textContent = main;
    $("ctxSub").textContent = sub;
    $("charge").textContent = [data.battery == null ? null : `${data.battery} %`, data.range].filter(Boolean).join(" · ");
    $("outside").textContent = data.outside == null ? "température extérieure inconnue" : `dehors ${Math.round(data.outside)} °C`;
    $("freshness").textContent = `Lu à ${data.read} · l'état envoyé par Fiat peut dater`;
    $("bigbattery").textContent = data.battery == null ? "– %" : `${data.battery} %`;
    $("bigrange").textContent = data.range || "";
    $("meter").value = data.battery ?? 0;
    $("lock").textContent = locked() ? "Déverrouiller" : "Verrouiller";
    $("lock").disabled = !data.actions.includes(locked() ? "unlock" : "lock");
    $("lights").disabled = !data.actions.includes("lights");
    $("lights").classList.toggle("lit", lights);
    clock();
  }

  function clock() {
    const l = left(), on = l > 0;
    $("start").classList.toggle("cool", cool());
    $("start").classList.toggle("on", on);
    $("heatLabel").textContent = on ? (cool() ? "Refroidissement" : "Chauffage en cours") : cool() ? "Rafraîchir" : "Chauffer";
    $("clock").textContent = on ? `${two(Math.floor(l / 60))}:${two(l % 60)}` : "15:00";
    $("bar").value = on && total ? l / total : 0;
    $("bar").classList.toggle("cool", cool());
  }

  async function load(fresh = false) {
    data = await api(fresh ? "home?fresh=1" : "home");
    readAt = Date.now();
    endsAt = data.remaining ? Date.now() + data.remaining * 1000 : 0;
    total = data.total;
    updateMap();
    render();
    layout();
  }

  function updateMap() {
    const at = data.location;
    // Rue sur la première ligne, code postal et ville sur la seconde.
    $("place").textContent = !at ? "Position indisponible" : (data.address || "Voir la voiture sur Plans").replace(/ (?=\d{5} )/, "\n");
    if (!at) $("place").removeAttribute("href");
    if (at) $("place").href = `https://maps.apple.com/?q=Ma%20voiture&ll=${at.lat},${at.lon}`;
    if (at) $("route").href = `https://maps.apple.com/?daddr=${at.lat},${at.lon}&dirflg=w`;
    if (!at || !window.maplibregl) return;
    if (map) return map.setCenter([at.lon, at.lat]);
    maplibregl.setWorkerUrl("vendor/maplibre-gl-csp-worker.js");
    try {
      // Carte fixe, nord en haut, à l'échelle du quartier. La position de la voiture est décalée en bas à droite (voir layout).
      map = new maplibregl.Map({ container: "mapbg", style: STYLE, center: [at.lon, at.lat], zoom: 16,
        interactive: false, attributionControl: false });
      // Mentions de la carte repliées sur leur bouton « i », pour ne pas couvrir les bulles.
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
      map.on("idle", () => {
        const a = document.querySelector("#mapbg .maplibregl-ctrl-attrib");
        if (a && !a.dataset.folded) { a.classList.remove("maplibregl-compact-show"); a.removeAttribute("open"); a.dataset.folded = "1"; }
      });
      map.once("load", () => { bigNames(); layout(); });
    } catch { map = null; } // sans WebGL, la voiture reste affichée sur fond uni
  }

  async function run(fn) {
    $("error").textContent = "";
    try { await fn(); } catch (e) { $("error").textContent = e.message; }
  }

  const menu = (open) => { $("menu").hidden = !open; };

  async function start(minutes) {
    menu(false);
    $("heatLabel").textContent = "Envoi à la voiture…";
    $("start").disabled = true;
    await run(async () => { await api("start", { minutes }); });
    $("start").disabled = false;
    await run(async () => { await refresh(); await load(); });
  }

  const stage = $("stage");
  stage.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, yaw }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    yaw = (((drag.yaw + (e.clientX - drag.x) * 0.8) % 360) + 360) % 360;
    $("ctx").classList.add("show");
    clearTimeout(ctxTimer);
    ctxTimer = setTimeout(() => $("ctx").classList.remove("show"), 4000);
    render();
  });
  for (const t of ["pointerup", "pointercancel"]) stage.addEventListener(t, () => { drag = null; });

  // Un appui lance 15 min ; un appui long (ou un appui pendant le chauffage) ouvre le menu.
  $("start").addEventListener("pointerdown", () => {
    held = false;
    clearTimeout(hold);
    hold = setTimeout(() => { held = true; menu(true); }, 550);
  });
  for (const t of ["pointerup", "pointerleave", "pointercancel"]) $("start").addEventListener(t, () => clearTimeout(hold));
  $("start").addEventListener("contextmenu", (e) => { e.preventDefault(); clearTimeout(hold); menu(true); });
  $("start").addEventListener("click", () => {
    if (held) { held = false; return; }
    if (left() > 0) menu(true); else start(15);
  });
  $("more").addEventListener("click", () => menu(true));
  for (const b of document.querySelectorAll("#menu [data-minutes]")) b.addEventListener("click", () => start(Number(b.dataset.minutes)));
  $("closeMenu").addEventListener("click", () => menu(false));
  act($("stop"), async () => { menu(false); await api("stop", {}); await refresh(); await load(); });

  // Demande la position à la voiture (si possible), puis relit ce que Fiat connaît.
  act($("update"), async () => {
    $("update").textContent = "Lecture…";
    try {
      if (data?.actions.includes("locate")) await api("actions/locate", { credential: null }).catch(() => {});
      override = null;
      await load(true);
      await refresh();
      await loadDetails();
    } finally {
      $("update").textContent = "Actualiser";
    }
  });

  act($("lock"), async () => {
    const wanted = !locked();
    if (!(await runAction({ id: wanted ? "lock" : "unlock", label: wanted ? "Verrouiller" : "Déverrouiller", sensitive: !wanted }))) return;
    override = { value: wanted, until: Date.now() + 180000 }; // Fiat met parfois du temps à suivre
    popLock = true;
    await load();
  });
  act($("lights"), async () => {
    await runAction({ id: "lights", label: "Phares", sensitive: false });
    lights = true; render();
    setTimeout(() => { lights = false; render(); }, 6000);
  });

  setInterval(() => { if (data) { const before = $("start").classList.contains("on"); clock(); if (before && !left()) render(); } }, 1000);
  setInterval(() => { if (data && !document.hidden && !$("app").hidden && Date.now() - readAt > 110000) run(() => load()); }, 120000);

  const watch = new ResizeObserver(() => layout());
  for (const id of ["sheet", "top"]) watch.observe($(id));
  addEventListener("resize", layout);

  window.home = { load: () => run(() => load()) };
})();
