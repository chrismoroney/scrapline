// Low-poly enemy and weapon models. All enemies face +Z.
import * as THREE from 'three';
import { box, tube, merge } from './geo.js';

const BODY = '#34303c';
const PLATE = '#57505f';
const BONE = '#efe3cf';
const EYE = '#ff2e63';

const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const eyeMat = new THREE.MeshBasicMaterial({ color: EYE });
const flashMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const shadowMat = new THREE.MeshBasicMaterial({ color: '#3a1a12', transparent: true, opacity: 0.38, depthWrite: false });
const shadowGeo = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2);

const leg = (h, w, foot) =>
  merge([box([w, h, w], BODY, [0, -h / 2, 0]), box([w * 1.4, h * 0.38, w * 1.5], PLATE, [0, -h * 0.35, 0.02]), box([w * 1.5, 0.12, foot], BONE, [0, -h + 0.06, foot * 0.16])]);

// Each part: geometry, optional pivot, optional `swing` (walk-cycle phase), or `eye`/`spin`.
const blueprints = {
  runner: [
    { geo: merge([box([0.62, 0.36, 1], BODY, [0, 0.68, 0]), box([0.72, 0.16, 0.8], BONE, [0, 0.89, -0.06], [0.1, 0, 0]), box([0.44, 0.3, 0.34], PLATE, [0, 0.66, 0.62]), box([0.08, 0.5, 0.06], EYE, [0, 1.12, -0.42], [-0.5, 0, 0]), box([0.1, 0.08, 0.34], BONE, [0.17, 0.5, 0.82]), box([0.1, 0.08, 0.34], BONE, [-0.17, 0.5, 0.82])]) },
    { geo: box([0.34, 0.09, 0.04], EYE, [0, 0.72, 0.81]), eye: true },
    ...[[0.38, 0.34, 0], [-0.38, 0.34, 3.14], [0.38, -0.36, 3.14], [-0.38, -0.36, 0]].map(([x, z, swing]) => ({ geo: leg(0.66, 0.14, 0.24), at: [x, 0.66, z], swing })),
  ],
  gunner: [
    { geo: merge([box([0.78, 0.66, 0.48], BODY, [0, 1.22, 0]), box([0.86, 0.3, 0.56], BONE, [0, 1.38, 0.02]), box([0.5, 0.24, 0.36], PLATE, [0, 0.82, 0]), box([0.38, 0.36, 0.4], PLATE, [0, 1.8, 0.02]), box([0.42, 0.1, 0.46], BONE, [0, 1.98, 0]), box([0.24, 0.22, 0.24], BONE, [0.54, 1.44, 0]), box([0.24, 0.22, 0.24], BONE, [-0.54, 1.44, 0]), box([0.17, 0.2, 0.6], BODY, [0.54, 1.18, 0.26]), box([0.17, 0.2, 0.5], BODY, [-0.5, 1.12, 0.22]), tube(0.09, 0.11, 0.9, PLATE, [0.4, 1.16, 0.72], [Math.PI / 2, 0, 0]), box([0.5, 0.2, 0.3], PLATE, [0.12, 1.12, 0.46]), tube(0.02, 0.02, 0.6, PLATE, [-0.28, 1.95, -0.24])]) },
    { geo: box([0.28, 0.1, 0.04], EYE, [0, 1.83, 0.23]), eye: true },
    { geo: leg(0.78, 0.22, 0.42), at: [0.22, 0.78, 0], swing: 0 },
    { geo: leg(0.78, 0.22, 0.42), at: [-0.22, 0.78, 0], swing: 3.14 },
  ],
  drone: [
    { geo: merge([tube(0.34, 0.46, 0.26, BODY, [0, 0.04, 0], [0, 0, 0], 8), tube(0.2, 0.34, 0.16, BONE, [0, 0.24, 0], [0, 0, 0], 8), tube(0.3, 0.14, 0.16, PLATE, [0, -0.16, 0], [0, 0, 0], 8), box([1.7, 0.07, 0.12], PLATE, [0, 0.1, 0]), tube(0.05, 0.05, 0.4, PLATE, [0, -0.18, 0.32], [Math.PI / 2, 0, 0])]) },
    { geo: box([0.3, 0.14, 0.05], EYE, [0, 0.05, 0.45]), eye: true },
    { geo: merge([box([0.95, 0.03, 0.1], BONE, [0, 0, 0]), box([0.1, 0.03, 0.95], BONE, [0, 0, 0])]), at: [0.85, 0.2, 0], spin: 1 },
    { geo: merge([box([0.95, 0.03, 0.1], BONE, [0, 0, 0]), box([0.1, 0.03, 0.95], BONE, [0, 0, 0])]), at: [-0.85, 0.2, 0], spin: -1 },
  ],
  brute: [
    { geo: merge([box([1.7, 1.1, 1.1], BODY, [0, 2.05, 0]), box([1.85, 0.5, 1.2], BONE, [0, 2.45, 0.04]), box([1.1, 0.4, 0.8], PLATE, [0, 1.35, 0]), box([0.56, 0.5, 0.56], PLATE, [0, 3, 0.2]), box([0.64, 0.14, 0.64], BONE, [0, 3.28, 0.16]), box([0.6, 0.7, 0.7], '#e0603a', [1.2, 2.45, 0]), box([0.6, 0.7, 0.7], '#e0603a', [-1.2, 2.45, 0]), box([0.4, 0.44, 1.1], BODY, [1.22, 1.9, 0.35]), box([0.4, 0.44, 1.1], BODY, [-1.22, 1.9, 0.35]), ...[1.22, -1.22].flatMap((x) => [tube(0.17, 0.2, 1, PLATE, [x, 1.9, 1.2], [Math.PI / 2, 0, 0]), tube(0.23, 0.23, 0.16, BONE, [x, 1.9, 1.66], [Math.PI / 2, 0, 0])]), box([1, 0.8, 0.4], PLATE, [0, 2.2, -0.7])]) },
    { geo: merge([box([0.42, 0.13, 0.05], EYE, [0, 3.02, 0.49]), box([0.4, 0.3, 0.05], EYE, [0, 1.95, 0.56])]), eye: true },
    { geo: leg(1.3, 0.44, 0.8), at: [0.5, 1.3, 0], swing: 0 },
    { geo: leg(1.3, 0.44, 0.8), at: [-0.5, 1.3, 0], swing: 3.14 },
  ],
};

