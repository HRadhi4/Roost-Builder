# Changes

## 0.12.1 — 2026-12-23

**Every card makes the best of its place**
- **Make a card's place bigger and the card grows with it**, up to 1.6 times, and sits in the middle with even space above and below. Before, it stayed small at the top.
- **It never loses words to get bigger:** nothing wraps to a new line or disappears, and corners stay as round as those of the cards beside it.
- **A card a little too tall gets smaller instead of being cut.** One with a picture (a doorbell, a lock) gets narrower and shows whole.
- The builder shows the same as the wall. To keep a card as it was: **More for this card → Grow and sit in the middle of its place**.
- **Pop-ups** (with Roost Cards 1.47.1): a row that is not full sits in the middle, cards side by side are equally tall, and side and full-screen pop-ups keep their blocks in the middle.

**Fixed**

- **Create tells you what is missing.** Without a name, the message was hidden below the picture list, so the button seemed to do nothing. It now sits right beside the button, and the name box is ready to type in.
- **A failed try no longer locks the button** on "Making your screen…", and no longer leaves an empty dashboard behind.

## 0.12.0 — 2026-12-23

- **It always tells you when it is saved.** The top now shows the dashboard's name with "All saved" or "Not saved yet", and **Save** keeps you on the page with a green note and a **See it** button, instead of jumping away.
- **A little toolbar on the card you pick** — Copy, Smaller, Bigger, Fill, Delete — right beside it, so the common changes are one tap. Dots appear on the screen while you drag, to help you line things up.
- **An Arrange button with pictures.** Pick a layout — one very big card, one big card, two halves, all the same size, or built from a portrait — and the screen is set out for you.
- **A How it works button** that explains the builder in plain words.
- **Start from a picture.** The new-dashboard screen shows the starting layouts as little sketches to tap, in place of a drop-down, and the Create button always stays in reach.
- **The card list is grouped** — Lights, Heating, Safety, Media, Rooms, Family, Machines, Energy, Bars — so you find a card faster.
- **Each dashboard in the list shows a small preview**, with Edit, See it, rename, copy, save to a file, and delete.
- **Add the same kind of card twice and it picks the next device**, not the same one again.
- **Made to fit a phone:** the top bar and the card sheet lay out properly on a narrow screen, and the Arabic (right-to-left) layout was tidied.

## 0.11.0

- **French, Spanish, Russian and Chinese**, beside English and Arabic: the whole builder, the pop-up designer, the descriptions of all the cards and the ESPHome steps. It follows your Home Assistant language or the Roost language button. Needs Roost Cards 1.46 for the cards themselves.
- **Names you gave a dashboard are never translated.**
- **A card that fills the screen fills it in both directions.** Adding Roost Sky, Orbit, River or Deck to an empty page now gives it the whole screen, wide and tall. Before, the direction you were not editing got a small box in the corner, so the card showed squashed on the other screen.
- **New cards start at a size that suits them.** Each card starts at the width it asks for and the height it needs (a thermostat is no longer cut off), the other direction takes the same share of its screen, and it keeps following the size you give the card until you place it there yourself.
- **A full page never gets a card on top of another.** A card added to a full page goes on a new page, as pasting already did.
- **Ready-made Sky, Orbit, River and Deck screens keep the screen you picked**, such as "This screen", in place of always a tablet.
- **A clearer Open button.** On the main page, the button that opens a dashboard now shows a screen with a play mark, in place of the box with an arrow.

## 0.10.0

