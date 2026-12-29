// Pooled sparks, tracers, enemy shots and pickups: nothing is allocated mid-fight.
import * as THREE from 'three';

const V = new THREE.Vector3();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const C = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1);

export class Effects {
  constructor(scene) {
    this.max = 260;
    this.bits = [];
    this.cursor = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), this.max);
    this.mesh.frustumCulled = false;
    M.makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) {
      this.bits.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, ttl: 1, size: 0 });
      this.mesh.setMatrixAt(i, M);
      this.mesh.setColorAt(i, C.set('#fff'));
    }
    scene.add(this.mesh);

    const tracerGeo = new THREE.BoxGeometry(0.03, 0.03, 1);
    this.tracers = Array.from({ length: 24 }, () => {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      return m;
    });
    this.nextTracer = 0;
  }

  burst(pos, color, count, speed, size = 0.09) {
    for (let i = 0; i < count; i++) {
      const id = this.cursor++ % this.max;
      const b = this.bits[id];
      b.p.copy(pos);
      b.v.set(Math.random() - 0.5, Math.random() * 0.9 - 0.1, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
      b.life = b.ttl = 0.3 + Math.random() * 0.45;
      b.size = size * (0.5 + Math.random());
      this.mesh.setColorAt(id, C.set(color));
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  tracer(from, to) {
    const m = this.tracers[this.nextTracer++ % this.tracers.length];
    const len = from.distanceTo(to);
    m.position.lerpVectors(from, to, 0.5);
    m.lookAt(to);
    m.scale.set(1, 1, len);
    m.material.opacity = 0.75;
    m.visible = true;
  }

  update(dt) {
    this.bits.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt;
      b.v.y -= 14 * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.04) {
        b.p.y = 0.04;
        b.v.multiplyScalar(0.4).setY(Math.abs(b.v.y));
      }
      const s = b.life > 0 ? b.size * (b.life / b.ttl) : 0;
      M.compose(b.p, Q.setFromUnitVectors(Z, V.copy(b.v).normalize()), S.setScalar(s));
      this.mesh.setMatrixAt(i, M);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const t of this.tracers)
      if (t.visible && (t.material.opacity -= dt * 11) <= 0) t.visible = false;
  }
}

/** A fixed set of meshes that can be borrowed and returned. */
export class Pool {
  constructor(scene, size, make) {
    this.live = [];
    this.free = Array.from({ length: size }, () => {
      const mesh = make();
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, vel: new THREE.Vector3(), life: 0, damage: 0 };
    });
  }
  take() {
    const o = this.free.pop() || this.live.shift();
    o.mesh.visible = true;
    this.live.push(o);
    return o;
  }
  /** Runs `fn` on each live item; items for which it returns false go back in the pool. */
  update(fn) {
    this.live = this.live.filter((o) => {
      if (fn(o)) return true;
      o.mesh.visible = false;
      this.free.push(o);
      return false;
    });
  }
  clear() {
    this.update(() => false);
  }
}
