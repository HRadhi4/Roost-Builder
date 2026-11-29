"""ESP32 panels: save a screen as an ESPHome file, build it, give the browser its software, add the panel.

Everything goes through the ESPHome add-on (its builder), the same way Home Assistant's own ESPHome
integration talks to it. The first install is done by the browser over USB; later ones go over Wi-Fi.
"""

from __future__ import annotations

import asyncio
from collections import deque
import logging
from pathlib import Path
import re
import time

import aiohttp
from aiohttp import web
import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)

NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,30}$")
ADDON = "5c53de3b_esphome"
JOBS = "roost_builder_esp_jobs"
SECRET = re.compile(r"^(wifi_ssid|wifi_password):", re.M)


def _folder(hass: HomeAssistant) -> Path:
    return Path(hass.config.path("esphome"))


def _q(value: str) -> str:
    """A value for secrets.yaml, always in double quotes."""
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _wifi_known(folder: Path) -> bool:
    secrets = folder / "secrets.yaml"
    words = secrets.read_text(encoding="utf-8") if secrets.exists() else ""
    return len(set(SECRET.findall(words))) == 2


def _write(folder: Path, name: str, text: str, replace: bool, ssid: str | None, password: str | None) -> dict:
    """Write the panel's file (and the Wi-Fi, when given) into ESPHome's folder."""
    folder.mkdir(parents=True, exist_ok=True)
    if ssid:
        secrets = folder / "secrets.yaml"
        old = secrets.read_text(encoding="utf-8") if secrets.exists() else ""
        keep = [line for line in old.splitlines() if not SECRET.match(line)]
        keep += [f"wifi_ssid: {_q(ssid)}", f"wifi_password: {_q(password or '')}"]
        secrets.write_text("\n".join(keep).strip("\n") + "\n", encoding="utf-8")
    target = folder / f"{name}.yaml"
    if target.exists() and not replace and not target.read_text(encoding="utf-8").startswith("# Made by Roost Builder"):
        return {"saved": False, "exists": True, "file": target.name, "wifi": _wifi_known(folder)}
    tmp = folder / f".{name}.roost.tmp"
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(target)
    return {"saved": True, "exists": False, "file": target.name, "wifi": _wifi_known(folder)}


async def _dashboard(hass: HomeAssistant):
    """The ESPHome add-on's builder, as Home Assistant's ESPHome integration knows it (or None)."""
    try:
        from homeassistant.components.esphome.dashboard import (  # noqa: PLC0415
            async_get_or_create_dashboard_manager,
        )
    except ImportError:
        return None
    try:
        manager = await async_get_or_create_dashboard_manager(hass)
    except Exception:  # noqa: BLE001  (an older or newer ESPHome integration)
        return None
    return manager.async_get() if manager else None


def _addon_state(hass: HomeAssistant) -> str:
    """'none' (no add-ons here), 'missing', 'stopped' or 'running'."""
    try:
        from homeassistant.helpers.hassio import is_hassio  # noqa: PLC0415

        if not is_hassio(hass):
            return "none"
        from homeassistant.components.hassio import get_addons_info  # noqa: PLC0415

        info = get_addons_info(hass) or {}
    except Exception:  # noqa: BLE001
        return "none"
    for slug, addon in info.items():
        if slug == ADDON or slug.endswith("_esphome"):
            return "running" if (addon or {}).get("state") == "started" else "stopped"
    return "missing"


def _entry_for(hass: HomeAssistant, name: str):
    for entry in hass.config_entries.async_entries("esphome"):
        if entry.data.get("device_name") == name or entry.unique_id == name or entry.title.lower().replace(" ", "-") == name:
            return entry
    return None


def _phase(line: str, now: str) -> str:
    low = line.lower()
    if any(w in low for w in ("installing", "downloading", "tool manager", "unpacking", "platform manager", "package manager")):
        return "tools"
    if any(w in low for w in ("compiling", "linking", "building", "archiving", "generating", "[source")):
        return "build"
    if any(w in low for w in ("uploading", "writing at", "ota", "connecting to")):
        return "send"
    return now


