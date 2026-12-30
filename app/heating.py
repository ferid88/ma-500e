"""Chauffage, mode « Garder au chaud » et programmation."""
from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from .car import CarError

log = logging.getLogger("chauffage")

CYCLE_MINUTES = 15
PAUSE_MINUTES = 6  # la voiture accepte la reprise après environ 5 min
MAX_MINUTES = 120  # temps de chauffe cumulé, hors pauses


class Heater:
    def __init__(self, car, min_battery: int = 30, cycle_seconds: float = CYCLE_MINUTES * 60,
                 pause_seconds: float = PAUSE_MINUTES * 60):
        self.car = car
        self.min_battery = min_battery
        self.cycle_seconds = cycle_seconds
        self.pause_seconds = pause_seconds
        self.message = "Prêt"
        self.until: datetime | None = None
        self.ends: datetime | None = None  # fin prévue, cycle unique compris
        self.total = 0.0
        self._task: asyncio.Task | None = None
        self._lock = asyncio.Lock()

    @property
    def keeping(self) -> bool:
        return self._task is not None and not self._task.done()

    @property
    def remaining(self) -> int:
        """Secondes restantes d'après ce que l'application a lancé."""
        if not self.ends:
            return 0
        return max(0, round((self.ends - datetime.now()).total_seconds()))

    async def _check_battery(self) -> None:
        s = await self.car.status()
        if s.plugged_in:
            return
        if s.battery is None:
            raise CarError("Niveau de batterie inconnu : chauffage non lancé")
        if s.battery < self.min_battery:
            raise CarError(f"Batterie sous le seuil de {self.min_battery} %")

    async def _cancel(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        self.until = self.ends = None

    async def start(self, minutes: int = CYCLE_MINUTES) -> None:
        """Un cycle, ou des cycles répétés si minutes > 15."""
        if not CYCLE_MINUTES <= minutes <= MAX_MINUTES or minutes % CYCLE_MINUTES:
            raise ValueError("Durée : multiple de 15, entre 15 et 120 minutes")
        async with self._lock:
            await self._cancel()
            await self._check_battery()
            await self.car.preheat()
            self.message = "Chauffage lancé"
            cycles = minutes // CYCLE_MINUTES
            self.total = cycles * self.cycle_seconds + (cycles - 1) * self.pause_seconds
            self.ends = datetime.now() + timedelta(seconds=self.total)
            if cycles > 1:
                self.until = self.ends
                self.message = "Garder au chaud actif"
                self._task = asyncio.create_task(self._keep(minutes // CYCLE_MINUTES - 1))

    async def _keep(self, remaining: int) -> None:
        try:
            for _ in range(remaining):
                await asyncio.sleep(self.cycle_seconds + self.pause_seconds)
                await self._check_battery()
                await self.car.preheat()
            await asyncio.sleep(self.cycle_seconds)
            self.message = "Durée terminée"
        except CarError as e:
            # Aucune relance après un refus : on ne force pas la voiture ni le serveur.
            self.ends = None
            self.message = f"Arrêt automatique : {e}"
        except Exception:
            log.exception("Erreur dans la boucle de chauffage")
            self.ends = None
            self.message = "Arrêt automatique : erreur inattendue"
        finally:
            self.until = None

    async def stop(self) -> None:
        async with self._lock:
            await self._cancel()  # la boucle est coupée même si l'envoi échoue
            await self.car.stop()
            self.ends = None
            self.message = "Chauffage arrêté"


class Schedules:
    """Programmations hebdomadaires, enregistrées dans un fichier JSON."""

    def __init__(self, path: Path, heater: Heater):
        self.path = path
        self.heater = heater
        self.items: list[dict] = json.loads(path.read_text()) if path.exists() else []
        self._fired: dict[str, str] = {}

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.items, indent=2))

    def add(self, time: str, days: list[int], minutes: int) -> dict:
        datetime.strptime(time, "%H:%M")
        if len(time) != 5 or not days or any(d not in range(7) for d in days):
            raise ValueError("Heure ou jours invalides")
        if minutes not in range(15, MAX_MINUTES + 1, CYCLE_MINUTES):
            raise ValueError("Durée invalide")
        item = {"id": uuid.uuid4().hex, "time": time, "days": sorted(set(days)), "minutes": minutes}
        self.items.append(item)
        self._save()
        return item

    def remove(self, item_id: str) -> None:
        self.items = [i for i in self.items if i["id"] != item_id]
        self._save()

    async def tick(self, now: datetime) -> None:
        stamp = now.strftime("%Y-%m-%d %H:%M")
        for i in list(self.items):
            if now.weekday() in i["days"] and now.strftime("%H:%M") == i["time"] and self._fired.get(i["id"]) != stamp:
                self._fired[i["id"]] = stamp
                try:
                    await self.heater.start(i["minutes"])
                except (CarError, ValueError) as e:
                    self.heater.message = f"Programmation {i['time']} non lancée : {e}"

    async def run(self) -> None:
        while True:
            try:
                await self.tick(datetime.now())
            except Exception:
                log.exception("Erreur de programmation")
            await asyncio.sleep(20)
