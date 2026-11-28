<p align="center"><img src="docs/images/logo.png" width="160" alt="Roost Dashboard logo: the Roost rooster in front of a screen of cards"></p>

# Roost Dashboard

Build a wall screen for Home Assistant by dragging cards onto it. Pick your screen, drop cards where you want them, pull a corner to resize, and save.

It works with [Roost Cards](https://github.com/HRadhi4/Roost-card), with Home Assistant's own cards, and with any other custom card.

![A screen built with Roost Dashboard](docs/images/screen-landscape.png)

## What it does

- **Starts from your screen.** Choose "This screen" and it measures the screen you are on, or pick Echo Show 5, 8 or 15, Shelly Wall Display, Sonoff NSPanel Pro, an ESP32 screen, a tablet, a phone, or type your own size.
- **Drag and drop.** Your cards are shown as live pictures. Drag one onto the screen, or tap it to place it in the first free space. Everything snaps to a grid, so it lines up.
- **Resize by the corner.** Tap a card and pull its yellow corner. Or use Smaller, Bigger and Fill.
- **One menu.** With nothing selected you see all your cards. Tap a card on the screen and the same menu shows that card's settings. Tap outside and the cards come back.
- **Turn the screen.** Landscape and portrait each keep their own cards, sizes and places. Hide a card in one direction and keep it in the other.
- **One-tap arrangements.** ¾ + ¼, half + half, ⅔ + ⅓, or an even grid.
- **A background behind the cards.** Home Assistant's own, six ready-made ones (Night sky, Dusk, Ocean, Forest, Sand, Cloud), one colour, or your own picture, which you can darken and soften so the cards stand out.
- **Wall screen.** Hide Home Assistant's top bar and side bar on this page, so the screen shows only your cards. They come back while you edit.
- **Dim at night.** Pick the hours and how dark. A touch brightens it for half a minute.
- **Space between cards**, from none to roomy.
- **Duplicate** a card, **Undo** and **Redo**. On a keyboard: arrows move the tapped card, Delete removes it, Ctrl+Z and Ctrl+Y undo and redo.
- **Light and dark**, following your device.

| All your cards, as live pictures | A card's settings | Portrait keeps its own arrangement |
| --- | --- | --- |
| ![The builder with the list of cards](docs/images/builder-cards-light.png) | ![A selected card and its settings](docs/images/builder-selected.png) | ![The portrait arrangement](docs/images/builder-portrait.png) |

| Background | Screen settings | On the wall |
| --- | --- | --- |
| ![Picking a background](docs/images/builder-background.png) | ![Space, wall screen and night dimming](docs/images/builder-screen.png) | ![The finished screen with a Dusk background](docs/images/wall-screen.png) |

It follows your device's dark mode:

![The builder in dark mode](docs/images/builder-cards-dark.png)

## Install

### With HACS

1. Open HACS in Home Assistant.
2. Open the menu (three dots) and choose **Custom repositories**.
3. Paste `https://github.com/HRadhi4/Roost-Dashboard`, choose **Dashboard** as the type, and press **Add**.
4. Find **Roost Dashboard** in the list and press **Download**.
5. Reload the page.

### By hand

1. Download `roost-dashboard.js` from the `dist` folder.
2. Put it in your Home Assistant `config/www` folder.
3. In **Settings → Dashboards → Resources** add `/local/roost-dashboard.js` as a JavaScript module.

## Use it

1. Make a new dashboard view and set its type to **Panel (1 card)**, so the screen can use the whole page.
2. Add the card **Roost Dashboard**.
3. Press **Open the builder**.
4. Pick your screen at the top, then drag cards from the right onto the screen.
5. Press **Rotate** to arrange the tall (portrait) version.
6. With no card tapped, the menu on the right has three tabs: **Cards**, **Background** and **Screen** (space between cards, wall screen, night dimming).
7. Press **Save** in the builder, then **Save** in Home Assistant.

To change it later, edit the card and press **Open the builder** again.

## Which screens work

| Screen | Works? |
| --- | --- |
| Tablets, phones, computers | Yes |
| Echo Show (through its browser) | Yes |
| Shelly Wall Display | Yes, with Shelly firmware that can open Home Assistant. Its hardware is modest, so keep the screen simple. |
| Sonoff NSPanel Pro | Yes. It is an Android device and shows the dashboard in a browser app. |
| Sonoff NSPanel (not Pro) | No. It has no browser. |
| ESP32 screens | Not by themselves: they have no browser. The size presets are there for setups that send a picture of the dashboard to the ESP32. Treat this as experimental. |

The preset sizes are starting points. If your screen is different, choose **My own size** and type its width and height.

## Good to know

- The arrangement is saved inside your Home Assistant dashboard, so Home Assistant backups include it.
- A red outline in the builder means two cards overlap.
- For a picture background, put the picture in Home Assistant's **www** folder and write `/local/` and its name, for example `/local/wall.jpg`.
- The settings shown for a card are that card's own settings, exactly as in Home Assistant.

## Licence

GPL-3.0. See [LICENSE](LICENSE).
