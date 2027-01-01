import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/map.js';
import * as R from '../src/rules.js';
import * as S from '../src/shop.js';

test('arena is square, walled in, and every spawn can reach the player', () => {
  for (const row of M.ROWS) assert.equal(row.length, M.N);
  for (let i = 0; i < M.N; i++)
    for (const [x, z] of [[i, 0], [i, M.N - 1], [0, i], [M.N - 1, i]]) assert.equal(M.at(x, z), '#');
  assert.ok(!M.blocked(M.PLAYER_START.x, M.PLAYER_START.z, R.PLAYER.radius));
  const f = M.flowField(M.PLAYER_START.x, M.PLAYER_START.z);
  for (const s of M.SPAWNS) assert.ok(f[M.cellOf(s.z) * M.N + M.cellOf(s.x)] > 0);
});

test('following waypoints reaches the target from every spawn without entering a wall', () => {
  const f = M.flowField(M.PLAYER_START.x, M.PLAYER_START.z);
  for (const s of M.SPAWNS) {
    let p = { ...s };
    for (let i = 0; i < 100; i++) {
      const w = M.nextWaypoint(f, p.x, p.z);
      if (!w) break;
      assert.equal(M.heightAtPos(w.x, w.z), 0);
      p = w;
    }
    assert.equal(M.cellOf(p.x), M.cellOf(M.PLAYER_START.x));
    assert.equal(M.cellOf(p.z), M.cellOf(M.PLAYER_START.z));
  }
});

test('nobody can walk out of the arena, and walls slide', () => {
  const p = { x: 0, z: 13.5 };
  for (let i = 0; i < 2000; i++) M.slide(p, 0.2, 0.2, 0.45);
  assert.ok(!M.blocked(p.x, p.z, 0.45));
  assert.ok(p.x > 25 && p.z > 25, 'slid into the corner');
});

test('the workshop can be walked up to, and blocks the way', () => {
  const p = { ...M.PLAYER_START };
  assert.ok(!M.atStore(p));
  for (let i = 0; i < 200; i++) M.slide(p, 0, -0.1, R.PLAYER.radius);
  assert.ok(M.atStore(p), `stopped at ${p.z}`);
  assert.ok(p.z >= M.STORE.z + R.PLAYER.radius - 0.11);
});

test('a jump clears a crate but not a wall', () => {
  const apex = R.PLAYER.jump ** 2 / (2 * R.PLAYER.gravity);
  assert.ok(apex > M.CRATE_H && apex < M.WALL_H);
});

test('walls block sight; crates only block low sight', () => {
  const a = { x: M.centerOf(11), z: M.centerOf(1) };
  const b = { x: M.centerOf(11), z: M.centerOf(4) }; // wall between
  assert.equal(M.canSee({ ...a, y: 1.6 }, { ...b, y: 1.6 }), false);
  const c = { x: M.centerOf(4), z: M.centerOf(7) };
  const d = { x: M.centerOf(4), z: M.centerOf(9) }; // crate between
  assert.equal(M.canSee({ ...c, y: 1.6 }, { ...d, y: 1.6 }), true);
  assert.equal(M.canSee({ ...c, y: 0.5 }, { ...d, y: 0.5 }), false);
});

test('waves grow, a brute arrives every fifth, and enemies stop getting stronger', () => {
  const small = (n) => R.waveList(n).filter((t) => t !== 'brute').length;
  for (let n = 1; n < 40; n++) {
    assert.ok(small(n + 1) >= small(n));
    for (const k of ['hp', 'damage', 'speed']) assert.ok(R.enemyPower(n + 1)[k] >= R.enemyPower(n)[k]);
  }
  assert.ok(!R.waveList(4).includes('brute'));
  assert.ok(R.waveList(5).includes('brute'));
  assert.deepEqual(R.enemyPower(1), { hp: 1, damage: 1, speed: 1 });
  assert.ok(R.enemyPower(R.FULL_POWER - 1).hp < R.enemyPower(R.FULL_POWER).hp);
  assert.deepEqual(R.enemyPower(R.FULL_POWER), R.enemyPower(500));
  assert.equal(small(20), small(500));
  assert.equal(R.waveList(500).filter((t) => t === 'brute').length, 2);
});

