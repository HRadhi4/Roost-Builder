<p align="center"><img src="docs/images/logo.png" width="160" alt="Roost Builder logo: the Roost rooster in a hard hat with a hammer, in front of a screen of cards"></p>

# Roost Builder

Build a wall screen for Home Assistant by dragging cards onto it. Pick your screen, drop cards where you want them, pull a corner to resize, and save.

It is made for [Roost Cards](https://github.com/HRadhi4/Roost-card): the builder lists and places the Roost Cards you have installed.

![A screen built with Roost Builder](docs/images/screen-landscape.png)

## What it does

- **Starts from your screen.** Choose "This screen" and it measures the screen you are on, or pick Echo Show 5, 8 or 15, Shelly Wall Display, Sonoff NSPanel Pro, an ESP32 screen, a tablet, a phone, or type your own size.
- **Drag and drop.** Every card is shown as a live picture of the whole card working, in a pretend home, so you see what it does even before you have the device. Drag one onto the screen, or tap it to place it in the first free space. The card follows your finger smoothly and snaps to the grid when you let go, so it lines up.
- **Resize by the corner.** Tap a card and pull its yellow corner. Or use the Smaller, Bigger and Fill buttons.
- **Keep cards together.** Hold Ctrl or Shift and tap two or more cards, then keep them in one column, one row, a grid or one swipe card. They move as one, and their sizes follow when you resize the group. A group can be opened to reorder its cards, take one out, split it again, or choose whether its cards stretch or keep their own height.
- **Start from a dashboard you have**, a **ready-made screen** (Home overview, Kitchen, Entrance, Bedroom, Majlis, a one-screen Car-style kiosk, and three whole-screen layouts in their own colours: Orbit, River and Deck, and Sky, the home under a lifelike sky) filled with your own devices, **your rooms** (each room gets half the screen), or **a file** someone shared.
- **One tap for the other direction.** An empty tall screen offers to lay out your landscape cards for it (and the other way round).
- **Cards never sit on each other.** A card let go over another goes to the nearest free place; blue guide lines show when edges line up.
- **Move or copy** a card to another page, or copy it and paste it on another screen, **lock** a card so it cannot move by accident, and **show a card only sometimes** (some hours, some people, or while a device is in a state).
- **Nothing lost:** your work is kept as you go, and a warning before saving lists cards that still need a device.
- **Pages.** Add pages and swipe between them on the wall; a marker (dots, lines or numbers) shows where you are. A navigation bar can show on every page.
- **A floating navigation bar.** Roost Nav floats over the screen: drag it to a corner, a side, the top, the bottom or the middle. At the bottom it can keep its own space (cards stop just above it) or float over the cards, which then scroll up past it.
- **One menu.** With nothing selected you see all your cards. Tap a card on the screen and the same menu shows that card's settings. Tap outside and the cards come back.
- **Turn the screen.** Landscape and portrait each keep their own cards, sizes and places. Hide a card in one direction and keep it in the other.
- **One-tap arrangements** from the Arrange menu: ¾ + ¼, half + half, ⅔ + ⅓, or an even grid.
- **Car-style kiosk.** A ready-made one-screen kiosk for a tablet or wall screen, inspired by car dashboards, in wide screen sizes: a map with everyone on it fills the screen, and the side bar's buttons change the card on the right in place (the music with messages dropping in above it, your car, your home). No pages; the side panel button opens your cards, and full screen hides Home Assistant's bars.

  <img src="https://raw.githubusercontent.com/HRadhi4/Roost-card/main/docs/gifs/car-map.gif" width="720" alt="The car map screen">
- **A background behind the cards.** Home Assistant's own, six ready-made ones (Night sky, Dusk, Ocean, Forest, Sand, Cloud), one colour, or your own picture, which you can darken and soften so the cards stand out.
- **Wall screen.** Hide Home Assistant's top bar and side bar on this page, so the screen shows only your cards. They come back while you edit. There is always a way back: the full screen button of your navigation bar, or, if the screen has none that everyone can see, a small floating button in the corner you choose.
- **Dim at night.** Pick the hours and how dark. A touch brightens it for half a minute.
- **Screen saver.** A big clock, or a clock on your photos, after a few minutes untouched.
- **Share a screen as a file** from the Roost Builder page.
- **Space between cards**, from none to roomy.
- **Duplicate** a card, **Undo** and **Redo**. On a keyboard: arrows move the tapped card, Delete removes it, Ctrl+Z and Ctrl+Y undo and redo.
- **Icons with names.** The buttons are icons; rest the pointer on one (or press and hold it on a touch screen) to see what it does.
- **Arabic**, right to left, when Home Assistant or the Roost language button is set to Arabic. Cards keep the places you gave them.
- **Light and dark**, following your device.

![Keeping two cards together in one column](docs/images/keep-together.gif)

| All your cards, as live pictures | A card's settings | Portrait keeps its own arrangement |
| --- | --- | --- |
| ![The builder with the list of cards](docs/images/builder-cards-light.png) | ![A selected card and its settings](docs/images/builder-selected.png) | ![The portrait arrangement](docs/images/builder-portrait.png) |

| Background | Screen settings | On the wall |
| --- | --- | --- |
| ![Picking a background](docs/images/builder-background.png) | ![Space, wall screen and night dimming](docs/images/builder-screen.png) | ![The finished screen with a Dusk background](docs/images/wall-screen.png) |

| The Arrange menu | In Arabic | In dark mode |
| --- | --- | --- |
| ![The Arrange menu](docs/images/builder-arrange.png) | ![The builder in Arabic](docs/images/builder-arabic.png) | ![The builder in dark mode](docs/images/builder-cards-dark.png) |

## Install

> [!IMPORTANT]
> **Install [Roost Cards](https://github.com/HRadhi4/Roost-card) first.** Roost Builder builds screens out of Roost Cards, so without them the builder has no cards to place. Roost Cards is in the HACS store: open HACS, search **Roost Cards**, press **Download**, and reload the page.

Roost Builder is an integration: it adds the **Roost Builder** page to the sidebar.

### With HACS

1. Make sure **Roost Cards** is installed (see above).
2. Open HACS in Home Assistant, search **Roost Builder** and press **Download**.
   (Not in the list yet? Open the menu (three dots) → **Custom repositories**, paste `https://github.com/HRadhi4/Roost-Builder`, choose **Integration**, press **Add**, then search again.)
3. Restart Home Assistant.
4. **Settings → Devices & services → Add integration →** search **Roost Builder** → **Submit**.
5. **Roost Builder** appears in the sidebar (for admins).

### By hand

1. Copy the `custom_components/roost_builder` folder into your Home Assistant `config/custom_components` folder.
2. Restart Home Assistant, then add the integration as in steps 4 and 5 above.

## Use it

| Your screens | A new screen |
| --- | --- |
| ![Roost Builder with two screens](docs/images/roost-builder.png) | ![Making a new screen](docs/images/roost-builder-new.png) |

Roost Builder uses **[Roost Cards](https://github.com/HRadhi4/Roost-card)**, so install Roost Cards from HACS first.

1. Open **Roost Builder** in the sidebar and press **New dashboard**.
2. Give it a name (for example *Kitchen screen*), pick an icon and the screen it is for. To start from one of your dashboards, choose it under **Start from**. Press **Create and open the builder**.
3. Drag cards from the right onto the screen. Tap a card to change it; pull its yellow corner to resize.
4. To keep cards together, hold **Ctrl** or **Shift**, tap them, and pick a column, a row, a grid or a swipe card.
5. The **Roost Nav** navigation bar floats over the screen: drag it to a corner, a side, the top, the bottom or the middle (on the sides it becomes a rail). Turn on **Show it on every page** to have it on all pages.
6. Need more than one screenful? Press **+** beside **Page 1** above the screen. On the wall screen you swipe between pages; the marker at the bottom (dots, lines or numbers) shows where you are.
7. Press the **portrait** button at the top to arrange the tall version.
8. With no card tapped, the menu on the right has three tabs: **Cards**, **Background** and **Screen** (grid, pages and their marker, fit to the screen, space between cards, wall screen, night dimming).
9. Press **Save** (the disk icon). The screen is now its own dashboard in the sidebar: open it on the device it is for.

On a keyboard:

| Key | What it does |
| --- | --- |
| **+** | Opens the list of cards, ready to search |
| **Delete** | Removes the chosen card |
| **Esc** | Lets go of the chosen card and shows the Cards, Background and Screen tabs |
| Arrows | Move the chosen card |
| **Ctrl** or **Shift** + tap | Choose several cards, then keep them in one column, one row, a grid or one swipe card |
| Ctrl+Z / Ctrl+Y | Undo / redo |

To change a screen later, press **Edit** next to it in Roost Builder, or the faint pencil in the corner of the screen itself (it opens the screen in Roost Builder). A screen card you put on one of your own dashboards is changed from that dashboard's card editor: open the card's settings and press **Open the builder**. Roost Builder saves only the dashboards it made, never your other dashboards.

## Which screens work

| Screen | Works? |
| --- | --- |
| Tablets, phones, computers | Yes |
| Echo Show (through its browser) | Yes |
| Shelly Wall Display | Yes, with Shelly firmware that can open Home Assistant. Its hardware is modest, so keep the screen simple. |
| Sonoff NSPanel Pro | Yes. It is an Android device and shows the dashboard in a browser app. |
| Sonoff NSPanel (not Pro) | No. It has no browser. |
| ESP32 touch panels | Yes, through ESPHome: Roost Builder turns the screen into the panel's own ESPHome file (see below). |

The preset sizes are starting points. If your screen is different, choose **My own size** and type its width and height.

## A card's own pop-up

Select a card and press **Design its pop-up**. Drag blocks from the list onto the picture of the pop-up: a title, text, an icon, a button, a switch, a slider, a value, a picture, some space, or a whole Roost card (with its own settings). Drag a block to move it, and tap it to change its words, icon, device, colour and width (a quarter, half, three quarters or full). A button can do anything a card tap can: switch a device, run a scene or a script, call any action, or open a page or a link, and it can close the pop-up after. **Try it** opens the real pop-up; **Done** keeps it. On the dashboard the pop-up opens when the card is held. Its colours, font and roundness are in the card's own settings, under Pop-up.

In the pop-up editor, **How it arrives** picks the movement it opens with (automatic, up, grow, side, soft or none), and **Feel of the movement** makes it bouncy, jelly-like or smooth.

## Glass, backgrounds and movement

In the **Screen** tab:

- **All cards look like** gives every card on the screen the same background: window glass, frosted glass or clear.
- **Glass style** gives the frosted glass one look for the whole screen: Smoked, Milky, Liquid, Crystal or Tinted.
- **Movement** sets how much the cards move: Lively, Calm or Off.

The **Background** tab has twelve soft blurry backgrounds made for glass cards, next to the plain colours and your own picture.

A one-minute look at the builder: [Roost Builder on YouTube](https://youtu.be/DS0TAddc4oQ).

## ESP32 panels

An ESP32 touch panel has no browser, so it cannot open a dashboard. Roost Builder can instead turn a screen into an ESPHome file, and the panel then runs the screen on its own.

1. In the builder, open **Screen** and go to **ESP32 panel**. Pick your panel, and press **Use the panel's size** to arrange the cards for it.
2. Press **Put it on my panel**. If ESPHome is not there yet, the builder sends you to add the ESPHome app first.
3. If ESPHome's Secrets already have `wifi_ssid` and `wifi_password`, the panel uses them. Otherwise it asks for your Wi-Fi name and password and keeps them in a file of its own, `roost_builder/wifi.yaml` in the ESPHome folder; your `secrets.yaml` and your other ESPHome files are never changed. Then the ESPHome app makes the panel's software (5 to 20 minutes the first time; you can close the page meanwhile).
4. Plug the panel into the computer with a USB cable and press **Connect**. This step needs Chrome or Edge on a computer, with Home Assistant opened at its https address (for example your Home Assistant Cloud link).
5. The panel starts, joins your Wi-Fi, and Roost Builder adds it to Home Assistant and lets its buttons work. If you had already added the panel yourself, Roost Builder leaves its settings alone and tells you where to allow its buttons. Next time, **Update my panel** sends changes over Wi-Fi, with no cable.

You can also press **Download the file instead** and install it yourself from ESPHome.

Roost Builder only writes `<panel name>.yaml` files it made itself (they start with `# Made by Roost Builder`). If ESPHome already has a file with that name, it asks you for another name.

The Sonoff NSPanel (the square one) cannot show a Roost screen: its screen has its own separate chip (a Nextion), which ESPHome cannot draw on. The NSPanel Pro runs Android, so open the screen in its browser like on a tablet.

| Panel | Size |
| --- | --- |
| Guition ESP32-S3-4848S040 (4 inch, square) | 480 × 480 |
| Sunton ESP32-8048S050 (5 inch, wide) | 800 × 480 |
| ESP32-2424S012 (1.28 inch, round) | 240 × 240 |
| Lanbon L8 wall switch (an NSPanel-style wall panel, 2.8 inch) | 240 × 320 |
| My own board: paste the esp32, display and touchscreen part from its page on devices.esphome.io | Any |

On the panel each card becomes a simple tile for its device: tap to switch a light or a fan (lights also get a brightness slider), plus and minus for an AC, buttons for curtains and music, and the value of a sensor. Photos, cameras and maps stay on bigger screens. A lock or an alarm only shows how it is: it is not opened from the panel. The panel's letters are Latin, so a name in Arabic shows as the device's own name.

## Good to know

- Each screen is saved as a normal Home Assistant dashboard, so Home Assistant backups include it. Removing the integration keeps your screens.
- A red outline in the builder means two cards overlap.
- A card split out of a group keeps the group's side space, and gives it back when you keep the cards together again.
- For a picture background, put the picture in Home Assistant's **www** folder and write `/local/` and its name, for example `/local/wall.jpg`.
- The settings shown for a card are that card's own settings, exactly as in Home Assistant.
- The pictures in the card list use pretend devices; nothing in them can switch a real device. A card you place on the screen uses your own devices.

## Building

Home Assistant only needs the files in `custom_components/roost_builder`. One of them, `frontend/roost-flash.js`, is built: it is the code that puts a panel's software on an ESP32 over USB (`flash/flash.js`) together with [esptool-js](https://github.com/espressif/esptool-js) and [pako](https://github.com/nodeca/pako), at the versions pinned in `package-lock.json`. To build it again:

```
npm ci
npm run build:flash
```

`npm run check:flash` builds it and fails if the result differs from the file in the repository. GitHub runs this check on every change and before every release.

## Licence

GPL-3.0. See [LICENSE](LICENSE).
