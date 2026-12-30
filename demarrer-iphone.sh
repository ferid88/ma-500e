#!/bin/bash
# Depuis l'iPhone. Démo par défaut ; voiture réelle : DEMO=0 bash demarrer-iphone.sh nom.nord adresse
set -e
cd "$(dirname "$0")"
NOM="$1"; IP="$2"
[ -n "$NOM" ] && [ -n "$IP" ] || { echo "Usage : bash demarrer-iphone.sh nom.nord 100.x.y.z"; exit 1; }
[ -x .venv/bin/python ] || { echo "Lancez d'abord : bash demarrer-demo.sh"; exit 1; }
command -v mkcert >/dev/null || { echo "Installez mkcert : brew install mkcert"; exit 1; }
mkcert -install
mkdir -p data
[ -f "data/$NOM.pem" ] || mkcert -cert-file "data/$NOM.pem" -key-file "data/$NOM-key.pem" "$NOM"
echo "À envoyer à l'iPhone par AirDrop : $(mkcert -CAROOT)/rootCA.pem (jamais rootCA-key.pem)"
echo "Puis ouvrir sur l'iPhone : https://$NOM:8443"
ORIGIN="https://$NOM:8443" HOST="$IP" TLS_CERT="data/$NOM.pem" TLS_KEY="data/$NOM-key.pem" \
  DATA_DIR=data/iphone DEMO="${DEMO:-1}" exec caffeinate -i .venv/bin/python -m app.main