def _job(hass: HomeAssistant, name: str) -> dict:
    jobs = hass.data.setdefault(JOBS, {})
    return jobs.setdefault(name, {"state": "idle", "phase": "", "lines": deque(maxlen=12), "started": 0.0, "ended": 0.0, "ota": False})


def _job_out(job: dict) -> dict:
    return {**{k: v for k, v in job.items() if k not in ("lines", "task")}, "lines": list(job["lines"])[-4:], "now": time.time()}


async def _run(hass: HomeAssistant, name: str, ota: bool) -> None:
    """Build the panel's software; with ota, also send it to the panel over Wi-Fi."""
    job = _job(hass, name)
    conf = f"{name}.yaml"

    def line(text: str) -> None:
        for part in str(text).splitlines():
            part = re.sub(r"\x1b\[[0-9;]*m", "", part).strip()
            if part:
                job["lines"].append(part[:160])
                job["phase"] = _phase(part, job["phase"])

    try:
        dash = await _dashboard(hass)
        if dash is None:
            raise RuntimeError("no_esphome")
        job["phase"] = "build"
        if not await dash.api.compile(conf, line):
            raise RuntimeError("build_failed")
        if ota:
            job["phase"] = "send"
            if not await dash.api.upload(conf, "OTA", line):
                raise RuntimeError("send_failed")
        job["state"] = "done"
    except asyncio.CancelledError:
        job["state"] = "failed"
        job["error"] = "stopped"
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError) as err:
        job["state"] = "failed"
        job["error"] = "no_esphome"
        line(str(err))
    except RuntimeError as err:
        job["state"] = "failed"
        job["error"] = str(err)
    finally:
        job["ended"] = time.time()


async def _firmware(hass: HomeAssistant, name: str) -> bytes:
    """The whole software for a first install over USB (the 'factory' file) from ESPHome's builder."""
    dash = await _dashboard(hass)
    if dash is None:
        raise web.HTTPServiceUnavailable(text="no_esphome")
    session = async_get_clientsession(hass)
    conf = f"{name}.yaml"
    timeout = aiohttp.ClientTimeout(total=120)
    # the ESPHome builder of today: a one-time pass for the file, then the file
    try:
        async with session.ws_connect(f"{dash.url}/ws", timeout=aiohttp.ClientWSTimeout(ws_close=10)) as ws:
            await ws.send_json({"command": "firmware/download_token", "message_id": "roost", "args": {"configuration": conf, "file": "firmware.factory.bin"}})
            token = None
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                msg = await ws.receive_json(timeout=20)
                if msg.get("message_id") == "roost":
                    token = (msg.get("result") or {}).get("token")
                    break
        if token:
            async with session.get(f"{dash.url}/api/firmware/download", params={"token": token}, timeout=timeout) as resp:
                if resp.status == 200:
                    return await resp.read()
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, TypeError):
        pass
    # the ESPHome dashboard of before
    async with session.get(f"{dash.url}/download.bin", params={"configuration": conf, "file": "firmware.factory.bin"}, timeout=timeout) as resp:
        if resp.status == 200:
            return await resp.read()
    raise web.HTTPNotFound(text="not_built")


class FirmwareView(HomeAssistantView):
    """GET the panel's software, for the browser to put on the panel over USB."""

    url = "/api/roost_builder/esphome_firmware/{name}"
    name = "api:roost_builder:esphome_firmware"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, name: str) -> web.Response:
        user = request.get("hass_user")
        if user is None or not user.is_admin:
            raise web.HTTPUnauthorized
        if not NAME.match(name):
            raise web.HTTPBadRequest
        data = await _firmware(self.hass, name)
        return web.Response(body=data, content_type="application/octet-stream")


