// Personnalisation : réglages saisis dans l'app (gardés sur ce téléphone), par-dessus local/perso.js s'il existe.
(() => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("perso")) || {}; } catch { /* stockage indisponible */ }
  window.PERSO = { ...window.PERSO, ...saved };
})();
