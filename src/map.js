// Arena layout, collision and pathfinding. No rendering here, so it can be unit tested.
export const CELL = 3; // metres per map square
export const CRATE_H = 1.15;
export const WALL_H = 4.2;
export const STORE_H = 3;

// Top half of the arena; the bottom half is its mirror image, plus the workshop ('w').
// '#' wall   'c' crate (low cover, can be jumped on)   'S' enemy spawn   '.' floor
const HALF = [
  '########################',
  '#S....................S#',
  '#..cc......##......cc..#',
  '#..c.......##.......c..#',
  '#......................#',
  '#....##....c.....##....#',
  '#....#............#....#',
  '#.........c..c.........#',
  '#...c..............c...#',
  '#......##......##......#',
  '#......#........#......#',
  '#S.........##.........S#',
];
export const ROWS = [...HALF, ...[...HALF].reverse()];
// The workshop stands against the south side of the tower, facing where the player starts.
ROWS[13] = '#......#...ww...#......#';
export const N = ROWS.length;
export const HALF_SIZE = (N * CELL) / 2;

export const cellOf = (v) => Math.floor((v + HALF_SIZE) / CELL);
export const centerOf = (c) => (c + 0.5) * CELL - HALF_SIZE;
export const at = (cx, cz) => (cx < 0 || cz < 0 || cx >= N || cz >= N ? '#' : ROWS[cz][cx]);

const heights = { '#': WALL_H, c: CRATE_H, w: STORE_H };
export const heightAt = (cx, cz) => heights[at(cx, cz)] || 0;
export const heightAtPos = (x, z) => heightAt(cellOf(x), cellOf(z));

export const SPAWNS = [];
ROWS.forEach((row, cz) =>
  [...row].forEach((ch, cx) => ch === 'S' && SPAWNS.push({ x: centerOf(cx), z: centerOf(cz) })),
);
export const PLAYER_START = { x: 0, z: 13.5 };

/** Middle of the workshop's counter. */
export const STORE = { x: 0, z: 6 };
export const atStore = (p) => Math.abs(p.x - STORE.x) < 4 && p.z > STORE.z - 1 && p.z < STORE.z + 3.2;

/** Whether a turret can stand here: open floor, clear of the workshop, robot entrances and other turrets. */
export const turretFits = (x, z, others = []) =>
  !blocked(x, z, 0.6) &&
  !atStore({ x, z }) &&
  SPAWNS.every((s) => Math.hypot(s.x - x, s.z - z) > 5) &&
  others.every((o) => Math.hypot(o.x - x, o.z - z) > 1.7);

const STEP = 0.15; // ledges this small don't block movement

/** Tallest block under a circle, ignoring those taller than `limit`. */
export function groundUnder(x, z, r, limit = Infinity) {
  let h = 0;
  forCells(x, z, r, (cx, cz) => {
    const c = heightAt(cx, cz);
    if (c <= limit && c > h) h = c;
  });
  return h;
}

function forCells(x, z, r, fn) {
  for (let cz = cellOf(z - r); cz <= cellOf(z + r); cz++)
    for (let cx = cellOf(x - r); cx <= cellOf(x + r); cx++) fn(cx, cz);
}

export const blocked = (x, z, r, feet = 0) => {
  let hit = false;
  forCells(x, z, r, (cx, cz) => {
    if (heightAt(cx, cz) > feet + STEP) hit = true;
  });
  return hit;
};

/** Move with wall sliding: each axis is tried separately. Mutates `pos`. */
export function slide(pos, dx, dz, r, feet = 0) {
  if (!blocked(pos.x + dx, pos.z, r, feet)) pos.x += dx;
  if (!blocked(pos.x, pos.z + dz, r, feet)) pos.z += dz;
  return pos;
}

/** One step of a bouncing object. Mutates `p` and `v`; returns true if it touched something. */
export function bounce(p, v, dt, gravity) {
  let hit = false;
  v.y -= gravity * dt;
  for (const k of ['x', 'z']) {
    const old = p[k];
    p[k] += v[k] * dt;
    if (p.y < heightAtPos(p.x, p.z)) {
      p[k] = old;
      v[k] *= -0.45;
      hit = true;
    }
  }
  p.y += v.y * dt;
  const floor = heightAtPos(p.x, p.z);
  if (p.y < floor) {
    p.y = floor;
    v.y = Math.abs(v.y) > 1.5 ? -v.y * 0.4 : 0;
    v.x *= 0.7;
    v.z *= 0.7;
    hit = true;
  }
  return hit;
}

/** Distance along a ray to the first wall, crate or the floor (or `max`). `d` must be unit length. */
export function raycast(o, d, max = 90) {
  const solid = (t) => {
    const y = o.y + d.y * t;
    return y <= 0 || y < heightAtPos(o.x + d.x * t, o.z + d.z * t);
  };
  const step = 0.12;
  for (let t = step; t < max; t += step) {
    if (!solid(t)) continue;
    let lo = t - step;
    let hi = t;
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) / 2;
      if (solid(mid)) hi = mid;
      else lo = mid;
    }
    return lo;
  }
  return max;
}

export function canSee(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return true;
  return raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len) >= len - 0.01;
}

/** Steps-to-target for every open square (breadth-first), shared by all enemies. */
export function flowField(tx, tz) {
  const dist = new Int16Array(N * N).fill(-1);
  const start = cellOf(tz) * N + cellOf(tx);
  if (!(start >= 0 && start < dist.length)) return dist;
  const queue = [start];
  dist[start] = 0;
  for (let i = 0; i < queue.length; i++) {
    const cx = queue[i] % N;
    const cz = (queue[i] / N) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (cz + dz) * N + cx + dx;
      if (heightAt(cx + dx, cz + dz) || dist[n] !== -1) continue;
      dist[n] = dist[queue[i]] + 1;
      queue.push(n);
    }
  }
  return dist;
}

/** Centre of the neighbouring square that is closest to the flow field's target. */
export function nextWaypoint(field, x, z) {
  const cx = cellOf(x);
  const cz = cellOf(z);
  let best = null;
  let bestD = field[cz * N + cx];
  if (bestD < 0) bestD = Infinity;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const d = field[(cz + dz) * N + cx + dx];
      if (d === undefined || d < 0) continue;
      // no cutting diagonally past a corner
      if (dx && dz && (heightAt(cx + dx, cz) || heightAt(cx, cz + dz))) continue;
      if (d < bestD) {
        bestD = d;
        best = { x: centerOf(cx + dx), z: centerOf(cz + dz) };
      }
    }
  return best;
}
