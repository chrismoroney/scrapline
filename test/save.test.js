import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../src/game.js';
import { makeViewmodel } from '../src/models.js';
import { BREAK, DIFFICULTIES, ENEMIES, FIRST_BREAK, TURRET, enemyPower, killScrap, waveBonus } from '../src/rules.js';
import { RUN_KEY, RUN_VERSION, packRun, runStore, unpackRun, withDefaults } from '../src/save.js';
import { turretStats } from '../src/shop.js';

const SETTINGS = '{"best":5000,"bestWave":7,"sound":false}';

function fakeStorage() {
  const data = new Map([['scrapline', SETTINGS]]);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

/** The real game, without a screen. */
function newGame(onClear = () => {}) {
  const ui = { hitmarker() {}, damage() {}, banner() {}, note() {}, gain() {}, gameOver() {}, waveCleared: () => onClear(game) };
  const game = new Game(new THREE.Scene(), new THREE.PerspectiveCamera(), makeViewmodel(), { sensitivity: 1, autoFire: false, difficulty: 'normal' }, ui);
  return game;
}

/** A game in the middle of wave 6, with a bit of everything. */
function busyGame(onClear) {
  const g = newGame(onClear);
  g.loadout.scrap = 1e5;
  for (const id of ['gun:longshot', 'gun:longshot', 'gun:rifle', 'perk:armor', 'perk:pouch', 'perk:tuning', 'turret', 'turret', 'turret', 'turret']) assert.ok(g.buy(id), id);
  g.addTurret(-7, 0, 1.25, 80);
  g.addTurret(7, 0.1, -2, 60);
  Object.assign(g.loadout, { scrap: 1234, hp: 61.5, grenades: 1, turrets: 2, placed: 2 });
  g.lifted = [33.3];
  Object.assign(g, { score: 9876, kills: 54, wave: 6, breakIn: 0, yaw: 0.7, tally: { shots: 200, hits: 120, headshots: 17 } });
  g.selectGun(2);
  g.guns[0].ammo = 3;
  g.guns[2].ammo = 5;
  g.pos.set(4, 0, 14);
  return g;
}

const json = (v) => JSON.parse(JSON.stringify(v));

test('a run comes back exactly as it was saved', () => {
  const g = busyGame();
  const saved = json(packRun(g));
  const h = newGame();
  h.restore(unpackRun(saved));
  assert.deepEqual(json(packRun(h)), saved);
  assert.deepEqual(h.loadout, g.loadout);
  assert.deepEqual(h.guns.map((x) => [x.ammo, x.def]), g.guns.map((x) => [x.ammo, x.def]));
  assert.deepEqual(h.turrets.map((t) => [t.pos.x, t.pos.z, t.yaw, t.hp]), [[-7, 0, 1.25, 80], [7, 0.1, -2, 60]]);
  assert.deepEqual(h.lifted, [33.3]);
  assert.equal(h.gun, 2);
  assert.equal(h.breakIn, BREAK);
  assert.equal(h.enemies.length + h.queue.length, 0);
});

test('clearing a wave saves once, after its rewards, and continuing leads into the next wave', () => {
  const storage = fakeStorage();
  const runs = runStore(() => storage);
  let saves = 0;
  const g = busyGame((game) => {
    saves++;
    runs.save(game);
  });
  for (let i = 0; i < 10; i++) g.update(0.02);
  assert.equal(saves, 1);

  const h = newGame();
  h.restore(runs.load());
  assert.equal(h.wave, 6);
  assert.equal(h.score, 9876 + 600);
  assert.equal(h.loadout.scrap, 1234 + 250);
  assert.equal(h.hp, 86.5);
  assert.equal(h.loadout.grenades, 2);
  assert.ok(h.turrets.every((t) => t.hp === turretStats(h.loadout).hp), 'turrets repaired');
  for (let i = 0; i < (BREAK + 1) / 0.04; i++) h.update(0.04);
  assert.equal(h.wave, 7);
  assert.ok(h.remaining > 0);
});

test('nothing is saved before wave 1, and a new game after a continued one starts clean', () => {
  let saves = 0;
  const g = newGame(() => saves++);
  for (let i = 0; i < 50; i++) g.update(0.04);
  assert.equal(saves, 0);
  assert.equal(unpackRun(packRun(g)), null);

  const fresh = json(packRun(newGame()));
  g.restore(unpackRun(json(packRun(busyGame()))));
  g.reset();
  assert.deepEqual(json(packRun(g)), fresh);
  assert.equal(g.breakIn, FIRST_BREAK);
});

test('saving, loading and removing a run leave the settings alone', () => {
  const storage = fakeStorage();
  const runs = runStore(() => storage);
  assert.equal(runs.load(), null, 'nothing saved yet');
  runs.save(busyGame());
  assert.equal(runs.load().score, 9876);
  assert.equal(JSON.parse(storage.data.get(RUN_KEY)).version, RUN_VERSION);
  runs.clear();
  assert.equal(runs.load(), null);
  assert.deepEqual([...storage.data], [['scrapline', SETTINGS]]);
});

test('damaged runs and other versions are ignored', () => {
  const storage = fakeStorage();
  const runs = runStore(() => storage);
  const good = json(packRun(busyGame()));
  const text = JSON.stringify(good);
  for (const bad of ['', 'nonsense', 'null', '[]', '7', '{}', text.slice(0, -20)]) {
    storage.data.set(RUN_KEY, bad);
    assert.equal(runs.load(), null, bad);
  }
  assert.ok(unpackRun(good));
  for (const key in good) {
    const { [key]: _, ...rest } = good;
    if (key !== 'difficulty') assert.equal(unpackRun(rest), null, `without ${key}`);
    assert.equal(unpackRun({ ...good, [key]: null }), null, `${key} is null`);
  }
  const spoil = {
    'newer version': (d) => d.version++,
    'unknown difficulty': (d) => (d.difficulty = 'toString'),
    'score as text': (d) => (d.score = '9876'),
    'negative scrap': (d) => (d.scrap = -1),
    'no wave': (d) => (d.wave = 0),
    'more hits than shots': (d) => (d.tally.hits = 201),
    dead: (d) => (d.hp = 0),
    'too healthy': (d) => (d.hp = 126),
    'too many grenades': (d) => (d.grenades = 6),
    'upgrade past the limit': (d) => (d.perks.armor = 5),
    'gun past the limit': (d) => (d.guns.rifle.level = 6),
    'too much ammo': (d) => (d.guns.longshot.ammo = 10),
    'missing a free gun': (d) => delete d.guns.rifle,
    'holding a gun that is not owned': (d) => (d.gun = 'thumper'),
    'too many turrets': (d) => (d.carried = TURRET.max - 1),
    'more picked up than carried': (d) => (d.lifted = [1, 2, 3]),
    'turret in a wall': (d) => Object.assign(d.turrets[0], { x: 0, z: 0 }),
    'turrets on top of each other': (d) => (d.turrets[1] = d.turrets[0]),
    'player in a wall': (d) => (d.x = d.z = 0),
    'player outside': (d) => (d.x = 500),
  };
  for (const [name, fn] of Object.entries(spoil)) {
    const d = json(good);
    fn(d);
    assert.equal(unpackRun(d), null, name);
  }
  assert.equal(storage.data.get('scrapline'), SETTINGS);
});

test('the game plays on when storage is blocked', () => {
  const runs = runStore(() => {
    throw new Error('blocked');
  });
  runs.save(busyGame());
  assert.equal(runs.load(), null);
  runs.clear();
});

test('a continued run keeps its difficulty, and one saved without a difficulty is Normal', () => {
  const g = busyGame();
  g.difficulty = 'hard';
  const saved = json(packRun(g));
  const h = newGame(); // the menu is on Normal
  h.restore(unpackRun(saved));
  assert.equal(h.difficulty, 'hard');
  assert.equal(json(packRun(h)).difficulty, 'hard', 'and when saved again');
  h.reset();
  assert.equal(h.difficulty, 'normal', 'a new game uses the menu');

  delete saved.difficulty;
  h.settings.difficulty = 'easy';
  h.restore(unpackRun(saved));
  assert.equal(h.difficulty, 'normal');
});

test('the game uses the difficulty for robots, scrap and wave bonuses', () => {
  for (const id of Object.keys(DIFFICULTIES)) {
    const g = newGame();
    g.reset(id);
    g.wave = 20;
    const e = g.spawn('gunner');
    assert.deepEqual(e.power, enemyPower(20, id));
    assert.equal(e.hp, ENEMIES.gunner.hp * enemyPower(20, id).hp);
    g.loadout.scrap = 0;
    g.hurtEnemy(e, 1e6, true);
    assert.equal(g.loadout.scrap, killScrap(ENEMIES.gunner, { head: true }, id));
    g.loadout.scrap = 0;
    g.breakIn = 0;
    g.runWaves(0.01);
    assert.equal(g.loadout.scrap, waveBonus(20, id));
  }
});

test('new settings start off or unchanged, and saved ones are kept', () => {
  const old = { sensitivity: 1.7, autoFire: false, sound: false };
  const none = { best: 0, bestWave: 0 };
  const records = { easy: none, normal: { best: 5000, bestWave: 7 }, hard: none };
  assert.deepEqual(withDefaults({ ...old, best: 5000, bestWave: 7 }, true), { ...old, aimSensitivity: 1, leftHanded: false, difficulty: 'normal', records });
  const changed = { ...old, aimSensitivity: 0.6, leftHanded: true, difficulty: 'hard', records };
  assert.deepEqual(withDefaults(changed, true), changed);
  assert.deepEqual(withDefaults({}, true), { sensitivity: 1, aimSensitivity: 1, autoFire: true, leftHanded: false, sound: true, difficulty: 'normal', records: { easy: none, normal: none, hard: none } });
  assert.equal(withDefaults({ difficulty: 'nightmare' }, true).difficulty, 'normal');
});
