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

test('Normal has the same numbers as before there were difficulties, for waves 1 to 30', () => {
  // [health, speed, damage, seconds between attacks, scrap], then the scrap for a headshot and for a turret's kill
  const robots = {
    runner: [45, 5.3, 12, 0.9, 60, 90, 30],
    gunner: [85, 2.9, 9, 1.9, 90, 120, 45],
    drone: [50, 4, 8, 1.6, 100, 130, 50],
    brute: [620, 2.1, 14, 2.3, 600, 630, 300],
  };
  for (const [type, numbers] of Object.entries(robots)) {
    const e = R.ENEMIES[type];
    assert.deepEqual([e.hp, e.speed, e.damage, R.attackCooldown(e, 'normal'), R.killScrap(e, {}, 'normal'), R.killScrap(e, { head: true }, 'normal'), R.killScrap(e, { byTurret: true }, 'normal')], numbers, type);
  }
  for (const dist of [1, 7.3, 24]) assert.equal(R.aimError(dist, 'normal'), dist * 0.045);

  // runners, gunners, drones, brutes in each wave
  const waves = `3 0 0 0|4 2 0 0|5 2 1 0|6 3 1 0|7 3 2 1|8 4 2 0|9 4 3 0|10 5 3 0|11 5 4 0|12 6 4 2
12 6 4 0|13 7 5 0|14 7 5 0|15 8 6 0|16 8 6 2|17 9 7 0|18 9 7 0|19 10 8 0|20 10 8 0|21 11 9 2
21 11 9 0|21 11 9 0|21 11 9 0|21 11 9 0|21 11 9 2|21 11 9 0|21 11 9 0|21 11 9 0|21 11 9 0|21 11 9 2`.split(/[|\n]/);
  const alive = [8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12, 13, 13, 13];
  assert.equal(waves.length, 30);
  for (let n = 1; n <= 30; n++) {
    const k = n < 16 ? (n - 1) / 15 : 1;
    assert.deepEqual(R.enemyPower(n, 'normal'), { hp: 1 + 1.6 * k, damage: 1 + 0.4 * k, speed: 1 + 0.2 * k }, `wave ${n}`);
    assert.equal(R.waveBonus(n, 'normal'), n < 16 ? 100 + 25 * n : 500);
    assert.equal(Object.keys(robots).map((type) => R.waveList(n).filter((t) => t === type).length).join(' '), waves[n - 1], `wave ${n}`);
    assert.equal(R.maxAlive(n), alive[n - 1] ?? 14);
    assert.equal(R.atFullPower(n, 'normal'), n >= 16);
  }
});

test('Easy is easier and Hard is harder than Normal in every wave', () => {
  for (let n = 1; n <= 60; n++) {
    const [easy, normal, hard] = ['easy', 'normal', 'hard'].map((d) => R.enemyPower(n, d));
    for (const k of ['hp', 'damage', 'speed']) assert.ok(easy[k] < normal[k] && hard[k] >= normal[k], `${k} in wave ${n}`);
    assert.ok(hard.hp > normal.hp && hard.damage > normal.damage);
    assert.ok(R.waveBonus(n, 'easy') > R.waveBonus(n, 'normal'));
    assert.equal(R.waveBonus(n, 'hard'), R.waveBonus(n, 'normal'));
  }
  for (const e of Object.values(R.ENEMIES)) {
    assert.ok(R.attackCooldown(e, 'hard') < R.attackCooldown(e, 'normal'));
    for (const how of [{}, { head: true }, { byTurret: true }]) {
      const scrap = R.killScrap(e, how, 'easy');
      assert.ok(scrap > R.killScrap(e, how, 'normal') && Number.isInteger(scrap));
    }
  }
  assert.ok(R.aimError(10, 'hard') < R.aimError(10, 'normal'));
});

test('only Hard robots keep getting stronger after wave 16, but never too fast to outrun', () => {
  for (const d of ['easy', 'normal']) {
    assert.deepEqual(R.enemyPower(17, d), R.enemyPower(16, d));
    assert.ok(R.atFullPower(16, d));
  }
  for (let n = 1; n < 100; n++) {
    const [a, b] = [R.enemyPower(n, 'hard'), R.enemyPower(n + 1, 'hard')];
    assert.ok(b.hp > a.hp && b.damage > a.damage, `wave ${n + 1}`);
    assert.ok(!R.atFullPower(n, 'hard'));
    for (const e of Object.values(R.ENEMIES)) assert.ok(e.speed * b.speed < R.PLAYER.sprint);
  }
});

test('records are kept separately for each difficulty', () => {
  const none = { best: 0, bestWave: 0 };
  const empty = R.readRecords({});
  assert.deepEqual(empty, { easy: none, normal: none, hard: none });
  const one = R.newRecords(empty, { difficulty: 'hard', score: 300, wave: 2 });
  assert.deepEqual(one, { easy: none, normal: none, hard: { best: 300, bestWave: 2 } });
  const two = R.newRecords(one, { difficulty: 'hard', score: 200, wave: 4 });
  assert.deepEqual(two.hard, { best: 300, bestWave: 4 }, 'score and wave are separate too');
  const three = R.newRecords(two, { difficulty: 'easy', score: 9000, wave: 3 });
  assert.deepEqual(three, { easy: { best: 9000, bestWave: 3 }, normal: none, hard: two.hard });
  assert.deepEqual(R.readRecords(JSON.parse(JSON.stringify({ records: three }))), three, 'saved and loaded');
});

test('records from before there were difficulties count as Normal', () => {
  const none = { best: 0, bestWave: 0 };
  assert.deepEqual(R.readRecords({ best: 5000, bestWave: 7 }), { easy: none, normal: { best: 5000, bestWave: 7 }, hard: none });
  assert.deepEqual(R.readRecords({ best: 5000 }).normal, { best: 5000, bestWave: 0 }, 'save from before best wave');
  assert.deepEqual(R.readRecords({ records: { normal: 'x', hard: { best: 'x' } } }), { easy: none, normal: none, hard: none }, 'damaged');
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