test('fully upgraded guns outgrow the strongest enemies', () => {
  const l = S.newLoadout();
  l.guns.rifle = S.GUN_LEVELS;
  const gain = S.gunStats(R.WEAPONS[0], l).damage / R.WEAPONS[0].damage;
  assert.ok(gain >= R.enemyPower(999).hp * 0.95);
});

test('shop: buying, upgrading, limits and not enough scrap', () => {
  const l = S.newLoadout();
  assert.ok(S.canUpgrade(l), 'something to buy before wave 1');
  assert.ok(S.buy(S.newLoadout(), 'gun:longshot'), 'including a new gun');
  l.scrap = 0;
  assert.equal(S.canUpgrade(l), false);
  assert.equal(S.buy(l, 'gun:longshot'), false);
  assert.ok(!('longshot' in l.guns));
  l.scrap = 900;
  assert.ok(S.buy(l, 'gun:longshot'));
  assert.equal(l.scrap, 0);
  assert.equal(l.guns.longshot, 0);
  l.scrap = 1e6;
  for (let i = 0; i < S.GUN_LEVELS; i++) assert.ok(S.buy(l, 'gun:longshot'));
  assert.equal(S.buy(l, 'gun:longshot'), false, 'fully upgraded');
  while (S.buy(l, 'grenade'));
  assert.equal(l.grenades, S.maxGrenades(l));
  assert.equal(S.buy(l, 'repair'), false, 'already healthy');
  l.hp = 10;
  assert.ok(S.buy(l, 'perk:armor'));
  assert.equal(l.hp, 35);
  assert.ok(S.buy(l, 'repair'));
  assert.equal(l.hp, 125);
  for (const k in S.PERKS) while (S.buy(l, `perk:${k}`));
  assert.ok(S.gunStats(R.WEAPONS[0], l).reload > 0.5);
  const before = l.scrap;
  assert.equal(S.buy(l, 'nonsense'), false);
  assert.equal(l.scrap, before);
});

test('turrets: limit of four, counting placed ones, and only on open floor', () => {
  const l = S.newLoadout();
  l.scrap = 1e6;
  assert.ok(S.buy(l, 'turret'));
  l.turrets--;
  l.placed++;
  while (S.buy(l, 'turret'));
  assert.equal(l.turrets + l.placed, R.TURRET.max);
  l.placed--; // one destroyed
  assert.ok(S.buy(l, 'turret'), 'can be replaced');
  assert.ok(M.turretFits(0, 13.5));
  assert.ok(!M.turretFits(0, 13.5, [{ x: 1, z: 13.5 }]), 'too close to another');
  assert.ok(!M.turretFits(M.STORE.x, M.STORE.z + 1.5), 'in front of the workshop');
  assert.ok(!M.turretFits(M.SPAWNS[0].x, M.SPAWNS[0].z), 'on a robot entrance');
  assert.ok(!M.turretFits(0, 0), 'inside the tower');
  for (const [x, z] of [[-7, 0], [7, 0], [0, -7]]) assert.ok(M.turretFits(x, z), `beside the tower at ${x},${z}`);
});

test('thrown grenades bounce off walls and never leave the arena', () => {
  for (let a = 0; a < 6.28; a += 0.2) {
    const p = { x: 0, y: 1.6, z: 13.5 };
    const v = { x: Math.cos(a) * 25, y: 5, z: Math.sin(a) * 25 };
    for (let i = 0; i < 300; i++) {
      M.bounce(p, v, 1 / 60, 16);
      assert.ok(p.y >= 0 && p.y >= M.heightAtPos(p.x, p.z) - 1e-6, `inside a block at ${p.x},${p.y},${p.z}`);
      assert.ok(Math.abs(p.x) < M.HALF_SIZE && Math.abs(p.z) < M.HALF_SIZE || p.y >= M.WALL_H);
    }
  }
});

test('gun empties, reloads, and respects fire rate', () => {
  const g = new R.Gun(R.WEAPONS[0]);
  assert.ok(g.fire());
  assert.ok(!g.fire(), 'too soon');
  for (let i = 0; i < 29; i++) { g.update(0.11); assert.ok(g.fire()); }
  g.update(1);
  assert.ok(!g.fire(), 'empty');
  assert.ok(g.reload());
  assert.ok(g.update(1.6));
  assert.equal(g.ammo, 30);
});