- **Changing a card's style no longer shrinks its box.** Picking a much shorter style (for example the thermostat's Simple look) used to make the card's box shorter and leave a hole in the screen; going back then squeezed the card. The box now stays as you sized it. Taking out a button or a row still makes the box shorter, as before.
- **Pop-up designer tidied.** The chosen block's buttons (move, copy, delete) now sit under the pop-up, so they no longer cover the block above or the hint. Size and line-up choices no longer cut their words on a phone, and the **Fill it for me** button has room between its icon and words.
- **Keeping cards together never covers other cards.** If other cards sit between the ones you chose, the group takes the free part of that space.
- **A new page for the project**, with real recordings of building a screen, changing a card, designing a pop-up and the same home on seven different screens.
- **A friendlier bar on ready-made screens.** They now start with a wide task bar along the bottom, with a name beside every button, the weather and the time, in place of the small side rail.
- **Tidier ready-made screens.** Home overview, Kitchen, Entrance, Bedroom and Majlis are laid out again so no card is cut off or left half empty, and a card that is a little too tall shrinks to fit its box. Home overview is now a clean grid of your switches beside the clock, the weather and who is home.
- **One map card.** Roost Family Map is now a look inside Roost Map, so the card list shows one map card. Screens that already use the old card keep working.
- **A way out of full screen on the main page.** Roost Builder's main page now has a full screen button next to **New dashboard**: it hides Home Assistant's top and side bars, and brings them back. Before, bars hidden from a screen could not be brought back from this page.
- **A ready-made Sky screen.** Start a new dashboard from **Sky** and the whole screen is Roost Sky, for a tablet and a phone.
- **Roost Sky on a screen.** Roost Cards' new whole-screen card, the home under a lifelike sky with each room as a star, fills a Builder screen: add **Roost Sky** and let it **grow into the empty space**. Its rooms come from your home's areas by themselves. It needs the newest Roost Cards.
- **Three new ready-made screens**, each for a tablet and a phone and each in its own colours: **Orbit** (a dial with your cards around it), **River** (your day as one line) and **Deck** (your rooms as stacked sheets). They need the newest Roost Cards.
- **Colours of this screen.** Pick one colour scheme for a whole screen (graphite, paper, sand, ink, deep sea or shore), or one for each page with the hour it starts. The background can follow the scheme.
- **Car-style kiosk.** A ready-made **Car-style kiosk** for a tablet or wall screen, inspired by car dashboards, with two new screen sizes (**Car-style kiosk** 1280 × 720 and **Wide car-style kiosk** 1920 × 720) and a new background (**Evening drive**). It is one screen with no pages: a map with everyone on it, a side bar whose buttons are shortcuts that change the card on the right in place (a Roost Switcher with the music and messages above it, your car, and your home: what needs you and the home AC), the cards panel and full screen. The chosen button is marked by a line at the bar's edge. Ready-made screens fill in your own devices and can have several pages. A card too tall for its place is made smaller until it fits whole, also when its picture grows with its width. The edit pen hides until you touch the screen. Roost Switcher floats at a spot like Roost Float. In full screen the screen fills the whole window.
- **Roost Float on a screen.** Roost Cards' new floating cards float over a screen like the navigation bar does: pick one of the nine spots and **Small**, **Medium** or **Large**. While you edit the screen all its cards show; on the wall screen only the ones that are wanted. It never pushes the other cards aside.
- **A friendlier pop-up designer.**
  - On a phone or a small tablet it has three tabs (Add, Pop-up and Look), and the chosen block's settings open right under the pop-up instead of far down the page.
  - Each block in the list says what it does, and adding one takes you straight to it.
  - **Fill it for me** adds the usual controls for the card's device in one tap.
  - The chosen block gets its own buttons right above it: move up, move down, duplicate and delete.
  - Blocks can be dragged with a finger too: hold a block for a moment, or drag the chosen block straight away. A line shows where it will land.
  - **Undo and Redo** (also Ctrl+Z and Ctrl+Y); Delete removes the chosen block and Esc lets go of it.
  - A block that still needs something (a device, a card or a picture) says so on the pop-up.
  - Cancel asks for a second tap before it throws your changes away.
  - The settings boxes now follow the builder's light or dark look, so every label can be read.
- **Fixed:** with a scroll bar on the page (Windows), the right edge of the builder was cut off.

## 0.9.3

Changes asked for in the review for the HACS store.