export function makeEnemy(type) {
  const root = new THREE.Group();
  const parts = blueprints[type].map((p) => {
    const m = new THREE.Mesh(p.geo, p.eye ? eyeMat : bodyMat);
    if (p.at) m.position.set(...p.at);
    root.add(m);
    return Object.assign(m, { info: p });
  });
  const blob = new THREE.Mesh(shadowGeo, shadowMat);
  return {
    root,
    blob,
    animate(t, stride, dt) {
      for (const m of parts) {
        if (m.info.swing !== undefined) m.rotation.x = Math.sin(t + m.info.swing) * stride;
        if (m.info.spin) m.rotation.y += m.info.spin * dt * 32;
      }
    },
    flash(on) {
      for (const m of parts) m.material = on ? flashMat : m.info.eye ? eyeMat : bodyMat;
    },
  };
}

const ghostMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false });
const turretBase = merge([
  tube(0.16, 0.22, 0.85, '#57505f', [0, 0.5, 0], [0, 0, 0], 8),
  tube(0.3, 0.34, 0.12, '#3f8f8a', [0, 0.95, 0], [0, 0, 0], 8),
  ...[0, 2.09, 4.19].map((a) => box([0.13, 0.12, 0.62], '#3f8f8a', [0, 0, 0.32], [0.32, 0, 0]).translate(0, 0.16, 0).rotateY(a)),
]);
const turretHead = merge([
  box([0.5, 0.4, 0.62], '#f4e6cc', [0, 0.2, -0.04]),
  box([0.56, 0.14, 0.5], '#3f8f8a', [0, 0.43, -0.06]),
  box([0.16, 0.3, 0.4], '#e8a13a', [0.33, 0.16, -0.08]),
  box([0.16, 0.3, 0.4], '#e8a13a', [-0.33, 0.16, -0.08]),
  ...[0.12, -0.12].flatMap((x) => [tube(0.045, 0.045, 0.62, BODY, [x, 0.2, 0.5], [Math.PI / 2, 0, 0], 8), tube(0.065, 0.065, 0.1, PLATE, [x, 0.2, 0.8], [Math.PI / 2, 0, 0], 8)]),
]);

