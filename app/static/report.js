const $ = (id) => document.getElementById(id);
const make = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || "", className: cls || "" });

async function api(path) {
  const r = await fetch("/api/" + path);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(typeof data.detail === "string" ? data.detail : "Erreur"), { status: r.status });
  return data;
}

function reason(message) {
  if (/\((502|503|504)\)/.test(message)) return "Le serveur Fiat n'a pas répondu à temps. Réessayez plus tard.";
  if (/\((400|403|404)\)/.test(message)) return "Fiat refuse cette demande : probablement non proposée pour cette voiture ou cet abonnement.";
  return "Non disponible pour le moment.";
}

async function section(report) {
  const card = make("section", "", "card");
  card.id = report.id;
  const body = make("div", "Chargement…");
  card.append(make("h2", report.label), body);
  $("sections").append(card);
  try {
    const { data } = await api("reports/" + report.id);
    body.replaceChildren(...renderReport(data));
    const raw = make("details", "", "raw");
    raw.append(make("summary", "Données brutes"), make("pre", JSON.stringify(data, null, 2)));
    card.append(raw);
  } catch (e) {
    if (e.status === 401) throw e;
    body.replaceChildren(make("p", reason(e.message), "muted"), make("small", e.message, "muted"));
    card.classList.add("unavailable");
    $("sections").append(card);  // les rubriques indisponibles passent en bas
  }
}

(async () => {
  const wanted = new URLSearchParams(location.search).get("r") || "all";
  try {
    const all = (await api("details")).reports;
    const list = wanted === "all" ? all : all.filter((r) => r.id === wanted);
    $("title").textContent = wanted === "all" ? "Rapport complet" : list[0]?.label || "Rapport inconnu";
    $("meta").textContent = "Produit le " + new Date().toLocaleString("fr-FR");
    if (list.length > 1) $("toc").replaceChildren(...list.map((r) => Object.assign(make("a", r.label), { href: "#" + r.id })));
    for (const r of list) await section(r);  // une à une, pour ménager le serveur Fiat
    $("meta").textContent += " · terminé";
  } catch (e) {
    $("error").textContent = e.status === 401 ? "Session expirée : revenez à l'accueil et reconnectez-vous." : e.message;
  }
})();