test('pick returns the nearest enemy, detects heads, and pads for assist', () => {
  const mk = (z, x = 0) => ({ def: R.ENEMIES.gunner, pos: { x, y: 0, z } });
  const near = mk(-5);
  const o = { x: 0, y: 1.8, z: 0 };
  const d = { x: 0, y: 0, z: -1 };
  const hit = R.pick(o, d, [mk(-9), near], 50);
  assert.equal(hit.enemy, near);
  assert.ok(hit.head);
  const low = { x: 0, y: 1.15, z: 0 };
  assert.equal(R.pick(low, d, [mk(-5, 0.6)], 50), null);
  assert.ok(R.pick(low, d, [mk(-5, 0.6)], 50, 1.4));
  assert.equal(R.pick(low, d, [near], 3), null, 'wall in front');
});

test('accuracy counts trigger pulls, not pellets, and leaves out launchers', () => {
  const gun = (id) => R.WEAPONS.find((w) => w.id === id);
  const t = R.newTally();
  assert.equal(R.accuracy(t), null, 'no shots fired');
  R.countShot(t, gun('thumper'), true);
  R.countShot(t, gun('thumper'), false);
  assert.equal(R.accuracy(t), null, 'only launcher shots');
  R.countShot(t, gun('scatter'), true);
  assert.deepEqual(t, { shots: 1, hits: 1, headshots: 0 });
  assert.equal(R.accuracy(t), 100);
  R.countShot(t, gun('rifle'), false);
  R.countShot(t, gun('longshot'), false);
  assert.equal(R.accuracy(t), 33);
  assert.equal(R.accuracy({ shots: 4, hits: 0 }), 0);
});

test('best score and best wave are kept separately, and older saves keep their score', () => {
  assert.deepEqual(R.newBests({ best: 5000 }, { score: 300, wave: 2 }), { best: 5000, bestWave: 2 }, 'save from before best wave');
  assert.deepEqual(R.newBests({}, { score: 300, wave: 2 }), { best: 300, bestWave: 2 });
  assert.deepEqual(R.newBests({ best: 5000, bestWave: 6 }, { score: 4000, wave: 8 }), { best: 5000, bestWave: 8 });
  assert.deepEqual(R.newBests({ best: 5000, bestWave: 6 }, { score: 6000, wave: 5 }), { best: 6000, bestWave: 6 });
});

test('looking around is unchanged until aim look speed is moved', () => {
  for (const sensitivity of [0.4, 1, 2.2])
    for (const zoom of [0, 0.3, 1]) {
      assert.equal(R.lookScale({ sensitivity, aimSensitivity: 1 }, zoom, false), sensitivity * (1 - zoom * 0.45));
      assert.equal(R.lookScale({ sensitivity, aimSensitivity: 1 }, zoom, true), sensitivity * (1 - zoom * 0.65));
      assert.equal(R.lookScale({ sensitivity }, zoom, true), sensitivity * (1 - zoom * 0.65));
    }
});

test('aim look speed multiplies the look speed only while aiming', () => {
  for (const aimSensitivity of [0.4, 2.2])
    for (const scoped of [false, true]) {
      const normal = (zoom) => R.lookScale({ sensitivity: 1.5, aimSensitivity: 1 }, zoom, scoped);
      const changed = (zoom) => R.lookScale({ sensitivity: 1.5, aimSensitivity }, zoom, scoped);
      assert.equal(changed(0), normal(0));
      assert.ok(Math.abs(changed(1) / normal(1) - aimSensitivity) < 1e-9);
      const half = changed(0.5) / normal(0.5);
      assert.ok(half > Math.min(1, aimSensitivity) && half < Math.max(1, aimSensitivity), 'eases in with the zoom');
    }
});

test('the stick is on the left, or on the right when left-handed', () => {
  assert.ok(R.inStickZone(100, 800, false));
  assert.ok(!R.inStickZone(700, 800, false));
  assert.ok(!R.inStickZone(100, 800, true));
  assert.ok(R.inStickZone(700, 800, true));
  for (let x = 0; x <= 800; x += 10) assert.equal(R.inStickZone(x, 800, true), R.inStickZone(800 - x, 800, false));
});