/** A turret facing +Z. Its lamp shows its health; `ghost` is the see-through placement preview. */
export function makeTurret(ghost) {
  const root = new THREE.Group();
  const head = new THREE.Group();
  head.position.y = 1.02;
  head.add(new THREE.Mesh(turretHead, ghost ? ghostMat : bodyMat));
  root.add(new THREE.Mesh(turretBase, ghost ? ghostMat : bodyMat), head);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), ghost ? ghostMat : new THREE.MeshBasicMaterial({ color: '#7dffc4' }));
  lamp.position.set(0, 0.56, -0.06);
  head.add(lamp);
  if (!ghost) {
    const blob = new THREE.Mesh(shadowGeo, shadowMat);
    blob.scale.setScalar(0.75);
    blob.position.y = 0.03;
    root.add(blob);
  }
  return { root, head, lamp, tint: (ok) => ghostMat.color.set(ok ? '#7dffc4' : '#ff2e63') };
}

const METAL = '#3b3a45';
const GRIP = '#25222b';
const PAINT = '#e0603a';
const guns = [
  [box([0.075, 0.1, 0.42], METAL, [0, 0, 0]), box([0.082, 0.05, 0.34], PAINT, [0, 0.045, -0.02]), box([0.058, 0.07, 0.24], BONE, [0, 0.005, -0.32]), tube(0.015, 0.015, 0.24, GRIP, [0, 0.012, -0.52], [Math.PI / 2, 0, 0]), tube(0.026, 0.026, 0.08, METAL, [0, 0.012, -0.64], [Math.PI / 2, 0, 0]), box([0.05, 0.17, 0.07], GRIP, [0, -0.12, -0.08], [0.18, 0, 0]), box([0.05, 0.13, 0.06], GRIP, [0, -0.1, 0.13], [-0.3, 0, 0]), box([0.05, 0.09, 0.2], GRIP, [0, -0.01, 0.29]), box([0.007, 0.03, 0.01], METAL, [0, 0.08, -0.4]), box([0.008, 0.024, 0.014], METAL, [0.018, 0.08, 0.08]), box([0.008, 0.024, 0.014], METAL, [-0.018, 0.08, 0.08])],
  [box([0.095, 0.11, 0.36], METAL, [0, 0, 0.02]), box([0.1, 0.045, 0.3], '#e8a13a', [0, 0.05, 0.02]), tube(0.027, 0.027, 0.52, GRIP, [0.027, 0.025, -0.4], [Math.PI / 2, 0, 0]), tube(0.027, 0.027, 0.52, GRIP, [-0.027, 0.025, -0.4], [Math.PI / 2, 0, 0]), box([0.1, 0.07, 0.2], BONE, [0, -0.03, -0.34]), box([0.05, 0.14, 0.06], GRIP, [0, -0.1, 0.13], [-0.3, 0, 0]), box([0.055, 0.1, 0.22], '#8c3b28', [0, -0.02, 0.29]), box([0.014, 0.03, 0.014], PAINT, [0, 0.07, -0.63])],
  // longshot: long barrel and a scope
  [box([0.07, 0.09, 0.46], METAL, [0, 0, 0]), box([0.076, 0.04, 0.36], '#4f9a94', [0, 0.035, 0.02]), tube(0.016, 0.018, 0.62, GRIP, [0, 0.012, -0.5], [Math.PI / 2, 0, 0]), tube(0.03, 0.03, 0.1, METAL, [0, 0.012, -0.8], [Math.PI / 2, 0, 0]), tube(0.026, 0.026, 0.24, GRIP, [0, 0.105, 0], [Math.PI / 2, 0, 0]), tube(0.034, 0.028, 0.06, METAL, [0, 0.105, -0.13], [Math.PI / 2, 0, 0]), box([0.02, 0.04, 0.03], METAL, [0, 0.07, 0.04]), box([0.045, 0.12, 0.07], GRIP, [0, -0.09, -0.06]), box([0.05, 0.13, 0.06], GRIP, [0, -0.1, 0.13], [-0.3, 0, 0]), box([0.055, 0.1, 0.2], BONE, [0, -0.02, 0.3])],
  // shredder: three barrels and a drum
  [box([0.11, 0.12, 0.36], METAL, [0, 0, 0.02]), box([0.116, 0.05, 0.28], '#d63a5c', [0, 0.05, 0.02]), ...[0, 2.1, 4.2].map((a) => tube(0.016, 0.016, 0.44, GRIP, [Math.sin(a) * 0.03, 0.01 + Math.cos(a) * 0.03, -0.38], [Math.PI / 2, 0, 0])), tube(0.055, 0.055, 0.04, BONE, [0, 0.01, -0.5], [Math.PI / 2, 0, 0]), tube(0.09, 0.09, 0.1, PLATE, [0, -0.12, -0.05], [Math.PI / 2, 0, 0], 14), box([0.05, 0.13, 0.06], GRIP, [0, -0.1, 0.15], [-0.3, 0, 0]), box([0.06, 0.1, 0.18], GRIP, [0, -0.01, 0.29])],
  // thumper: fat barrel and a revolving magazine
  [box([0.09, 0.09, 0.3], METAL, [0, 0, 0.06]), tube(0.09, 0.09, 0.17, '#e8a13a', [0, -0.005, -0.12], [Math.PI / 2, 0, 0], 8), tube(0.05, 0.05, 0.34, METAL, [0, 0.02, -0.36], [Math.PI / 2, 0, 0], 12), tube(0.062, 0.062, 0.06, BONE, [0, 0.02, -0.54], [Math.PI / 2, 0, 0], 12), box([0.05, 0.13, 0.06], GRIP, [0, -0.1, 0.14], [-0.3, 0, 0]), box([0.06, 0.1, 0.2], '#8c3b28', [0, -0.02, 0.29]), box([0.014, 0.05, 0.014], PAINT, [0, 0.1, -0.52])],
];
/** Weapon shapes without hands, for the workshop's shelves. */
export const gunShape = (i) => merge(guns[i]);
const arms = () => [
  tube(0.045, 0.06, 0.42, '#4f9a94', [0.035, -0.18, 0.33], [1.2, 0, 0], 8),
  box([0.075, 0.09, 0.1], GRIP, [0.008, -0.1, 0.13]),
  tube(0.042, 0.058, 0.5, '#4f9a94', [-0.13, -0.17, -0.08], [1.05, 0, -0.35], 8),
  box([0.09, 0.07, 0.12], GRIP, [-0.015, -0.055, -0.29]),
];

/** First-person weapon, drawn in its own scene so it never pokes through walls. */
export function makeViewmodel() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.01, 5);
  scene.add(new THREE.HemisphereLight('#cfe6ea', '#a8653f', 2.2));
  const sun = new THREE.DirectionalLight('#ffdcae', 2.6);
  sun.position.set(-1, 1.5, 0.6);
  scene.add(sun);
  const holder = new THREE.Group();
  scene.add(holder);
  const meshes = guns.map((g) => {
    const m = new THREE.Mesh(merge([...g, ...arms()]), bodyMat);
    holder.add(m);
    return m;
  });
  const flash = new THREE.Mesh(
    merge([0, 1, 2].map((i) => new THREE.PlaneGeometry(0.3 - i * 0.05, 0.06).rotateZ((i * Math.PI) / 3))),
    new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  flash.position.set(0, 0.015, -0.7);
  holder.add(flash);
  // how far forward each gun's barrel ends
  const muzzles = [-0.7, -0.7, -0.88, -0.63, -0.6];
  return { scene, camera, holder, meshes, flash, muzzles };
}
