"""Roost Builder: build wall screens for Home Assistant in the Roost Builder page.

The integration adds the Roost Builder page to the sidebar (for admins) and loads the screen card on every
dashboard. Each screen made in Roost Builder is saved as its own dashboard.
"""

from __future__ import annotations

import json
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .esp import async_setup_esp
from .const import DOMAIN, PANEL_ELEMENT, PANEL_ICON, PANEL_TITLE, PANEL_URL, SCRIPT, URL_BASE

FRONTEND = Path(__file__).parent / "frontend"


def _version() -> str:
    try:
        return json.loads((Path(__file__).parent / "manifest.json").read_text(encoding="utf-8"))["version"]
    except (OSError, ValueError, KeyError):
        return "0"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the files, load the screen card everywhere and add the Roost Builder page."""
    data = hass.data.setdefault(DOMAIN, {})
    version = await hass.async_add_executor_job(_version)
    url = f"{URL_BASE}/{SCRIPT}?v={version}"
    if not data.get("ws"):
        async_setup_esp(hass)
        data["ws"] = True
    if not data.get("static"):
        await hass.http.async_register_static_paths([StaticPathConfig(URL_BASE, str(FRONTEND), False)])
        data["static"] = True
    frontend.add_extra_js_url(hass, url)
    data["url"] = url
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=url,
        require_admin=True,
        config={},
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Take the Roost Builder page away again. Dashboards made with it stay."""
    data = hass.data.get(DOMAIN, {})
    frontend.async_remove_panel(hass, PANEL_URL)
    if data.get("url"):
        frontend.remove_extra_js_url(hass, data["url"])
    return True