- **Your ESPHome files are left alone.** Roost Builder no longer writes to ESPHome's `secrets.yaml`. When the Secrets have no Wi-Fi, the Wi-Fi you type is kept in Roost Builder's own file, `roost_builder/wifi.yaml`, and only Roost Builder's panels use it. A panel file is only replaced when Roost Builder made it; if ESPHome already has another file with that name, you are asked for another name.
- **Your devices' options are left alone.** Roost Builder lets a panel's buttons work only on the panel it has just added to Home Assistant. A device you had added yourself, or another device with the same name, is never changed: the builder tells you where to allow its buttons.
- **Dashboards are saved only by their own editor.** The pencil on a screen now opens it on the Roost Builder page, which saves only the dashboards it made (read again just before saving). A screen card on one of your own dashboards is saved through that dashboard's card editor. "Copy it to another screen" is now **Copy it for another screen**: open the other screen and tap **Paste the copied card** in Cards.
- **The USB flasher has its source in the repository:** `flash/flash.js`, a `package.json` and `package-lock.json` pinning esptool-js 0.7.1 and pako 2.2.0, and `npm run build:flash`. GitHub checks that `roost-flash.js` matches its source on every change and before every release.


## 0.9.2

- **Roost Nav's task bar look on a screen.** Give the navigation bar the Task bar look and it runs the whole length of the edge you put it on: across the top or bottom, or down the left or right side, and the cards make room for it. The island shape keeps a small gap from the edge. Needs Roost Cards 1.42.1 or newer.

## 0.9.1

- The two new cards, **Roost Backup** and **Roost Photos**, have their Arabic descriptions in the card list.

## 0.9.0

- **Movement** in the Screen tab: Lively, Calm or Off for every card on the screen.
- **Glass style for the whole screen:** Smoked, Milky, Liquid, Crystal or Tinted, next to "All cards look like".
- **Twelve soft blurry backgrounds** in the Background tab, made for window glass cards.
- **Pop-up editor: "How it arrives" and "Feel of the movement"** pick the movement a pop-up opens with and how bouncy it is.
- **Cards inside a stack** now follow "All cards look like".
- **All cards look like:** one choice in the Screen tab gives every card on the screen the same background: window glass, frosted glass or clear.
- **Menu button:** it opens Home Assistant's menu beside the builder instead of leaving it.
- **A card's box gets shorter** when a setting takes part of the card away.
- **Fill the whole screen.** A new switch on every card: the card takes the whole screen, sits in the middle and is made as big as the screen allows. Made for one card on a small or round screen (a dial, a clock, a gauge, one big button). "Space around it" sets the margin. Tiles and the greeting card are centred when it is turned on. It also works in the file made for ESP32 screens.

## 0.8.0

- **Roost icons:** the builder's own buttons and labels are drawn with the Roost icon pack (thin lines), the same icons as Roost Cards. Icons you pick for your screens and cards stay exactly as chosen.
- **Fixed:** on a phone the pop-up designer was wider than the screen, so a third of the blocks (Icon, Slider, Space) and the end of some lines were hidden. It now fits.
- **Fixed:** on tablets the Page marker buttons (Dots, Lines, Numbers, None) could run past the edge of the side panel. Buttons in a row now wrap when there is no room.
## 0.7.2

- Passes Home Assistant's own checks again (the ESP32 panel part now says it works together with ESPHome and the add-on system).
- The install guide says plainly to install Roost Cards first, and leads with searching for Roost Builder in HACS.
- A Wi-Fi name or password with a line break in it is refused, so it cannot change other lines of ESPHome's secrets file.

## 0.7.1

- **Back and Menu buttons in the builder:** at the top left, **Back** leaves the builder and **Menu** opens Home Assistant's side menu. With changes not saved yet, both ask first: Save and leave, Leave without saving, or Stay here.
- In Arabic, the Back, Undo and Redo arrows point the right way.
- The ESP32 panel list no longer mentions the Sonoff NSPanel (it cannot show a Roost screen).

## 0.7.0

