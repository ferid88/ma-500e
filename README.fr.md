# Ma 500e

[English](README.md) · **Français**

Application web libre, hébergée chez soi, pour piloter une Fiat 500e depuis un iPhone, avec connexion par Face ID. Elle tourne sur votre Mac et se joint par un réseau privé.

| Connexion | Accueil (mode démo, carte unie) |
|---|---|
| <img src="docs/images/login.png" width="260" alt="Écran de connexion"> | <img src="docs/images/accueil.png" width="260" alt="Écran d'accueil"> |

**État : jeune.** Le démarrage et l'arrêt du chauffage ont été essayés sur une voiture. La relance automatique, la programmation et la plupart des autres commandes restent à essayer sur un véhicule réel.

## Fonctions
- Carte plein écran avec la position et l'adresse de la voiture, itinéraire à pied, température extérieure
- Voiture en 3D que l'on fait tourner : recharge, portes, coffre, phares, chauffage
- Préconditionnement avec minuteur ; appui long pour choisir la durée ou arrêter
- « Garder au chaud » : cycles de 15 min séparés par 6 min de pause, 8 au maximum
- Programmation hebdomadaire
- Informations du véhicule et rapports, avec données brutes repliables
- Commandes selon la voiture : verrouillage, phares, klaxon, recharge… (Face ID redemandé pour ouvrir)
- Arrêt du chauffage sous 30 % de batterie, voiture débranchée

## Essayer la démo
Python 3.11 ou plus récent.
```sh
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m app.main
```
Ouvrir http://localhost:8000 et saisir le code d'installation affiché dans le terminal. La démo ne contacte aucune voiture.

## Avec votre voiture
Il faut un compte Fiat avec un abonnement aux services connectés actif, un Mac allumé et un iPhone capable de le joindre (le guide utilise NordVPN Meshnet).

```sh
python -m app.account   # identifiants rangés dans le trousseau du Mac
DEMO=0 bash demarrer-iphone.sh <nom-du-mac.nord> <ip-privée-du-mac>
```
Guide complet : [docs/installation.md](docs/installation.md).

## Personnalisation
Prénom, immatriculation et version (berline ou 3+1) se règlent dans l'app, dans *Réglages*. Ils restent sur votre téléphone et ne font jamais partie du dépôt. Des valeurs par défaut peuvent être placées dans `app/static/local/perso.js` (modèle : `app/static/perso.example.js`), ignoré par git.

## Confidentialité et sécurité
- N'exposez pas le serveur sur Internet : gardez-le sur votre réseau privé.
- Le service de carte (OpenFreeMap) voit la zone affichée. Open-Meteo reçoit une position arrondie à environ 1 km. La position exacte est envoyée au géocodage de l'IGN pour obtenir l'adresse (France uniquement).
- L'accès aux serveurs Fiat n'est pas officiel : il peut cesser de fonctionner ou entraîner un blocage du compte.

Détails : [sécurité et limites](docs/securite.md) · [feuille de route](docs/feuille-de-route.md).

## Tests
```sh
pip install -r requirements-dev.txt
python -m pytest
# navigateur : playwright install chromium, lancer le serveur, puis
python tests/browser_check.py <code d'installation>
```

## Licence et crédits
Code sous [licence Apache 2.0](LICENSE).

- Accès Fiat : [py-uconnect](https://github.com/hass-uconnect/py-uconnect) (Apache 2.0)
- Voiture 3D : [« fiat 500 e » de CB1IFA](https://sketchfab.com/3d-models/fiat-500-e-a826111a55bf4fce8f70e53cf4600ad1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ; peinture, roues et détails ajoutés. Rendu avec [three.js](https://threejs.org) (MIT)
- Carte : [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3), tuiles [OpenFreeMap](https://openfreemap.org), données © contributeurs OpenStreetMap
- Météo : [Open-Meteo](https://open-meteo.com) (CC BY 4.0, usage non commercial)

Projet non affilié à Fiat ni à Stellantis. Fiat et 500e sont leurs marques.
