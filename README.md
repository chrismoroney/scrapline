# Scrapline

A first-person wave shooter for iPhone, as a native app and on the web. The game is built with [three.js](https://threejs.org) and Vite; the iPhone app is a small SwiftUI app with the game inside, so it works offline.

## Run it

```sh
npm install
npm run dev            # then open the "Network" address on a phone on the same Wi-Fi
npm test               # map, pathfinding, wave, weapon and difficulty rules, saved runs, controllers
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

### Game controller

Connect a controller to the phone or computer by Bluetooth or cable and press any button. It works with controllers that the browser reports as having the standard layout, such as Xbox and PlayStation ones.

| | In the game | In menus and the Workshop |
|---|---|---|
| Left stick | Move. Click it, or push it fully forward, to sprint | Choose |
| Right stick | Look | |
| Right trigger | Fire | |
| Left trigger | Aim while held | |
| Bottom button (A, Cross) | Jump | Press the selected button, choose a difficulty, or turn a setting on or off |
| Right button (B, Circle) | Use: open the Workshop, place or pick up a turret | Resume, or leave the Workshop |
| Left button (X, Square) | Reload | |
| Top button (Y, Triangle) | Swap guns | |
| Left bumper | Throw a grenade | |
| Right bumper | Swap guns | |
| D-pad | Up starts the next wave now | Choose. Left and right also move a slider |
| Menu button (Start, Options) | Pause | Resume, or leave the Workshop |

The touch buttons are hidden while you use a controller. Touch the screen, press a key or click to go back to the other controls. If the controller disconnects while you're playing with it, the game pauses.

Some browsers only allow controllers on HTTPS pages or `localhost`, so one may not work at the "Network" address of `npm run dev`. Browsers may also stay silent until you tap, click or press a key once.

## Difficulty

Choose Easy, Normal or Hard on the menu before starting a new game.

| | Robots | Scrap |
|---|---|---|
| **Easy** | 20% less health, 25% less damage, 10% slower | 20% more from robots and wave bonuses |
| **Normal** | Get tougher until wave 16, then stay at that strength | |
| **Hard** | 25% more health, 15% more damage, 35% smaller aiming error, 20% less time between attacks. Their health and damage keep growing after wave 16 | Same as Normal |

The best score and best wave are kept separately for each difficulty. Records from before there was a choice count as Normal. The pause and game over screens show the difficulty you're playing on, and **Play again** keeps it.

## Settings

These settings are on both the menu and the pause screen:

- **Look speed** sets how far the view turns as you drag, move the mouse or push the right stick.
- **Aim look speed** multiplies that only while you aim. It starts at 1, which changes nothing.
- **Left-handed** mirrors the touch controls: the stick is under your right thumb, the buttons are on the left, and dragging on the left looks around. The rest of the in-game display swaps sides too. It is off by default, and only shown on touch screens.
- **Auto-fire on target** and **Sound** turn those on or off.

Robots drop scrap. You start with some. Walk up to the Workshop, the stand in front of the tower (a yellow square on the radar), and open it to spend scrap on new guns, weapon upgrades, armor and grenades. You can also buy up to four turrets there and place them anywhere on open floor. Walk up to one to pick it up again.

The run is saved at the start of each break between waves. If the game closes, or you quit to the menu, press **Continue** on the menu to go on from the break before the next wave. Anything you did after that save, such as buying something or fighting part of a wave, is undone. Dying or starting a new game removes the saved run. A continued run keeps the difficulty it was started with, whatever is chosen on the menu; one saved before there was a choice is Normal.

## Where things are

| File | What it holds |
|---|---|
| `src/rules.js` | Weapon, enemy, wave and difficulty numbers, and best scores. Start here to tune the game |
| `src/shop.js` | Prices, upgrades and what they do |
| `src/save.js` | Default settings, and saving and continuing a run. Raise `RUN_VERSION` when older runs can no longer be read |
| `src/map.js` | Arena layout (drawn as text), collision, pathfinding |
| `src/game.js` | Player, enemies, shooting, waves |
| `src/input.js` | Touch, keyboard and mouse |
| `src/gamepad.js` | Controller buttons, stick dead zone and curve, turn speed, moving around menus |
| `src/world.js`, `src/models.js` | Scenery, robots and guns, all built in code |
| `src/effects.js`, `src/audio.js` | Particles and synthesised sound |
| `src/main.js` | Rendering, HUD, menus, settings |
