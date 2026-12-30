const $ = (id) => document.getElementById(id);
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function api(path, body, method = body === undefined ? "GET" : "POST") {
  const r = await fetch("/api/" + path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) show("signin");
  if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Erreur");
  return data;
}

function show(id) {
  for (const s of ["setup", "signin", "app"]) $(s).hidden = s !== id;
}

function act(button, fn) {
  button.addEventListener("click", async () => {
    $("error").textContent = "";
    button.disabled = true;
    try { await fn(); } catch (e) { $("error").textContent = e.message; }
    button.disabled = false;
  });
}

async function register() {
  const o = await api("auth/register/options", { code: $("code").value.trim() });
  o.challenge = fromB64(o.challenge);
  o.user.id = fromB64(o.user.id);
  const c = await navigator.credentials.create({ publicKey: o });
  await api("auth/register", {
    id: c.id, rawId: toB64(c.rawId), type: c.type,
    response: { attestationObject: toB64(c.response.attestationObject), clientDataJSON: toB64(c.response.clientDataJSON) },
  });
  await refresh();
  loadAll();
}

async function assert(o) {
  o.challenge = fromB64(o.challenge);
  for (const c of o.allowCredentials) c.id = fromB64(c.id);
  const c = await navigator.credentials.get({ publicKey: o });
  return {
    id: c.id, rawId: toB64(c.rawId), type: c.type,
    response: {
      authenticatorData: toB64(c.response.authenticatorData),
      clientDataJSON: toB64(c.response.clientDataJSON),
      signature: toB64(c.response.signature),
    },
  };
}

async function login() {
  await api("auth/login", await assert(await api("auth/login/options", {})));
  await refresh();
  loadAll();
}

// L'accueil d'abord : les détails complets suivent.
async function loadAll() {
  await window.home.load();
  await loadDetails().catch((e) => ($("error").textContent = e.message));
}

const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

function button(text, fn) {
  const b = el("button", text);
  b.className = "secondary";
  act(b, fn);
  return b;
}

async function send(path, body, label) {
  $("done").textContent = `${label} : envoi en cours…`;
  try {
    await api(path, body);
    $("done").textContent = `${label} : confirmé`;
  } catch (e) {
    $("done").textContent = "";
    throw e;
  }
}

async function runAction(a) {
  if (a.sensitive && !window.confirm(a.label + " ?")) return false;
  const credential = a.sensitive ? await assert(await api(`actions/${a.id}/confirm`, {})) : null;
  await send("actions/" + a.id, { credential }, a.label);
  await loadDetails();
  return true;
}

async function loadDetails() {
  const d = await api("details");
  $("read").textContent = "Lu à " + new Date().toLocaleTimeString("fr-FR") + " (dernier état connu de Fiat, parfois en retard)";
  $("rows").replaceChildren(...d.rows.flatMap(([k, v]) => [el("dt", k), el("dd", v)]));
  $("map").hidden = !d.location;
  if (d.location) $("map").href = `https://maps.apple.com/?ll=${d.location.lat},${d.location.lon}&q=Fiat+500e`;
  const groups = Map.groupBy ? Map.groupBy(d.actions, (a) => a.group)
    : d.actions.reduce((m, a) => m.set(a.group, [...(m.get(a.group) || []), a]), new Map());
  $("actions").replaceChildren(...[...groups].flatMap(([name, list]) =>
    [el("h3", name), ...list.map((a) => button(a.label, async () => { await runAction(a); await window.home.load(); }))]));
  for (const div of document.querySelectorAll("[data-setting]")) div.hidden = !d.settings.includes(div.dataset.setting);
  const link = (id, text) => Object.assign(el("a", text), { href: "report.html?r=" + id, className: "button" });
  $("reports").replaceChildren(link("all", "Rapport complet"), ...d.reports.map((r) => link(r.id, r.label)));
}

async function refresh() {
  const s = await api("status");
  show("app");
  const battery = s.battery === null ? "inconnue" : s.battery + " %";
  $("car").textContent = `${s.name} · batterie ${battery}${s.plugged_in ? " · branchée" : ""} · seuil ${s.min_battery} %`;
  $("message").textContent = s.message + (s.until ? ` (jusqu'à ${s.until})` : "");
  $("schedules").replaceChildren(...s.schedules.map((i) => {
    const li = document.createElement("li");
    li.textContent = `${i.time} · ${i.days.map((d) => DAYS[d]).join(" ")} · ${i.minutes} min`;
    const del = document.createElement("button");
    del.textContent = "Supprimer";
    del.className = "secondary";
    act(del, async () => { await api("schedules/" + i.id, undefined, "DELETE"); await refresh(); });
    li.append(del);
    return li;
  }));
}

DAYS.forEach((name, i) => {
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = i;
  label.append(box, " " + name);
  $("days").append(label);
});

act($("sendTemp"), () => send("temperature", { celsius: Number($("celsius").value) }, "Température"));
act($("sendCharge"), () => send("charge-level", {
  level: $("level").value, max_soc: $("maxsoc").value ? Number($("maxsoc").value) : null,
}, "Recharge"));
act($("sendDest"), () => {
  if (!$("lat").value || !$("lon").value) throw new Error("Latitude et longitude requises");
  return send("destination", { lat: Number($("lat").value), lon: Number($("lon").value), name: $("destName").value.trim() }, "Destination");
});

act($("reload"), async () => { await loadDetails(); await window.home.load(); });
act($("register"), register);
act($("login"), login);
act($("add"), async () => {
  const days = [...$("days").querySelectorAll("input:checked")].map((b) => Number(b.value));
  await api("schedules", { time: $("time").value, days, minutes: Number($("minutes").value) });
  await refresh();
});

api("auth/state").then((s) => show(s.registered ? "signin" : "setup")).catch((e) => ($("error").textContent = e.message));
