"""Accès à la voiture : simulateur (démo) ou serveurs Fiat via py-uconnect."""
from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass

from . import address, weather
from .actions import ACTIONS, REPORTS


class CarError(Exception):
    pass


@dataclass
class Status:
    battery: float | None  # pourcentage
    plugged_in: bool | None


class DemoCar:
    """Voiture simulée : aucune connexion réseau."""

    name = "Fiat 500e (démo)"

    def __init__(self, battery: float = 80, plugged_in: bool = False):
        self.battery = battery
        self.plugged_in = plugged_in
        self.heating = False
        self.fail = False
        self.sent: list = []
        self.locked = True
        self.outside: float | None = 4.0

    async def home(self, fresh: bool = False) -> dict:
        return {"address": "Adresse de démonstration", "battery": self.battery, "plugged_in": self.plugged_in, "charging": False,
                "range": "210 km", "locked": self.locked, "trunk_locked": True,
                "location": {"lat": 48.8584, "lon": 2.2945, "updated": "démo"},
                "outside": self.outside, "actions": list(ACTIONS)}

    async def details(self) -> dict:
        return {
            "rows": [["Autonomie", "210 km"], ["Portes", "verrouillées"], ["Compteur", "12 345 km"]],
            "location": {"lat": 48.8584, "lon": 2.2945, "updated": "démo"},
            "actions": list(ACTIONS), "settings": ["temperature", "charge_level", "destination"],
        }

    def _record(self, *what):
        if self.fail:
            raise CarError("Commande refusée par la voiture (simulation)")
        self.sent.append(what)

    async def action(self, name: str) -> None:
        self._record(name)
        if name in ("lock", "unlock"):
            self.locked = name == "lock"

    async def temperature(self, celsius: float) -> None:
        self._record("temperature", celsius)

    async def charge_level(self, level: str, max_soc: int | None) -> None:
        self._record("charge_level", level, max_soc)

    async def destination(self, lat: float, lon: float, name: str) -> None:
        self._record("destination", lat, lon, name)

    async def report(self, key: str):
        if key == "health":
            values = {"odometer": "30000.000", "daysToService": "365", "distanceToService": "15000",
                      "isServiceNeeded": "0.0", "ABSIndLampStatus": "0.0", "airbagIndLamp": "1.0",
                      "tirePressureLF": "null"}
            return {"reportCard": {"timestamp": 1798541116284,
                                   "items": [{"itemKey": k, "value": v} for k, v in values.items()]}}
        if key == "vehicle":
            return {"enabled_services": ["ROPRECOND", "SVLA", "XYZ"], "supported_commands": ["RDL"]}
        return {"items": [{"libellé": REPORTS[key][0], "vin": "VIN-DEMO", "batteryLevel": 78,
                           "isPlugged": False, "timestamp": 1798541116284}]}

    async def status(self) -> Status:
        return Status(self.battery, self.plugged_in)

    async def preheat(self) -> None:
        if self.fail:
            raise CarError("Commande refusée par la voiture (simulation)")
        self.heating = True
        if not self.plugged_in:
            self.battery = max(0, self.battery - 2)

    async def stop(self) -> None:
        if self.fail:
            raise CarError("Commande refusée par la voiture (simulation)")
        self.heating = False


