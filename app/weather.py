"""Température extérieure près de la voiture (Open-Meteo, CC BY 4.0, usage non commercial).

Seule une position arrondie (environ 1 km) est envoyée.
"""
from __future__ import annotations

import asyncio
import json
import time
from urllib.parse import urlencode
from urllib.request import urlopen

URL = "https://api.open-meteo.com/v1/forecast"
_cache: dict[tuple[float, float], tuple[float, float]] = {}


def _fetch(lat: float, lon: float) -> float:
    query = urlencode({"latitude": lat, "longitude": lon, "current": "temperature_2m"})
    with urlopen(f"{URL}?{query}", timeout=5) as r:
        return float(json.load(r)["current"]["temperature_2m"])


async def temperature(lat: float, lon: float) -> float | None:
    key = (round(lat, 2), round(lon, 2))
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < 600:
        return hit[1]
    try:
        value = await asyncio.to_thread(_fetch, *key)
    except Exception:  # pas de météo : l'accueil reste utilisable
        return None
    _cache[key] = (time.monotonic(), value)
    return value