- **ESP32 panels, one button:** under Screen, **ESP32 panel**, pick your panel and press **Put it on my panel**. Roost Builder asks for your Wi-Fi once, has the ESPHome app make the panel's software, puts it on the panel over a USB cable straight from the browser (Chrome or Edge), then adds the panel to Home Assistant and lets its buttons work. After that, **Update my panel** sends changes over Wi-Fi. Works with a Guition 4848S040, a Sunton 8048S050, a round ESP32-2424S012, a Lanbon L8 wall switch (an NSPanel-style wall panel), or your own board. On the panel, short tiles put the name on the left and the value on the right, so nothing sits on anything.
- **Design a card's pop-up by drag and drop:** select a card and press **Design its pop-up**. Drag blocks (title, text, icon, button, switch, slider, value, picture, space, or a whole Roost card with its own settings) onto a live picture of the pop-up, drag them to move them, and tap one to set its words, icon, device, colour, how wide it is, and what it does when tapped. **Try it** opens the real pop-up right there. Needs Roost Cards 1.37.0 or newer.
- **Simpler words** in the builder's side panel.
- **Round screens** (a round TFT on an ESP32): new screen sizes Round 240, 360, 466 and 480, or turn on **Round screen** under Screen for your own size. The builder shows the circle, and the cards and bars stay inside it.
- **On small screens cards are never cut off.** On a screen under 700 px (an ESP32 panel, a phone), a card too tall for its place is shown smaller, whole, on the wall and in the builder alike. Under Screen, "If a card is too tall": Automatic, Shrink it, or Scroll inside.
- **A bottom navigation bar can float over the cards.** Pick it in the bar's settings under "When the cards scroll": **Fixed, cards stop above it** (as before, with a little gap) or **Floats over the cards**, where the cards run on under the bar and can be scrolled up past it so nothing stays hidden, like the tab bar of a phone app.

## 0.6.0

- **Ready-made screens:** Home overview, Kitchen, Entrance, Bedroom and Majlis, filled with your own devices (from the room with that name when you have one).
- **Build from your rooms:** pick your rooms and each gets half the screen (the room, its switches, and its AC, curtain or TV), two rooms a page.
- **One tap for the other direction:** a tall screen with nothing on it offers "Make it from landscape" (and the other way round); also in the Arrange menu.
- **Cards never sit on each other:** a card let go over another goes to the nearest free place, a card pulled bigger stops where it still fits, and blue guide lines show when its edges line up with another card.
- **Move a card to another page, or copy it to another screen** made with Roost Builder (onto the first page with room, or a new page).
- **Lock a card** so it cannot be moved or resized by accident.
- **Show a card only sometimes:** at some hours, for some people, or while a device is in a state.
- **Your work is kept as you go:** if the builder closes before you save, it offers to bring your changes back next time.
- **A warning before saving** lists cards that still need a device chosen; tap one to fix it.
- **Share a screen as a file:** download it from the Roost Builder page, and start a new screen "From a file".
- **Screen saver:** a big clock (or a clock on your photos) after a few minutes untouched; a touch brings the cards back.
- **On a phone** the settings are a sheet at the bottom (tap its handle for bigger or smaller), and the resize corner is bigger on touch screens.
- Everything new is in Arabic too.

## 0.5.1