@websocket_api.websocket_command(
    {
        vol.Required("type"): "roost_builder/esphome_save",
        vol.Required("name"): str,
        vol.Required("yaml"): vol.All(str, vol.Length(max=600_000)),
        vol.Optional("replace", default=False): bool,
        vol.Optional("wifi_ssid"): vol.All(str, vol.Length(min=1, max=64), vol.Match(r"^[^\x00-\x1f\x7f]*$")),
        vol.Optional("wifi_password"): vol.All(str, vol.Length(max=64), vol.Match(r"^[^\x00-\x1f\x7f]*$")),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Save a panel made in Roost Builder as an ESPHome file (in the folder the ESPHome add-on reads)."""
    name = msg["name"]
    if not NAME.match(name):
        connection.send_error(msg["id"], "bad_name", "Use small letters, numbers and dashes.")
        return
    try:
        res = await hass.async_add_executor_job(_write, _folder(hass), name, msg["yaml"], msg["replace"], msg.get("wifi_ssid"), msg.get("wifi_password"))
    except OSError as err:
        connection.send_error(msg["id"], "write_failed", str(err))
        return
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({vol.Required("type"): "roost_builder/esphome_status", vol.Required("name"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_status(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Where things stand: the ESPHome add-on, the Wi-Fi, the panel's file, the panel in Home Assistant, a build."""
    name = msg["name"] if NAME.match(msg["name"]) else ""
    folder = _folder(hass)

    def files() -> tuple[bool, bool]:
        return _wifi_known(folder), bool(name) and (folder / f"{name}.yaml").exists()

    wifi, exists = await hass.async_add_executor_job(files)
    dash = await _dashboard(hass)
    entry = _entry_for(hass, name) if name else None
    connection.send_result(msg["id"], {
        "esphome": dash is not None,
        "addon": _addon_state(hass),
        "wifi": wifi,
        "exists": exists,
        "added": entry is not None,
        "job": _job_out(_job(hass, name)) if name else None,
    })


@websocket_api.websocket_command({vol.Required("type"): "roost_builder/esphome_build", vol.Required("name"): str, vol.Optional("ota", default=False): bool})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_build(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Start building the panel's software (and, with ota, sending it over Wi-Fi). Runs on when the page closes."""
    name = msg["name"]
    if not NAME.match(name):
        connection.send_error(msg["id"], "bad_name", "Use small letters, numbers and dashes.")
        return
    job = _job(hass, name)
    if job.get("task") and not job["task"].done():
        connection.send_result(msg["id"], _job_out(job))
        return
    job.update(state="running", phase="build", started=time.time(), ended=0.0, ota=msg["ota"], error="")
    job["lines"].clear()
    job["task"] = hass.async_create_background_task(_run(hass, name, msg["ota"]), f"roost_builder esphome {name}")
    connection.send_result(msg["id"], _job_out(job))


@websocket_api.websocket_command({vol.Required("type"): "roost_builder/esphome_add", vol.Required("name"): str})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_add(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Add the panel to Home Assistant once it is on the Wi-Fi, and let its buttons work.

    Returns {"added": True} when done, or {"added": False} while the panel cannot be found yet.
    """
    name = msg["name"]
    if not NAME.match(name):
        connection.send_error(msg["id"], "bad_name", "Use small letters, numbers and dashes.")
        return
    entry = _entry_for(hass, name)
    if entry is None:
        flow = None
        try:
            flow = await hass.config_entries.flow.async_init("esphome", context={"source": "user"}, data={"host": f"{name}.local", "port": 6053})
        except Exception as err:  # noqa: BLE001  (the panel is not on the Wi-Fi yet)
            _LOGGER.debug("Panel %s not reachable yet: %s", name, err)
        if flow and flow.get("type") != "create_entry" and flow.get("flow_id"):
            hass.config_entries.flow.async_abort(flow["flow_id"])
        entry = _entry_for(hass, name)
        if entry is None and flow and flow.get("type") == "create_entry":
            entry = flow.get("result")
    if entry is None:
        connection.send_result(msg["id"], {"added": False})
        return
    # the panel's buttons press things in Home Assistant: that is what it is for
    if not entry.options.get("allow_service_calls"):
        hass.config_entries.async_update_entry(entry, options={**entry.options, "allow_service_calls": True})
    connection.send_result(msg["id"], {"added": True, "title": entry.title})


def async_setup_esp(hass: HomeAssistant) -> None:
    """Add the panel commands and the software download (once)."""
    for cmd in (ws_save, ws_status, ws_build, ws_add):
        websocket_api.async_register_command(hass, cmd)
    hass.http.register_view(FirmwareView(hass))
