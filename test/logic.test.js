import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/map.js';
import * as R from '../src/rules.js';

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

test('waves grow, and a brute arrives every fifth', () => {
  for (let n = 1; n < 30; n++) assert.ok(R.waveList(n + 1).filter((t) => t !== 'brute').length >= R.waveList(n).filter((t) => t !== 'brute').length);
  assert.ok(!R.waveList(4).includes('brute'));
  assert.ok(R.waveList(5).includes('brute'));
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
