import asyncio
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.car import CarError, DemoCar
from app.heating import Heater, Schedules
from app.main import create_app

ORIGIN = "http://localhost:8000"


def run(coro):
    return asyncio.run(coro)


def test_low_battery_blocks():
    car = DemoCar(battery=20)
    with pytest.raises(CarError):
        run(Heater(car).start())
    assert not car.heating


def test_unknown_battery_blocks_unless_plugged():
    with pytest.raises(CarError):
        run(Heater(DemoCar(battery=None)).start())
    car = DemoCar(battery=None, plugged_in=True)
    run(Heater(car).start())
    assert car.heating


def test_keep_warm_stops_at_threshold():
    async def go():
        car = DemoCar(battery=35)
        h = Heater(car, cycle_seconds=0.01, pause_seconds=0)
        await h.start(120)
        await h._task
        return car, h

    car, h = run(go())
    assert "seuil" in h.message and not h.keeping
    assert car.battery == 29


def test_stop_cancels_loop_even_if_car_refuses():
    async def go():
        car = DemoCar()
        h = Heater(car, cycle_seconds=10)
        await h.start(60)
        car.fail = True
        with pytest.raises(CarError):
            await h.stop()
        assert not h.keeping

    run(go())


@pytest.mark.parametrize("minutes", [0, 20, 135])
def test_bad_duration(minutes):
    with pytest.raises(ValueError):
        run(Heater(DemoCar()).start(minutes))


def test_schedule_fires_once(tmp_path):
    async def go():
        car = DemoCar()
        s = Schedules(tmp_path / "s.json", Heater(car))
        s.add("07:30", [0], 15)
        monday = datetime(2027, 1, 4, 7, 30)
        await s.tick(monday)
        await s.tick(monday.replace(second=20))
        assert car.battery == 78

    run(go())


def test_api_requires_login_and_origin(tmp_path):
    car = DemoCar()
    with TestClient(create_app(car, tmp_path, ORIGIN, "abcd"), base_url=ORIGIN) as c:
        h = {"Origin": ORIGIN}
        assert c.get("/api/status").status_code == 401
        assert c.post("/api/start", json={}, headers=h).status_code == 401
        assert c.post("/api/start", json={}, headers={"Origin": "https://evil.example"}).status_code == 403
        assert c.post("/api/auth/register/options", json={"code": "nope"}, headers=h).status_code == 400
        assert not car.heating


def test_pause_between_cycles():
    async def go():
        car = DemoCar()
        h = Heater(car, cycle_seconds=0.05, pause_seconds=0.3)
        await h.start(30)
        await asyncio.sleep(0.2)  # cycle terminé, pause en cours
        assert car.battery == 78
        await asyncio.sleep(0.3)
        assert car.battery == 76
        await h.stop()

    run(go())


def test_actions_need_session_and_sensitive_need_face_id(tmp_path):
    car = DemoCar()
    app = create_app(car, tmp_path, ORIGIN, "abcd")
    h = {"Origin": ORIGIN}
    with TestClient(app, base_url=ORIGIN) as c:
        assert c.post("/api/actions/lock", json={}, headers=h).status_code == 401
        c.cookies.set("session", app.state.auth._session())
        assert c.post("/api/actions/lock", json={}, headers=h).status_code == 200
        assert c.post("/api/actions/unlock", json={}, headers=h).status_code == 403
        assert c.post("/api/actions/unlock", json={"credential": {"id": "x"}}, headers=h).status_code == 400
        assert c.post("/api/actions/nope", json={}, headers=h).status_code == 404
        assert c.post("/api/temperature", json={"celsius": 40}, headers=h).status_code == 422
        assert car.sent == [("lock",)]


def test_uconnect_adapter_matches_library():
    """Client simulé à l'image de la vraie bibliothèque : noms et signatures vérifiés."""
    from unittest.mock import create_autospec

    from py_uconnect import command
    from py_uconnect.api import API
    from py_uconnect.client import Client
    from py_uconnect.models import Vehicle

    from app.actions import ACTIONS, REPORTS
    from app.car import UconnectCar

    v = Vehicle(vin="TEST")
    v.enabled_services = ["RDL", "ROPRECOND", "ROHVACON", "CPCOOP"]
    client = create_autospec(Client, instance=True)
    client.api = create_autospec(API, instance=True)
    client.refresh.return_value = {"TEST": v}
    client.get_vehicles.return_value = {"TEST": v}
    client.command_verify.return_value = True
    client.wait_for_operation.return_value = True
    car = UconnectCar("e", "p", "0000")
    car._client = client

    async def go():
        d = await car.details()
        assert d["actions"] == ["lock"]
        assert {"temperature", "charge_level", "destination"} == set(d["settings"])
        await car.action("lock")
        await car.temperature(21)
        await car.charge_level("LEVEL_TWO", 80)
        await car.destination(48.0, 2.0, "x")
        for key in REPORTS:
            await car.report(key)
        with pytest.raises(CarError):
            await car.action("unlock")

    run(go())
    assert all(hasattr(command, a.command) for a in ACTIONS.values())


def test_remaining_time_follows_start_and_stop():
    async def go():
        h = Heater(DemoCar())
        assert h.remaining == 0
        await h.start(15)
        assert 890 <= h.remaining <= 900
        await h.stop()
        assert h.remaining == 0

    run(go())


def test_home_requires_login(tmp_path):
    client = TestClient(create_app(DemoCar(), tmp_path, ORIGIN, "code"), base_url=ORIGIN)
    assert client.get("/api/home").status_code == 401
    assert "tiles.openfreemap.org" in client.get("/").headers["content-security-policy"]