class UconnectCar:
    """Voiture réelle. Essayé sur une 500e : un cycle démarré puis arrêté."""

    name = "Fiat 500e"

    def __init__(self, email: str, password: str, pin: str, vin: str | None = None):
        from py_uconnect import brands
        from py_uconnect.client import Client

        self._make = lambda: Client(email, password, pin, brands.FIAT_EU)
        self._client = None
        self._vin = vin
        self._lock = asyncio.Lock()
        self._read_at = 0.0  # évite d'interroger Fiat à chaque section d'un rapport

    async def _vehicle(self):
        # Le client est créé ici pour vivre dans la boucle asyncio du serveur.
        if self._client is None:
            self._client = self._make()
        if self._read_at and time.monotonic() - self._read_at < 30:
            vehicles = self._client.get_vehicles()
        else:
            vehicles = await self._client.refresh()
            self._read_at = time.monotonic()
        if self._vin is None:
            if len(vehicles) != 1:
                raise CarError("Précisez le VIN : FIAT_VIN=...")
            self._vin = next(iter(vehicles))
        if self._vin not in vehicles:
            raise CarError("Véhicule introuvable sur ce compte")
        return vehicles[self._vin]

    async def status(self) -> Status:
        async with self._lock:
            try:
                v = await self._vehicle()
            except CarError:
                raise
            except Exception as e:
                raise CarError(f"Fiat injoignable : {type(e).__name__}") from e
            return Status(v.state_of_charge, v.plugged_in)

    async def _send(self, on: bool) -> None:
        from py_uconnect.command import COMMAND_PRECOND_OFF, COMMAND_PRECOND_ON

        cmd = COMMAND_PRECOND_ON if on else COMMAND_PRECOND_OFF
        async with self._lock:
            try:
                v = await self._vehicle()
                if not v.supports(cmd):
                    raise CarError("Commande non disponible (abonnement Fiat ?)")
                ok = await self._client.command_verify(v.vin, cmd)
            except CarError:
                raise
            except Exception as e:
                raise CarError(f"Échec de la commande : {type(e).__name__}") from e
            finally:
                self._read_at = 0.0
            if not ok:
                raise CarError("La voiture a refusé la commande")

    async def preheat(self) -> None:
        await self._send(True)

    async def stop(self) -> None:
        await self._send(False)

    async def _call(self, fn):
        """Exécute fn(véhicule) et traduit les erreurs sans exposer de détails sensibles."""
        async with self._lock:
            try:
                return await fn(await self._vehicle())
            except CarError:
                raise
            except Exception as e:
                code = getattr(e, "status", None)
                raise CarError(f"Échec : {type(e).__name__}" + (f" ({code})" if code else "")) from e

    async def _verify(self, vin: str, correlation_id: str) -> None:
        if not await self._client.wait_for_operation(vin, correlation_id):
            raise CarError("La voiture a refusé la commande")

    async def home(self, fresh: bool = False) -> dict:
        from py_uconnect import command

        if fresh:
            self._read_at = 0.0

        async def read(v):
            doors = [v.door_driver_locked, v.door_passenger_locked,
                     v.door_rear_left_locked, v.door_rear_right_locked]
            known = [d for d in doors if d is not None]
            loc = getattr(v, "location", None)
            distance = v.distance_to_empty
            return {
                "battery": v.state_of_charge, "plugged_in": v.plugged_in, "charging": v.charging,
                "range": None if distance is None else f"{distance:g} {v.distance_to_empty_unit or ''}".strip(),
                "locked": all(known) if known else None, "trunk_locked": v.trunk_locked,
                "location": None if not loc or loc.latitude is None or loc.longitude is None else
                    {"lat": loc.latitude, "lon": loc.longitude, "updated": str(loc.updated or "")},
                "actions": [k for k, a in ACTIONS.items() if v.supports(getattr(command, a.command))],
            }

        data = await self._call(read)
        loc = data["location"]
        data["outside"] = data["address"] = None
        if loc:
            data["outside"], data["address"] = await asyncio.gather(
                weather.temperature(loc["lat"], loc["lon"]), address.reverse(loc["lat"], loc["lon"]))
        return data

    async def details(self) -> dict:
        from py_uconnect import command

        async def read(v):
            def yes(value, a, b):
                return None if value is None else (a if value else b)

            def unit(value, u=""):
                return None if value is None else f"{value:g} {u or ''}".strip()

            doors = [v.door_driver_locked, v.door_passenger_locked,
                     v.door_rear_left_locked, v.door_rear_right_locked]
            known = [d for d in doors if d is not None]
            rows = [
                ["Autonomie", unit(v.distance_to_empty, v.distance_to_empty_unit)],
                ["Recharge", v.charging_status or yes(v.charging, "en cours", "non")],
                ["Charge complète (borne)", unit(v.time_to_fully_charge_l2, "min")],
                ["Portes", yes(all(known) if known else None, "verrouillées", "déverrouillées")],
                ["Coffre", yes(v.trunk_locked, "verrouillé", "non verrouillé")],
                ["Climatisation", yes(v.hvac_on, "en marche", "arrêtée")],
                ["Compteur", unit(v.odometer, v.odometer_unit)],
                ["Batterie 12 V", unit(v.battery_voltage, "V")],
                ["Entretien dans", unit(v.days_to_service, "jours")],
            ]
            for side, label in (("front_left", "avant gauche"), ("front_right", "avant droit"),
                                ("rear_left", "arrière gauche"), ("rear_right", "arrière droit")):
                rows.append([f"Pneu {label}", unit(getattr(v, f"wheel_{side}_pressure"),
                                                    getattr(v, f"wheel_{side}_pressure_unit"))])
            loc = getattr(v, "location", None)
            settings = ["destination"]
            if v.supports(command.COMMAND_HVAC_ON):
                settings.append("temperature")
            if command.schedule_endpoint(v.enabled_services):
                settings.append("charge_level")
            return {
                "rows": [r for r in rows if r[1] is not None],
                "location": None if not loc or loc.latitude is None else
                    {"lat": loc.latitude, "lon": loc.longitude, "updated": str(loc.updated or "")},
                "actions": [k for k, a in ACTIONS.items() if v.supports(getattr(command, a.command))],
                "settings": settings,
            }

        return await self._call(read)

    async def action(self, name: str) -> None:
        from py_uconnect import command

        cmd = getattr(command, ACTIONS[name].command)

        async def send(v):
            if not v.supports(cmd):
                raise CarError("Commande non disponible sur ce véhicule")
            if not await self._client.command_verify(v.vin, cmd):
                raise CarError("La voiture a refusé la commande")

        try:
            await self._call(send)
        finally:
            self._read_at = 0.0

    async def temperature(self, celsius: float) -> None:
        from py_uconnect import command

        async def send(v):
            if not v.supports(command.COMMAND_HVAC_ON):
                raise CarError("Réglage de température non disponible")
            params = command.hvac_params(celsius)
            if not await self._client.command_verify(v.vin, command.COMMAND_HVAC_ON, params):
                raise CarError("La voiture a refusé la commande")

        await self._call(send)

    async def charge_level(self, level: str, max_soc: int | None) -> None:
        from py_uconnect.models import ChargingLevel

        async def send(v):
            cid = await self._client.set_charging_level(v.vin, ChargingLevel(level), max_soc)
            await self._verify(v.vin, cid)

        await self._call(send)

    async def destination(self, lat: float, lon: float, name: str) -> None:
        async def send(v):
            cid = await self._client.api.send_destination(v.vin, lat, lon, name)
            await self._verify(v.vin, cid)

        await self._call(send)

    async def report(self, key: str):
        async def read(v):
            method = REPORTS[key][1]
            if method is None:
                return json.loads(v.to_json())
            return await getattr(self._client.api, method)(v.vin)

        return await self._call(read)
