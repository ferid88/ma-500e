# Installation iPhone + Mac

## 0. Test préalable (sans Mac)
Dans la voiture, contact coupé, lancer la climatisation avec l'application Fiat officielle.
Vérifier : le chauffage démarre avec vous à bord, les phares restent éteints, une relance fonctionne.
Résultat observé : cycle de 15 min, reprise après environ 5 min, phares éteints.

## 1. Meshnet (NordVPN)
Activer Meshnet sur le Mac et l'iPhone. Noter le nom Nord du Mac (`xxx.nord`) et son adresse Meshnet.
L'iPhone verrouillé peut sortir de Meshnet : le déverrouiller avant d'ouvrir la page.

## 2. Certificat HTTPS
```sh
brew install mkcert
mkcert -install
mkcert xxx.nord
```
Envoyer `rootCA.pem` (dossier donné par `mkcert -CAROOT`) à l'iPhone par AirDrop, installer le profil, puis
activer la confiance dans Réglages > Général > Informations > Réglages des certificats.
Ne jamais envoyer `rootCA-key.pem`.

## 3. Lancer le serveur (démo)
```sh
source .venv/bin/activate
ORIGIN=https://xxx.nord:8443 HOST=<adresse Meshnet du Mac> \
TLS_CERT=xxx.nord.pem TLS_KEY=xxx.nord-key.pem caffeinate -i python -m app.main
```
Sur l'iPhone, ouvrir `https://xxx.nord:8443` dans Safari, saisir le code, puis Partager > Sur l'écran d'accueil.

Les passkeys fonctionnent avec un nom en `.nord` (vérifié sur iPhone).

## 4. Voiture réelle
```sh
python -m app.account        # identifiants enregistrés dans le trousseau du Mac
```
Avant, supprimer dans la page les programmations créées en démo.
Puis relancer avec `DEMO=0 bash demarrer-iphone.sh nom.nord adresse`. Faire le premier essai à côté de la voiture.
Variables : `FIAT_VIN` (si plusieurs véhicules), `MIN_BATTERY` (30 par défaut).

Les programmations ne s'exécutent que si le serveur tourne et le Mac est éveillé.