- **There is always a way out of a wall screen.** A wall screen sometimes hid Home Assistant's side bar before Roost Cards had loaded, and then the full screen button could not bring it back. It now waits for Roost Cards, so the button always works.
- A wall screen with no full screen button of its own gets a small floating button to bring the side bar and top bar back. Choose its corner under **Screen → Wall screen**.
- **Keeping cards in one column now looks like the dashboard it came from.** Cards that kept their own height stay that tall instead of being stretched, and a row or column already kept together joins as its own cards (no unnamed group inside).
- A group inside a group is named (a row of 4 cards) and can be opened to take its cards out.
- New switch in a group's settings: **Stretch the cards to share the group's space** (on) or let each keep its own height (off).
- **A wall tablet signed in as someone else always has a way out.** A full screen button shown only to some people no longer counts, so the small floating exit button appears.
- **A split group keeps its side space**, and gives it back when you keep the cards together again, so a rejoined column is exactly as wide as before.
- **A group inside a group can be edited** like any group: reorder its cards, take one out, open a card's settings, or take its cards out into the group around it.
- **Arabic.** The builder, the Roost Builder page and the empty screen speak Arabic and run right to left when Home Assistant or the Roost language button is set to Arabic. The cards keep the places you gave them.
- **Arrange menu** with icons, in place of the word list. The Rotate button is gone: the Landscape and Portrait buttons do the same.
- **Press and hold** a button on a touch screen to read its name.
- **Card list:** Roost Panel's picture holds two rooms; Home Tour and 3D Home say they need Roost Atelier when it is not installed.
- Delete on the Roost Builder page is red again, and Open is plain.
- **Card pictures show the whole card working.** The pictures in the card list now use a pretend home (lights, AC, curtains, TV, people, scenes, sensors with graphs, a weather forecast), so every card looks complete even if your home has no such device. Nothing in the pictures can switch a real device.
- **Card pictures are no longer cut off.** Each card is drawn at the size it has on a dashboard, then shrunk to fit its picture whole, in the middle.
- **Smoother dragging.** A card now follows the pointer smoothly and snaps to the grid when let go (a dashed outline shows where it will land). Resizing moves only the outline until you let go. The other cards are no longer redrawn after every move, and the card's settings load after the drag instead of before it.
- **Icons instead of words** on the builder's buttons (direction, rotate, undo, redo, cancel, save, add or delete a page, size, duplicate, remove, delete, keep together, the group's list, and Edit, Open and Delete on the Roost Builder page). Rest the pointer on one to see what it does.

## 0.5.0

- **Keep cards together.** Hold **Ctrl** or **Shift** and tap cards to choose several, then:
  - **Keep in one column** (cards above each other) or **keep in one row** (cards side by side). The one that fits how they sit is suggested. They move as one and share its space evenly; resize it and they follow.
  - **Keep in a grid:** rows and columns.
  - **Keep in one swipe card:** one at a time, swipe to the next (Roost Swipe).
  - **Delete** removes all chosen cards; **Esc** or tapping an empty spot lets go of them.
