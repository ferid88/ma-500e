# Ma 500e

**English** · [Français](README.fr.md)

A free, self-hosted web app to control a Fiat 500e from an iPhone, with Face ID sign-in. It runs on your own Mac and is reached over a private network. The app's interface is in French.

| Sign-in | Home (demo mode, plain map) |
|---|---|
| <img src="docs/images/login.png" width="260" alt="Sign-in screen"> | <img src="docs/images/accueil.png" width="260" alt="Home screen"> |

**Status: early.** Heating start and stop have been tested on one car. Automatic restart, scheduling and most other commands still need testing on a real vehicle.

## Features
- Full-screen map with the car's position and address, walking directions, outside temperature
- 3D car you can rotate, showing charge, doors, trunk, lights and heating
- Preconditioning with a countdown; long press to choose a duration or stop
- "Keep warm": 15-minute cycles separated by 6-minute pauses, up to 8 cycles
- Weekly schedule
- Vehicle information and reports, with collapsible raw data
- Commands supported by your car: lock, unlock, lights, horn, charging and more (Face ID again before opening)
- Heating stops below 30 % battery when unplugged

## Try the demo
Requires Python 3.11 or later.
```sh
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m app.main
```
Open http://localhost:8000 and enter the setup code printed in the terminal. The demo never contacts a car.

## Use it with your car
You need a Fiat account with an active connected-services subscription, a Mac that stays on, and an iPhone that can reach it (the guide uses NordVPN Meshnet).

```sh
python -m app.account   # credentials are stored in the macOS Keychain
DEMO=0 bash demarrer-iphone.sh <mac-name.nord> <mac-private-ip>
```
Full guide (in French): [docs/installation.md](docs/installation.md).

## Personalisation
First name, licence plate and version (hatchback or 3+1) are set in the app, under *Réglages*. They stay on your phone and are never part of this repository. Optional defaults can go in `app/static/local/perso.js` (template: `app/static/perso.example.js`), which git ignores.

## Privacy and safety
- Do not expose the server to the Internet: keep it on your private network.
- The map service (OpenFreeMap) sees the area being displayed. Open-Meteo receives a position rounded to about 1 km. The exact position is sent to the French IGN geocoder to get the address (France only).
- Access to Fiat's servers is unofficial. It may stop working or get your account blocked.

Details (in French): [docs/securite.md](docs/securite.md) · [roadmap](docs/feuille-de-route.md).

## Tests
```sh
pip install -r requirements-dev.txt
python -m pytest
# browser test: playwright install chromium, start the server, then
python tests/browser_check.py <setup code>
```

## Licence and credits
Code under the [Apache 2.0 licence](LICENSE).

- Fiat access: [py-uconnect](https://github.com/hass-uconnect/py-uconnect) (Apache 2.0)
- 3D car: ["fiat 500 e" by CB1IFA](https://sketchfab.com/3d-models/fiat-500-e-a826111a55bf4fce8f70e53cf4600ad1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); paint, wheels and details added. Rendered with [three.js](https://threejs.org) (MIT)
- Map: [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3), tiles by [OpenFreeMap](https://openfreemap.org), data © OpenStreetMap contributors
- Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0, non-commercial use)

This project is not affiliated with Fiat or Stellantis. Fiat and 500e are their trademarks.
