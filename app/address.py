"""Adresse de la voiture (géocodage inverse de l'IGN, Base Adresse Nationale, France).

La position exacte est envoyée à data.geopf.fr.
"""
from __future__ import annotations

import asyncio
import json
from urllib.parse import urlencode
from urllib.request import urlopen

URL = "https://data.geopf.fr/geocodage/reverse"
_cache: dict[tuple[float, float], str] = {}


def _fetch(lat: float, lon: float) -> str | None:
    with urlopen(f"{URL}?{urlencode({'lat': lat, 'lon': lon, 'limit': 1})}", timeout=5) as r:
        found = json.load(r)["features"]
    return found[0]["properties"]["label"] if found else None


async def reverse(lat: float, lon: float) -> str | None:
    key = (round(lat, 4), round(lon, 4))
    if key not in _cache:
        try:
            label = await asyncio.to_thread(_fetch, *key)
        except Exception:  # sans adresse, le lien vers Plans reste proposé
            return None
        if not label:
            return None
        _cache[key] = label
    return _cache[key]
