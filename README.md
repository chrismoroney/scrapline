# Scrapline

A first-person wave shooter for iPhone, as a native app and on the web. The game is built with [three.js](https://threejs.org) and Vite; the iPhone app is a small SwiftUI app with the game inside, so it works offline.

## Run it

```sh
npm install
npm run dev            # then open the "Network" address on a phone on the same Wi-Fi
npm test               # map, pathfinding, wave and weapon rules, saved runs
npm run build          # static site in dist/ (installable, works offline over HTTPS)
npm run build:single   # the whole game as one file: dist-single/index.html
```

On iPhone, open the hosted site in Safari and choose Share, then Add to Home Screen, to play without browser bars.

## Run it on an iPhone

You need a Mac with Xcode 26 and an iPhone on iOS 17 or later.

1. Open `ios/Scrapline.xcodeproj`.
2. Select the **Scrapline** target, then **Signing & Capabilities**, and choose your Apple ID under **Team**.
3. Connect the iPhone by cable, tap **Trust**, and turn on **Settings > Privacy & Security > Developer Mode**.
4. Choose the iPhone at the top of the window and press **Run**.

With a free Apple account the app stops opening after 7 days. Press Run again to renew it.

After changing anything in `src`, run `npm run ios` to put the new version of the game in the app.

## Controls

| | Touch | Keyboard and mouse |
|---|---|---|
| Move | Left thumb, push further to sprint | WASD, Shift to sprint |
| Look | Drag on the right (also while holding Fire) | Mouse |
| Fire | Fire button, or auto-fire on target | Left click |
| Aim | Aim button (toggle) | Hold right click |
| Jump, reload, swap | Buttons | Space, R, Q (or 1 to 5) |
| Throw a grenade | Grenade button | G |

These settings are on both the menu and the pause screen:

- **Look speed** sets how far the view turns as you drag or move the mouse.
- **Aim look speed** multiplies that only while you aim, by touch or mouse. It starts at 1, which changes nothing.
- **Left-handed** mirrors the touch controls: the stick is under your right thumb, the buttons are on the left, and dragging on the left looks around. The rest of the in-game display swaps sides too. It is off by default, and only shown on touch screens.
- **Auto-fire on target** and **Sound** turn those on or off.

Robots drop scrap. You start with some. Walk up to the Workshop, the stand in front of the tower (a yellow square on the radar), and open it to spend scrap on new guns, weapon upgrades, armor and grenades. You can also buy up to four turrets there and place them anywhere on open floor. Walk up to one to pick it up again. Robots get tougher until wave 16, then stay at that strength.

The run is saved at the start of each break between waves. If the game closes, or you quit to the menu, press **Continue** on the menu to go on from the break before the next wave. Anything you did after that save, such as buying something or fighting part of a wave, is undone. Dying or starting a new game removes the saved run.

## Where things are

| File | What it holds |
|---|---|
| `src/rules.js` | Weapon, enemy and wave numbers. Start here to tune the game |
| `src/shop.js` | Prices, upgrades and what they do |
| `src/save.js` | Default settings, and saving and continuing a run. Raise `RUN_VERSION` when the saved data changes shape |
| `src/map.js` | Arena layout (drawn as text), collision, pathfinding |
| `src/game.js` | Player, enemies, shooting, waves |
| `src/input.js` | Touch, keyboard and mouse |
| `src/world.js`, `src/models.js` | Scenery, robots and guns, all built in code |
| `src/effects.js`, `src/audio.js` | Particles and synthesised sound |
| `src/main.js` | Rendering, HUD, menus, settings |
