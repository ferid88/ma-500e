"""Serveur web. Lancement : python -m app.main"""
from __future__ import annotations

import asyncio
import os
import secrets
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .actions import ACTIONS, REPORTS
from .auth import SESSION_SECONDS, Auth
from .car import CarError, DemoCar, UconnectCar
from .heating import Heater, Schedules

STATIC = Path(__file__).parent / "static"
# Seul hôte externe autorisé dans la page : le fond de carte.
TILES = "https://tiles.openfreemap.org"
CSP = f"default-src 'self'; connect-src 'self' {TILES}; img-src 'self' data: blob: {TILES}; worker-src 'self'"


class Code(BaseModel):
    code: str


class Start(BaseModel):
    minutes: int = 15


class Schedule(BaseModel):
    time: str
    days: list[int]
    minutes: int = 15


class Confirm(BaseModel):
    credential: dict | None = None


class Temperature(BaseModel):
    celsius: float = Field(ge=16, le=28)


class ChargeLevel(BaseModel):
    level: str = Field(pattern="^LEVEL_(ONE|TWO|THREE|FOUR|FIVE)$")
    max_soc: int | None = Field(default=None, ge=50, le=100)


class Destination(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    name: str = Field(min_length=1, max_length=80)


def make_car():
    if os.environ.get("DEMO", "1") != "0":
        return DemoCar()
    import keyring

    values = {k: keyring.get_password("fiat500e-chauffage", k) for k in ("email", "password", "pin")}
    if not all(values.values()):
        raise SystemExit("Identifiants absents : lancez python -m app.account")
    return UconnectCar(**values, vin=os.environ.get("FIAT_VIN"))


def create_app(car, data: Path, origin: str, setup_code: str, min_battery: int = 30) -> FastAPI:
    host = urlparse(origin).hostname
    auth = Auth(data / "passkeys.json", host, origin, setup_code)
    heater = Heater(car, min_battery)
    schedules = Schedules(data / "schedules.json", heater)

    @asynccontextmanager
    async def lifespan(app):
        task = asyncio.create_task(schedules.run())
        yield
        task.cancel()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[host])
    app.state.auth, app.state.heater, app.state.schedules = auth, heater, schedules

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        if request.method != "GET" and request.headers.get("origin") != origin:
            return JSONResponse({"detail": "Origine refusée"}, status_code=403)
        response = await call_next(request)
        response.headers["Content-Security-Policy"] = CSP
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(CarError)
    async def car_error(request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=409)

    @app.exception_handler(Exception)
    async def other_error(request, exc):
        return JSONResponse({"detail": "Erreur du serveur"}, status_code=500)

    @app.exception_handler(ValueError)
    async def value_error(request, exc):
        return JSONResponse({"detail": str(exc)}, status_code=400)

    def logged_in(request: Request):
        if not auth.valid(request.cookies.get("session")):
            raise HTTPException(401, "Connexion requise")

    def cookie(response: Response, token: str):
        response.set_cookie("session", token, max_age=SESSION_SECONDS, httponly=True,
                            samesite="strict", secure=origin.startswith("https"))
        return {"ok": True}

    def checked(fn, *args):
        try:
            return fn(*args)
        except ValueError:
            raise
        except Exception as e:  # erreurs de vérification WebAuthn
            raise HTTPException(400, "Passkey refusée") from e

    @app.get("/api/auth/state")
    async def state():
        return {"registered": bool(auth.keys)}

    @app.post("/api/auth/register/options")
    async def register_options(body: Code):
        return auth.register_options(body.code)

    @app.post("/api/auth/register")
    async def register(credential: dict, response: Response):
        return cookie(response, checked(auth.register, credential))

    @app.post("/api/auth/login/options")
    async def login_options():
        return auth.login_options()

    @app.post("/api/auth/login")
    async def login(credential: dict, response: Response):
        return cookie(response, checked(auth.login, credential))

    @app.get("/api/status", dependencies=[Depends(logged_in)])
    async def status():
        s = await car.status()
        return {"name": car.name, "battery": s.battery, "plugged_in": s.plugged_in,
                "message": heater.message, "keeping": heater.keeping,
                "until": heater.until.strftime("%H:%M") if heater.until else None,
                "min_battery": heater.min_battery, "schedules": schedules.items}

    @app.get("/api/home", dependencies=[Depends(logged_in)])
    async def home(fresh: bool = False):
        data = await car.home(fresh)
        return {**data, "name": car.name, "remaining": heater.remaining, "total": round(heater.total),
                "read": datetime.now().strftime("%H:%M")}

    @app.post("/api/start", dependencies=[Depends(logged_in)])
    async def start(body: Start):
        await heater.start(body.minutes)
        return {"ok": True}

    @app.post("/api/stop", dependencies=[Depends(logged_in)])
    async def stop():
        await heater.stop()
        return {"ok": True}

    @app.post("/api/schedules", dependencies=[Depends(logged_in)])
    async def add(body: Schedule):
        return schedules.add(body.time, body.days, body.minutes)

    @app.delete("/api/schedules/{item_id}", dependencies=[Depends(logged_in)])
    async def delete(item_id: str):
        schedules.remove(item_id)
        return {"ok": True}

    def known(name: str):
        if name not in ACTIONS:
            raise HTTPException(404, "Commande inconnue")
        return ACTIONS[name]

    @app.get("/api/details", dependencies=[Depends(logged_in)])
    async def details():
        d = await car.details()
        d["actions"] = [{"id": k, "label": ACTIONS[k].label, "group": ACTIONS[k].group,
                         "sensitive": ACTIONS[k].sensitive} for k in d["actions"]]
        d["reports"] = [{"id": k, "label": v[0]} for k, v in REPORTS.items()]
        return d

    @app.post("/api/actions/{name}/confirm", dependencies=[Depends(logged_in)])
    async def confirm(name: str):
        known(name)
        return auth.confirm_options(name)

    @app.post("/api/actions/{name}", dependencies=[Depends(logged_in)])
    async def action(name: str, body: Confirm):
        if known(name).sensitive:
            if not body.credential:
                raise HTTPException(403, "Validation Face ID requise")
            checked(auth.confirm, name, body.credential)
        await car.action(name)
        return {"ok": True}

    @app.post("/api/temperature", dependencies=[Depends(logged_in)])
    async def temperature(body: Temperature):
        await car.temperature(body.celsius)
        return {"ok": True}

    @app.post("/api/charge-level", dependencies=[Depends(logged_in)])
    async def charge_level(body: ChargeLevel):
        await car.charge_level(body.level, body.max_soc)
        return {"ok": True}

    @app.post("/api/destination", dependencies=[Depends(logged_in)])
    async def destination(body: Destination):
        await car.destination(body.lat, body.lon, body.name)
        return {"ok": True}

    @app.get("/api/reports/{key}", dependencies=[Depends(logged_in)])
    async def report(key: str):
        if key not in REPORTS:
            raise HTTPException(404, "Rapport inconnu")
        return {"data": await car.report(key)}

    app.mount("/", StaticFiles(directory=STATIC, html=True))
    return app


def main():
    import uvicorn

    origin = os.environ.get("ORIGIN", "http://localhost:8000")
    url = urlparse(origin)
    cert, key = os.environ.get("TLS_CERT"), os.environ.get("TLS_KEY")
    if url.scheme == "https" and not (cert and key):
        raise SystemExit("ORIGIN en https : définissez TLS_CERT et TLS_KEY")
    code = secrets.token_hex(4)
    app = create_app(make_car(), Path(os.environ.get("DATA_DIR", "data")), origin, code,
                     int(os.environ.get("MIN_BATTERY", "30")))
    if not app.state.auth.keys:
        print(f"Code d'installation : {code}")
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=url.port or 8000,
                ssl_certfile=cert, ssl_keyfile=key)


if __name__ == "__main__":
    main()
