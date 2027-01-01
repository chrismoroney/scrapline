// Game state and simulation: player, enemies, shooting and waves.
import * as THREE from 'three';
import { input } from './input.js';
import { play } from './audio.js';
import { Effects, Pool } from './effects.js';
import { makeEnemy, makeTurret } from './models.js';
import { SPAWNS, PLAYER_START, HALF_SIZE, atStore, bounce, canSee, flowField, groundUnder, heightAtPos, nextWaypoint, raycast, slide, turretFits } from './map.js';
import { BREAK, ENEMIES, FIRST_BREAK, GRENADE, Gun, PLAYER, TURRET, WEAPONS, aimError, attackCooldown, countShot, damageAt, enemyPower, killScrap, lookScale, maxAlive, newTally, pick, waveBonus, waveList } from './rules.js';
import { buy, grenadeDamage, gunStats, maxGrenades, maxHp, moveSpeed, newLoadout, turretStats } from './shop.js';

const rand = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();

export class Game {
  constructor(scene, camera, view, settings, ui) {
    Object.assign(this, { scene, camera, view, settings, ui });
    camera.rotation.order = 'YXZ';
    this.fx = new Effects(scene);
    this.shots = new Pool(scene, 48, () => new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff2e63' })));
    const cross = new THREE.MeshBasicMaterial({ color: '#7dffc4' });
    this.medkits = new Pool(scene, 8, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.2), cross), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), cross));
      return g;
    });
    this.bombs = new Pool(scene, 16, () => {
      const g = new THREE.Group();
      g.add(
        new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshLambertMaterial({ color: '#34303c' })),
        new THREE.Mesh(new THREE.CylinderGeometry(0.157, 0.157, 0.06, 10), new THREE.MeshBasicMaterial({ color: '#ffd166' })),
      );
      return g;
    });
    this.blasts = new Pool(scene, 10, () =>
      new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color: '#ffb45c', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.turrets = [];
    this.ghost = makeTurret(true);
    scene.add(this.ghost.root);
    this.enemies = [];
    this.reset();
  }

  /** Starts over, on the difficulty chosen in the menu unless told otherwise. */
  reset(difficulty = this.settings.difficulty) {
    this.difficulty = difficulty;
    for (const e of this.enemies) this.scene.remove(e.model.root, e.model.blob);
    this.enemies = [];
    for (const t of this.turrets) this.scene.remove(t.model.root);
    this.turrets = [];
    this.lifted = []; // health of turrets that were picked up
    this.ghost.root.visible = false;
    this.shots.clear();
    this.medkits.clear();
    this.bombs.clear();
    this.blasts.clear();
    this.loadout = newLoadout();
    this.pos = new THREE.Vector3(PLAYER_START.x, 0, PLAYER_START.z);
    Object.assign(this, {
      vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, recoil: 0, grounded: true,
      score: 0, kills: 0, tally: newTally(), wave: 0, queue: [], spawnIn: 0, breakIn: FIRST_BREAK, over: false,
      time: 0, bob: 0, zoom: 0, shake: 0, gun: 0, swap: 0, kickback: 0, fieldIn: 0, autoHold: 0, throwIn: 0,
    });
    this.guns = WEAPONS.map((d) => new Gun(gunStats(d, this.loadout)));
    this.field = flowField(this.pos.x, this.pos.z);
    this.placeCamera(0);
  }

  /** Picks up a saved run (see save.js) in the break before its next wave. */
  restore(run) {
    this.reset(run.difficulty);
    const { score, kills, wave, tally, loadout, lifted, gun, yaw } = run;
    Object.assign(this, { score, kills, wave, tally, loadout, lifted, gun, yaw, breakIn: BREAK });
    this.guns = WEAPONS.map((d) => new Gun(gunStats(d, loadout)));
    WEAPONS.forEach((w, i) => w.id in run.ammo && (this.guns[i].ammo = run.ammo[w.id]));
    for (const t of run.turrets) this.addTurret(t.x, t.z, t.yaw, t.hp);
    this.pos.set(run.x, run.y, run.z);
    this.field = flowField(this.pos.x, this.pos.z);
    this.placeCamera(0);
  }

  get eye() {
    return this.camera.position;
  }
  get hp() {
    return this.loadout.hp;
  }
  set hp(v) {
    this.loadout.hp = v;
  }
  get maxHp() {
    return maxHp(this.loadout);
  }
  get atStore() {
    return this.grounded && !this.over && atStore(this.pos);
  }
  get weapon() {
    return this.guns[this.gun];
  }
  get remaining() {
    return this.queue.length + this.enemies.filter((e) => !e.dead).length;
  }

  update(dt) {
    this.time += dt;
    this.look();
    this.move(dt);
    this.placeCamera(dt);
    this.shoot(dt);
    this.runWaves(dt);
    if ((this.fieldIn -= dt) <= 0) {
      this.fieldIn = 0.25;
      this.field = flowField(this.pos.x, this.pos.z);
    }
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.enemies = this.enemies.filter((e) => !e.gone);
    this.updateShots(dt);
    this.updateMedkits(dt);
    this.updateBombs(dt);
    this.updateTurrets(dt);
    this.fx.update(dt);
  }

  // ---------- player ----------

  forward(out) {
    return this.camera.getWorldDirection(out);
  }

  look() {
    // Slow the turn a little while the crosshair is over an enemy, so aiming by touch or controller "sticks".
    let k = lookScale(this.settings, this.zoom, !!this.weapon.def.zoom);
    if ((input.touch || input.pad) && (input.lookX || input.lookY)) {
      const d = this.forward(v1);
      if (pick(this.eye, d, this.enemies, raycast(this.eye, d, 60), 2)) k *= 0.55;
    }
    this.yaw -= input.lookX * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.lookY * k, -1.45, 1.45);
    input.lookX = input.lookY = 0;
  }

  move(dt) {
    let { x, y } = input;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    const speed = (input.sprint && y < 0 ? PLAYER.sprint : PLAYER.walk) * (1 - this.zoom * 0.4) * moveSpeed(this.loadout);
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const ease = 1 - Math.exp(-(this.grounded ? 14 : 4) * dt);
    this.vx += ((x * c + y * s) * speed - this.vx) * ease;
    this.vz += ((y * c - x * s) * speed - this.vz) * ease;
    slide(this.pos, this.vx * dt, this.vz * dt, PLAYER.radius, this.pos.y);
    if (this.pos.y < 1) this.stepAround(this.pos, PLAYER.radius);

    const floor = groundUnder(this.pos.x, this.pos.z, PLAYER.radius * 0.8, this.pos.y + 0.16);
    if (this.grounded && input.pressed.has('jump')) {
      this.vy = PLAYER.jump;
      this.grounded = false;
      play('jump');
    }
    this.vy -= PLAYER.gravity * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= floor && this.vy <= 0) {
      this.pos.y = floor;
      this.vy = 0;
      this.grounded = true;
    } else if (this.pos.y > floor + 0.05) this.grounded = false;
    this.bob += Math.hypot(this.vx, this.vz) * dt * (this.grounded ? 1.7 : 0.2);
  }

  placeCamera(dt) {
    this.recoil *= Math.exp(-9 * dt);
    this.shake *= Math.exp(-7 * dt);
    this.zoom += ((input.aim ? 1 : 0) - this.zoom) * (1 - Math.exp(-13 * dt));
    const moving = Math.min(1, Math.hypot(this.vx, this.vz) / 6);
    this.camera.position.set(this.pos.x, this.pos.y + PLAYER.eye + Math.sin(this.bob * 2) * 0.035 * moving, this.pos.z);
    this.camera.rotation.set(this.pitch + this.recoil, this.yaw, rand(-1, 1) * this.shake * 0.03);
    this.camera.updateMatrixWorld();

    // weapon sway, recoil, reload dip and swap
    const g = this.weapon;
    const r = g.reloading ? Math.sin(Math.PI * (1 - g.reloading / g.def.reload)) : 0;
    this.swap = Math.max(0, this.swap - dt * 4);
    this.kickback *= Math.exp(-16 * dt);
    const h = this.view.holder;
    const side = 1 - this.zoom;
    h.position.set(
      side * 0.2 + Math.cos(this.bob) * 0.008 * moving * side,
      -0.2 + this.zoom * 0.075 + Math.sin(this.bob * 2) * 0.007 * moving * side - r * 0.13 - this.swap * 0.35,
      -0.62 + this.kickback,
    );
    h.rotation.set(this.kickback * 0.9 - r * 0.7, side * 0.05, r * 0.5);
    this.view.meshes.forEach((m, i) => (m.visible = i === this.gun));
    this.view.flash.visible = this.flashFor > 0;
    this.flashFor -= dt;
  }

  shoot(dt) {
    for (const g of this.guns) if (g.update(dt) && g === this.weapon) play('ready');
    const press = input.pressed;
    if (press.has('swap')) this.selectGun(this.nextGun());
    WEAPONS.forEach((_, i) => press.has('gun' + i) && this.selectGun(i));
    this.throwIn -= dt;
    if (press.has('grenade') && this.throwIn <= 0) this.throwGrenade();
    const g = this.weapon;
    if (press.has('reload') && g.reload()) play('reload');

    const dir = this.forward(v1);
    const pad = input.touch || input.pad ? 1.3 : 1;
    const onTarget = pick(this.eye, dir, this.enemies, raycast(this.eye, dir, 80), pad);
    this.onTarget = !!onTarget;
    // A short delay keeps auto-fire from shooting at something the crosshair merely sweeps past.
    this.autoHold = onTarget && onTarget.t < g.def.falloff * 1.4 ? this.autoHold + dt : 0;
    const wants = input.fire || (this.settings.autoFire && this.autoHold > 0.09);
    if (!wants || this.swap > 0.3) return;
    if (!g.ammo) {
      if (g.reload()) play('reload');
      return;
    }
    if (!g.fire()) return;

    play('shot' + this.gun);
    this.flashFor = 0.045;
    this.view.flash.rotation.z = rand(0, 3);
    this.view.flash.position.z = this.view.muzzles[this.gun];
    this.kickback = Math.min(0.14, this.kickback + g.def.kick * 3.2);
    this.recoil = Math.min(0.09, this.recoil + g.def.kick);
    const base = v1.clone();
    const right = v2.crossVectors(base, UP).normalize().clone();
    const up = v3.crossVectors(right, base).clone();
    const muzzle = this.eye.clone().addScaledVector(base, 0.9).addScaledVector(right, 0.2 * (1 - this.zoom)).addScaledVector(up, -0.16);
    const spread = (g.def.spread + g.bloom) * (1 - this.zoom * 0.6);
    if (g.def.launch) {
      this.lob(muzzle, base.clone().addScaledVector(up, 0.07), g.def.launch, { damage: g.def.damage, blast: g.def.blast, fuse: 4, contact: true });
      return;
    }
    let struck = null;
    for (let i = 0; i < g.def.pellets; i++) {
      const a = rand(0, Math.PI * 2);
      const m = Math.sqrt(Math.random()) * spread;
      const d = base.clone().addScaledVector(right, Math.cos(a) * m).addScaledVector(up, Math.sin(a) * m).normalize();
      const wall = raycast(this.eye, d, 90);
      let targets = this.enemies;
      let hit = null;
      let left = g.def.pierce || 1;
      while (left && (hit = pick(this.eye, d, targets, wall, pad))) {
        const { enemy, head, t } = hit;
        this.fx.burst(this.eye.clone().addScaledVector(d, t), head ? '#ffe28a' : '#ff9d5c', 3, 4);
        const killed = this.hurtEnemy(enemy, damageAt(g.def, t, head), head);
        struck = { head: head || struck?.head, killed: killed || struck?.killed };
        if (--left) targets = targets.filter((e) => e !== enemy);
      }
      const end = this.eye.clone().addScaledVector(d, hit ? hit.t : wall);
      this.fx.tracer(muzzle, end);
      if (!hit && wall < 89) this.fx.burst(end, '#e9c19a', g.def.pellets > 1 ? 2 : 4, 2.6, 0.06);
    }
    countShot(this.tally, g.def, !!struck);
    if (struck) {
      this.ui.hitmarker(struck);
      play(struck.killed ? 'kill' : struck.head ? 'head' : 'hit');
    }
  }

  /** Index of the next weapon the player owns. */
  nextGun() {
    let i = this.gun;
    do i = (i + 1) % WEAPONS.length;
    while (!(WEAPONS[i].id in this.loadout.guns));
    return i;
  }

  selectGun(i) {
    if (i === this.gun || !(WEAPONS[i].id in this.loadout.guns)) return;
    this.weapon.reloading = 0;
    this.gun = i;
    this.swap = 1;
    play('reload');
  }

  /** Spends scrap in the shop and applies what was bought. */
  buy(id) {
    if (!buy(this.loadout, id)) return false;
    this.guns.forEach((g, i) => g.tune(gunStats(WEAPONS[i], this.loadout)));
    if (id === 'perk:tuning') for (const t of this.turrets) t.hp = turretStats(this.loadout).hp;
    const i = WEAPONS.findIndex((w) => id === `gun:${w.id}`);
    if (i >= 0) this.selectGun(i);
    play('buy');
    return true;
  }

  // ---------- turrets ----------

  /** What the button in the middle of the screen would do right now. */
  get action() {
    if (this.over) return null;
    if (this.atStore) return 'shop';
    if (this.loadout.turrets) return 'place';
    return this.grounded && this.turrets.some((t) => t.pos.distanceTo(this.pos) < 2.2) ? 'lift' : null;
  }

  use() {
    if (this.action === 'place') this.placeTurret();
    else if (this.action === 'lift') this.liftTurret();
  }

  placeTurret() {
    if (!this.ghostFits) {
      play('empty');
      this.ui.note('No room for a turret there');
      return;
    }
    const { x, z } = this.ghost.root.position;
    this.addTurret(x, z, this.yaw + Math.PI, this.lifted.pop() ?? turretStats(this.loadout).hp);
    this.loadout.turrets--;
    this.loadout.placed++;
    play('place');
  }

  addTurret(x, z, yaw, hp) {
    const model = makeTurret();
    model.root.position.set(x, 0, z);
    this.scene.add(model.root);
    this.turrets.push({ model, pos: model.root.position, yaw, hp, wait: 0, lookIn: 0, target: null });
  }

  liftTurret() {
    const t = this.turrets.reduce((a, b) => (a.pos.distanceTo(this.pos) < b.pos.distanceTo(this.pos) ? a : b));
    this.removeTurret(t);
    this.lifted.push(t.hp);
    this.loadout.turrets++;
    play('reload');
  }

  removeTurret(t) {
    t.gone = true;
    this.scene.remove(t.model.root);
    this.turrets = this.turrets.filter((o) => o !== t);
    this.loadout.placed--;
  }

  hurtTurret(t, amount) {
    if (t.gone) return;
    t.hp -= amount;
    this.fx.burst(v1.copy(t.pos).setY(1.2), '#ffd166', 4, 4, 0.07);
    if (t.hp > 0) return;
    this.removeTurret(t);
    this.fx.burst(v1.copy(t.pos).setY(0.8), '#f4e6cc', 18, 6, 0.18);
    play('boom');
    this.ui.note('A turret was destroyed');
  }

  /** Nudge something out of any turret it overlaps. */
  stepAround(pos, radius) {
    for (const t of this.turrets) {
      const dx = pos.x - t.pos.x;
      const dz = pos.z - t.pos.z;
      const gap = Math.hypot(dx, dz) || 0.01;
      const push = radius + TURRET.radius - gap;
      if (push > 0) slide(pos, (dx / gap) * push, (dz / gap) * push, radius, pos.y);
    }
  }

  updateTurrets(dt) {
    const g = this.ghost.root;
    g.visible = this.action === 'place';
    if (g.visible) {
      g.position.set(this.pos.x - Math.sin(this.yaw) * 2.8, 0, this.pos.z - Math.cos(this.yaw) * 2.8);
      g.rotation.y = this.yaw + Math.PI;
      this.ghostFits = turretFits(g.position.x, g.position.z, this.turrets.map((t) => t.pos)) && canSee(this.eye, { x: g.position.x, y: 0.5, z: g.position.z });
      this.ghost.tint(this.ghostFits);
    }
    const stats = turretStats(this.loadout);
    for (const t of this.turrets) {
      const from = { x: t.pos.x, y: TURRET.eye, z: t.pos.z };
      const body = (e) => ({ x: e.pos.x, y: e.pos.y + e.def.hit[Math.min(1, e.def.hit.length - 1)].y, z: e.pos.z });
      if ((t.lookIn -= dt) <= 0 || t.target?.dead) {
        t.lookIn = 0.25;
        t.target = this.enemies
          .filter((e) => !e.dead && e.pos.distanceTo(t.pos) < TURRET.range)
          .sort((a, b) => a.pos.distanceTo(t.pos) - b.pos.distanceTo(t.pos))
          .find((e) => canSee(from, body(e)));
      }
      t.wait -= dt;
      let tilt = 0;
      if (t.target) {
        const at = body(t.target);
        const dx = at.x - from.x;
        const dz = at.z - from.z;
        const off = Math.atan2(dx, dz) - t.yaw;
        const turn = Math.atan2(Math.sin(off), Math.cos(off));
        t.yaw += turn * (1 - Math.exp(-10 * dt));
        tilt = -Math.atan2(at.y - from.y, Math.hypot(dx, dz));
        if (t.wait <= 0 && Math.abs(turn) < 0.2) {
          t.wait = TURRET.rate;
          const side = (t.left = !t.left) ? 0.12 : -0.12;
          const muzzle = new THREE.Vector3(from.x + Math.sin(t.yaw) * 0.85 + Math.cos(t.yaw) * side, from.y - 0.1, from.z + Math.cos(t.yaw) * 0.85 - Math.sin(t.yaw) * side);
          const end = new THREE.Vector3(at.x, at.y, at.z);
          this.fx.tracer(muzzle, end);
          this.fx.burst(end, '#ff9d5c', 2, 3);
          this.hurtEnemy(t.target, stats.damage, false, true);
          play('turret');
        }
      } else t.yaw += Math.sin(this.time * 0.8 + t.pos.x) * 0.4 * dt; // scan about while idle
      t.model.head.rotation.set(tilt, t.yaw, 0, 'YXZ');
      const health = t.hp / stats.hp;
      t.model.lamp.material.color.set(health > 0.6 ? '#7dffc4' : health > 0.3 ? '#ffd166' : '#ff2e63');
    }
  }

  // ---------- grenades ----------

  throwGrenade() {
    if (!this.loadout.grenades) {
      play('empty');
      this.ui.note('No grenades left');
      return;
    }
    this.loadout.grenades--;
    this.throwIn = 0.5;
    const d = this.forward(v1).clone();
    const from = this.eye.clone().addScaledVector(d, 0.3);
    d.y += 0.28;
    this.lob(from, d, GRENADE.speed, { damage: grenadeDamage(this.loadout), blast: GRENADE.blast, fuse: GRENADE.fuse });
    this.swap = Math.max(this.swap, 0.6);
    play('throw');
  }

  lob(from, dir, speed, info) {
    const b = this.bombs.take();
    b.mesh.position.copy(from);
    b.vel.copy(dir).normalize().multiplyScalar(speed);
    Object.assign(b, { contact: false }, info);
  }

  updateBombs(dt) {
    this.bombs.update((b) => {
      const p = b.mesh.position;
      b.fuse -= dt;
      let boom = b.fuse <= 0;
      for (let i = 0; i < 3 && !boom; i++) {
        const touched = bounce(p, b.vel, dt / 3, 16);
        boom = (b.contact && touched) || this.enemies.some((e) => !e.dead && e.def.hit.some((s) => Math.hypot(p.x - e.pos.x, p.y - e.pos.y - s.y, p.z - e.pos.z) < s.r + 0.2));
      }
      b.mesh.rotation.x += dt * 9;
      b.mesh.rotation.z += dt * 6;
      if (boom) this.explode(p.clone(), b.blast, b.damage);
      return !boom;
    });
    this.blasts.update((b) => {
      b.life -= dt;
      const k = Math.max(0, b.life / 0.35);
      b.mesh.scale.setScalar(b.size * (1 - k * k * 0.75));
      b.mesh.material.opacity = k * 0.7;
      return b.life > 0;
    });
  }

  explode(at, radius, damage) {
    at.y += 0.25;
    const b = this.blasts.take();
    b.mesh.position.copy(at);
    b.life = 0.35;
    b.size = radius * 0.8;
    this.fx.burst(at, '#ffd166', 16, 11, 0.16);
    this.fx.burst(at, '#6b4a3c', 16, 7, 0.24);
    this.shake = Math.max(this.shake, Math.min(1.6, 9 / (1 + at.distanceTo(this.eye))));
    play('boom');
    let struck = null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      // Measured to the closest part of the body; any part in view of the blast counts.
      let gap = Infinity;
      for (const s of e.def.hit) {
        const c = { x: e.pos.x, y: e.pos.y + s.y, z: e.pos.z };
        const d = Math.max(0, Math.hypot(at.x - c.x, at.y - c.y, at.z - c.z) - s.r);
        if (d < gap && d < radius && canSee(at, c)) gap = d;
      }
      if (gap === Infinity) continue;
      const killed = this.hurtEnemy(e, damage * (1 - 0.6 * (gap / radius)));
      struck = { killed: killed || struck?.killed };
    }
    if (struck) this.ui.hitmarker(struck);
  }

  hurtPlayer(amount, from) {
    if (this.over) return;
    this.hp = Math.max(0, this.hp - amount);
    this.shake = 1;
    const dx = from.x - this.pos.x;
    const dz = from.z - this.pos.z;
    this.ui.damage(this.bearing(dx, dz));
    play('hurt');
    if (this.hp <= 0) {
      this.over = true;
      play('over');
      this.ui.gameOver();
    }
  }

  /** Clockwise angle from where the player faces to a world offset. */
  bearing(dx, dz) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return Math.atan2(dx * c - dz * s, -dx * s - dz * c);
  }

  // ---------- waves ----------

  runWaves(dt) {
    if (this.over) return;
    if (this.breakIn > 0) {
      if (input.pressed.has('next')) this.breakIn = 0;
      if ((this.breakIn -= dt) > 0) return;
      this.wave++;
      this.queue = waveList(this.wave);
      this.spawnIn = 0.4;
      this.ui.banner(`Wave ${this.wave}`, this.wave % 5 ? '' : 'Heavy unit incoming');
      play('wave');
      return;
    }
    const alive = this.enemies.filter((e) => !e.dead).length;
    if (this.queue.length) {
      if ((this.spawnIn -= dt) <= 0 && alive < maxAlive(this.wave)) {
        this.spawn(this.queue.shift());
        this.spawnIn = Math.max(0.35, 1.3 - this.wave * 0.07);
      }
    } else if (!alive) {
      const l = this.loadout;
      const bonus = waveBonus(this.wave, this.difficulty);
      this.breakIn = BREAK;
      this.score += this.wave * 100;
      l.scrap += bonus;
      l.hp = Math.min(this.maxHp, l.hp + 25);
      this.lifted = [];
      for (const t of this.turrets) t.hp = turretStats(l).hp;
      l.grenades = Math.min(maxGrenades(l), l.grenades + GRENADE.perWave);
      this.ui.banner('Wave cleared', `+${bonus} scrap, +25 health, +1 grenade`);
      play('heal');
      this.ui.waveCleared();
    }
  }

  spawn(type, at) {
    const away = SPAWNS.filter((s) => Math.hypot(s.x - this.pos.x, s.z - this.pos.z) > 16);
    const p = at || away[Math.floor(Math.random() * away.length)];
    const def = ENEMIES[type];
    const model = makeEnemy(type);
    const pos = new THREE.Vector3(p.x + rand(-0.6, 0.6), def.fly || 0, p.z + rand(-0.6, 0.6));
    model.root.position.copy(pos);
    model.blob.scale.setScalar(def.radius * 1.25);
    this.scene.add(model.root, model.blob);
    const power = enemyPower(this.wave, this.difficulty);
    const e = { type, def, model, pos, power, hp: def.hp * power.hp, yaw: 0, age: 0, step: rand(0, 6), wait: rand(0.6, 1.6), burst: 0, burstIn: 0, flash: 0, dead: false, sees: false, seeIn: rand(0, 0.2), strafe: Math.random() < 0.5 ? 1 : -1, strafeIn: 1 };
    this.enemies.push(e);
    return e;
  }

  // ---------- enemies ----------

  updateEnemy(e, dt) {
    const { def, pos, model } = e;
    e.age += dt;
    if (e.flash > 0 && (e.flash -= dt) <= 0) model.flash(false);
    if (e.dead) {
      e.dying += dt;
      model.root.rotation.x = -Math.min(1.5, e.dying * 6);
      if (def.fly) pos.y = Math.max(0.2, pos.y - e.dying * 14 * dt);
      model.root.position.y = pos.y - Math.max(0, e.dying - 0.7) * 2;
      model.blob.visible = false;
      if (e.dying > 1.4) {
        this.scene.remove(model.root, model.blob);
        e.gone = true;
      }
      return;
    }

    if ((e.seeIn -= dt) <= 0) {
      e.seeIn = 0.2;
      const from = { x: pos.x, y: pos.y + (def.muzzle ?? 0.6), z: pos.z };
      const far = Math.min(TURRET.lure, Math.hypot(this.pos.x - pos.x, this.pos.z - pos.z));
      e.prey = this.turrets
        .filter((t) => Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z) < far)
        .sort((a, b) => a.pos.distanceTo(pos) - b.pos.distanceTo(pos))
        .find((t) => canSee(from, { x: t.pos.x, y: 1.2, z: t.pos.z }));
      e.sees = !!e.prey || canSee(from, this.eye);
    }
    if (e.prey?.gone) e.prey = null;
    const goal = e.prey ? e.prey.pos : this.pos;
    const dx = goal.x - pos.x;
    const dz = goal.z - pos.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    if ((e.strafeIn -= dt) <= 0) {
      e.strafeIn = rand(1, 2.6);
      e.strafe = -e.strafe;
    }

    // Pick a direction: hold range and strafe if we have a shot, otherwise path to the player.
    let mx = 0;
    let mz = 0;
    let pace = 1;
    const comfy = def.range ? def.range * 0.45 : 0;
    if (def.range && e.sees && dist < def.range * 0.8) {
      const push = dist > comfy ? 0.5 : -0.7;
      mx = (dx / dist) * push - (dz / dist) * e.strafe;
      mz = (dz / dist) * push + (dx / dist) * e.strafe;
      pace = e.burst ? 0.15 : 0.65;
    } else if (def.reach && dist < def.reach * 0.75) pace = 0;
    else {
      const near = dist < 4.5 && e.sees;
      const w = near ? goal : nextWaypoint(this.field, pos.x, pos.z) || this.pos;
      mx = w.x - pos.x;
      mz = w.z - pos.z;
    }
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml;
    mz /= ml;
    for (const o of this.enemies) {
      if (o === e || o.dead || !o.def.fly !== !def.fly) continue;
      const ox = pos.x - o.pos.x;
      const oz = pos.z - o.pos.z;
      const gap = Math.hypot(ox, oz);
      const min = def.radius + o.def.radius + 0.25;
      if (gap < min && gap > 0.001) {
        mx += (ox / gap) * (1 - gap / min) * 2;
        mz += (oz / gap) * (1 - gap / min) * 2;
      }
    }
    const v = def.speed * e.power.speed * pace * dt;
    slide(pos, mx * v, mz * v, def.radius, 0);
    if (!def.fly) this.stepAround(pos, def.radius);

    const faceX = e.sees ? dx : mx;
    const faceZ = e.sees ? dz : mz;
    const turn = Math.atan2(faceX, faceZ) - e.yaw;
    e.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-9 * dt));
    if (def.fly) pos.y = def.fly + Math.sin(this.time * 2.4 + e.step) * 0.25;

    e.step += pace * def.speed * dt * (e.type === 'runner' ? 3.4 : e.type === 'brute' ? 1.7 : 2.8);
    model.animate(e.step, pace ? 0.65 : 0, dt);
    model.root.position.copy(pos);
    model.root.rotation.set(0, e.yaw, def.fly ? -e.strafe * 0.14 : 0);
    model.root.scale.setScalar(Math.min(1, e.age * 2.5));
    model.blob.position.set(pos.x, heightAtPos(pos.x, pos.z) + 0.03, pos.z);

    if (!this.over) this.attack(e, dist, dt);
  }

  attack(e, dist, dt) {
    const { def } = e;
    if (def.reach) {
      e.wait -= dt;
      if (e.wait <= 0 && dist < def.reach && (e.prey || this.pos.y < 2.2) && e.sees) {
        e.wait = attackCooldown(def, this.difficulty);
        if (e.prey) this.hurtTurret(e.prey, def.damage * e.power.damage);
        else this.hurtPlayer(def.damage * e.power.damage, e.pos);
      }
      return;
    }
    if (e.burst) {
      if ((e.burstIn -= dt) > 0) return;
      e.burst--;
      e.burstIn = 0.17;
      const s = this.shots.take();
      s.mesh.position.set(e.pos.x + Math.sin(e.yaw) * def.radius, e.pos.y + def.muzzle, e.pos.z + Math.cos(e.yaw) * def.radius);
      const err = aimError(dist, this.difficulty);
      const goal = e.prey ? e.prey.pos : this.pos;
      s.vel.set(goal.x + rand(-err, err), goal.y + 1.15 + rand(-err, err) * 0.4, goal.z + rand(-err, err)).sub(s.mesh.position).setLength(def.shot);
      s.life = 5;
      s.damage = def.damage * e.power.damage;
      play('zap');
      return;
    }
    if (e.sees && dist < def.range) {
      if ((e.wait -= dt) <= 0) {
        e.wait = attackCooldown(def, this.difficulty) * rand(0.8, 1.3);
        e.burst = def.burst;
        e.burstIn = 0.25;
      }
    }
  }

  hurtEnemy(e, damage, head, byTurret) {
    if (e.dead) return false;
    e.hp -= damage;
    e.flash = 0.06;
    e.model.flash(true);
    if (e.hp > 0) return false;
    e.dead = true;
    e.dying = 0;
    this.kills++;
    if (head) this.tally.headshots++;
    this.score += e.def.score;
    const scrap = killScrap(e.def, { head, byTurret }, this.difficulty);
    this.loadout.scrap += scrap;
    this.ui.gain(scrap);
    const c = e.pos.clone().setY(e.pos.y + (e.def.fly ? 0 : e.def.hit[0].y));
    this.fx.burst(c, '#ff2e63', 10, 6, 0.12);
    this.fx.burst(c, '#57505f', 14, 5, 0.16);
    if (e.type === 'brute' || Math.random() < (this.hp < 40 ? 0.35 : 0.12)) {
      const m = this.medkits.take();
      m.mesh.position.set(e.pos.x, 0.8, e.pos.z);
      m.life = 18;
    }
    return true;
  }

  updateShots(dt) {
    this.shots.update((s) => {
      const p = s.mesh.position;
      p.addScaledVector(s.vel, dt);
      s.life -= dt;
      const ny = Math.max(this.pos.y + 0.3, Math.min(this.pos.y + 1.7, p.y));
      if (Math.hypot(p.x - this.pos.x, p.y - ny, p.z - this.pos.z) < 0.55) {
        this.hurtPlayer(s.damage, v1.copy(p).addScaledVector(s.vel, -1));
        return false;
      }
      const t = p.y < 1.7 && this.turrets.find((o) => Math.hypot(p.x - o.pos.x, p.z - o.pos.z) < TURRET.radius + 0.1);
      if (t) {
        this.hurtTurret(t, s.damage);
        return false;
      }
      if (p.y < heightAtPos(p.x, p.z) || p.y < 0) {
        this.fx.burst(p, '#ff2e63', 5, 3);
        return false;
      }
      return s.life > 0 && Math.abs(p.x) < HALF_SIZE && Math.abs(p.z) < HALF_SIZE;
    });
  }

  updateMedkits(dt) {
    this.medkits.update((m) => {
      m.life -= dt;
      m.mesh.rotation.y += dt * 2.5;
      m.mesh.visible = m.life > 4 || m.life % 0.4 > 0.15;
      if (this.hp < this.maxHp && this.hp > 0 && m.mesh.position.distanceTo(v1.copy(this.pos).setY(0.8)) < 1.5) {
        this.hp = Math.min(this.maxHp, this.hp + 30);
        play('heal');
        this.ui.note('+30 health');
        return false;
      }
      return m.life > 0;
    });
  }
}