- **Navigation bar on every page:** one bar for all pages that stays still while you swipe between them (on for new bars and for copied dashboards; a switch in the bar's settings).
- **Full screen button works on wall screens** (with Roost Cards 1.35.0): it switches Home Assistant's top bar and side menu back on and off again, as on a dashboard.
- A card taller than its share of a row or grid scrolls inside it instead of being cut.
- The hint under the screen is one slim line, with the keys as small chips.

## 0.4.0

- **New name: Roost Builder** (it was Roost Dashboard), with a new logo.
- **Every card works inside the builder.** The Roost Builder page now loads Home Assistant's card tools and all your installed cards (Roost Cards too) by itself, so the card list, the little pictures, the cards on the screen and their settings all show, with their labels.
- The little pictures fit their tiles. A card that only appears when needed (a pop-up, an alert) says so instead of showing an empty box.
- **Pages to swipe between.** A screen can have several pages: **+ Page** above the screen adds one (it keeps the floating navigation bar), and you swipe between them on the wall screen. The marker at the bottom shows the page in view and takes you to a page when tapped: **dots**, **lines**, **numbers** or none (Screen tab). A navigation bar button with the address **#page-2** opens that page.
- **Fit to the screen** (Screen tab): nothing scrolls; a card too tall for its space gets smaller until it fits whole.
- A screen drawn again while it was still drawing (the window settling) could show some cards twice. Fixed, in the builder too.
- **Start from one of your dashboards, and it looks the same.** In **New dashboard**, choose **Start from → A copy of …**. Every card keeps all its settings. Each column of the dashboard becomes a **column of cards** that keeps Home Assistant's spacing (8 px between cards, 32 px between columns and around them), the navigation rail sits exactly where Roost Nav puts it, and a full-screen card turns on the wall screen. In the builder, a column lists its cards: open one for its own settings, move it up or down, take it out, or **split the column** into separate cards. Your dashboard stays as it is.
- A card can **keep its own height** instead of stretching to fill its space (copied cards do).
- On a wall screen the screen is exactly one screen tall, with no page scroll bar beside it.
- Cards in a column get your home's information as soon as they are made (before, the first card of a column could stay empty).
- **Roost Cards only.** The builder lists and uses the Roost Cards installed in Home Assistant, never Home Assistant's own cards. Without Roost Cards it says how to install them.
- **Fine grid** (24 × 16) next to the simple one (12 × 8), in the **Screen** tab, for small strips and rows of buttons. Cards keep their places when you switch.
- A side rail can run the full height of the screen, and a bar on an edge leaves room so it never covers a card (its own **Leave room** setting).
- A card taller than its space scrolls inside it; one only a little taller spills into the gap instead of being cut.
- **The navigation bar floats.** It keeps its own pill shape and sits on top of the screen instead of taking a space like a card. Drag it, or pick one of nine spots: the corners, the sides, the top, the bottom or the middle. On the left or right it becomes a rail down the side. Arrow keys move it between spots, and it can still be put in a space of its own if you prefer. A bar already placed on a screen floats at the spot nearest where it was.
- Keys: **+** opens the list of cards ready to search, **Delete** removes the chosen card, **Esc** lets go of it and shows the Cards, Background and Screen tabs. Esc no longer closes the builder.
- The builder keeps up with your devices while it is open.
- **Moving from Roost Dashboard:** in HACS remove Roost Dashboard (and remove the integration in Settings → Devices & services), then add Roost Builder as an **Integration**, download it, restart and add it. Screens you already made keep working.

## 0.3.1

- Every card shows its settings in the builder, also cards that describe their settings as a form (many of Home Assistant's own cards).
- The Roost navigation bar can go anywhere on a screen (needs Roost Cards 1.34.0).

## 0.3.0

- **Roost Dashboard is now an integration.** It adds **Roost Builder** to the sidebar, where you see all your screens, make new ones and edit them. Each screen is saved as its own dashboard.
- **New dashboard:** a name, an icon and the screen it is for, then straight into the builder.
- The screen card loads on every dashboard by itself; no resource to add.
- An empty screen has an **Open Roost Builder** button, and a screen with cards has a faint pencil in its corner (admins only).
- **Moving from 0.2:** in HACS remove Roost Dashboard, add it again as an **Integration**, download it, restart, and add the integration. Screens you already made keep working.

## 0.2.1

- The builder fits phones and narrow windows: the screen shrinks to fit, nothing spills past the edge, and it is drawn again when the window changes size.
- "This screen" starts in portrait on a phone held upright.
- The builder is now called **Roost Builder**.

## 0.2.0

- The menu on the right has tabs when no card is tapped: Cards, Background and Screen.
- Background: Home Assistant's own, six ready-made backgrounds, one colour, or your own picture (darker and softer sliders).
- Wall screen: hides Home Assistant's top bar and side bar on this page (they come back while editing).
- Night dimming with your own hours and darkness; a touch brightens it for half a minute.
- Space between cards.
- Duplicate a card. Keyboard: arrows move the tapped card, Delete removes it, Ctrl+Z / Ctrl+Y undo and redo, Escape lets go of the card.

## 0.1.0

The first version.

- A whole screen as one card, built by dragging cards onto it.
- Screen sizes: this screen (found by itself), Echo Show 5, 8 and 15, Shelly Wall Display, Sonoff NSPanel Pro, ESP32 screens, tablet, phone, or your own size.
- Landscape and portrait each keep their own cards, sizes and places. A card can show in one direction and hide in the other.
- Move a card by dragging it; resize it by its yellow corner; Smaller, Bigger and Fill buttons.
- One menu on the right: all your cards as live pictures, or the settings of the card you tapped.
- One-tap arrangements: ¾ + ¼, half + half, ⅔ + ⅓ and an even grid.
- Undo and redo.
- Light and dark, following your device.
