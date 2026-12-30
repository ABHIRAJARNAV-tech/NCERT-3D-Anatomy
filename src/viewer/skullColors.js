// Real-mesh Color-Coded Skull toggling, smooth framing & explosion directly
// on the genuine Z-Anatomy / BodyParts3D skeletal.glb geometry.
import * as THREE from 'three';
import { getMeshRegistry, ownMeshesOf } from './loadModel.js';
import { getSkullGroupForPart, isSkullPart } from '../data/ncert.js';

let colorMode = false;
let explodeAmount = 0;

// Store original rest world positions (local to parent) for lossless explode/reassemble
const restPositions = new Map();
const skullCentroid = new THREE.Vector3();
let centroidReady = false;

export function isSkullColorMode() {
  return colorMode;
}

export function getSkullExplode() {
  return explodeAmount;
}

function ensureSkullRestData() {
  const registry = getMeshRegistry();
  const box = new THREE.Box3();
  let found = 0;

  registry.forEach((node, partId) => {
    if (!isSkullPart(partId)) return;
    if (!restPositions.has(partId)) {
      restPositions.set(partId, node.position.clone());
    }
    const worldBox = new THREE.Box3().setFromObject(node);
    if (!worldBox.isEmpty()) {
      box.union(worldBox);
      found++;
    }
  });

  if (found > 0 && !centroidReady) {
    box.getCenter(skullCentroid);
    centroidReady = true;
  }
  return box;
}

export function applySkullColorsToMeshes(viewer) {
  const registry = getMeshRegistry();
  registry.forEach((node, partId) => {
    const group = getSkullGroupForPart(partId);
    if (!group) return;

    const meshes = ownMeshesOf(partId);
    meshes.forEach(mesh => {
      if (colorMode) {
        // Clone base material cleanly so toggling back restores exact original GLB material
        if (!mesh.userData.__ncertOrigBase) {
          mesh.userData.__ncertOrigBase = mesh.userData.baseMaterial || mesh.material;
        }
        const orig = mesh.userData.__ncertOrigBase;
        const cloneMat = m => {
          const c = m.clone();
          c.color = new THREE.Color(group.color);
          if ('roughness' in c) c.roughness = 0.58;
          if ('metalness' in c) c.metalness = 0.04;
          c.needsUpdate = true;
          return c;
        };
        const colored = Array.isArray(orig) ? orig.map(cloneMat) : cloneMat(orig);
        mesh.userData.baseMaterial = colored;
        mesh.material = colored;
        mesh.userData.ownsMaterial = false;
      } else if (mesh.userData.__ncertOrigBase) {
        const prev = mesh.userData.baseMaterial;
        const orig = mesh.userData.__ncertOrigBase;
        mesh.userData.baseMaterial = orig;
        mesh.material = orig;
        mesh.userData.ownsMaterial = false;
        delete mesh.userData.__ncertOrigBase;
        if (prev && prev !== orig) {
          (Array.isArray(prev) ? prev : [prev]).forEach(m => m.dispose());
        }
      }
    });
  });
  viewer?.render();
}

export function setSkullColorMode(on, viewer, focus = false) {
  colorMode = !!on;
  applySkullColorsToMeshes(viewer);
  if (!colorMode && explodeAmount > 0) {
    setSkullExplode(0, viewer);
  }
  if (focus && viewer) {
    focusSkull(viewer);
  }
}

export function setSkullExplode(amount, viewer) {
  explodeAmount = THREE.MathUtils.clamp(amount, 0, 1);
  ensureSkullRestData();
  const registry = getMeshRegistry();

  registry.forEach((node, partId) => {
    if (!isSkullPart(partId)) return;
    const rest = restPositions.get(partId);
    if (!rest) return;

    if (explodeAmount <= 0.001) {
      node.position.copy(rest);
      return;
    }

    // Compute radial direction away from skull center in local space
    const partBox = new THREE.Box3().setFromObject(node);
    const partCenter = partBox.getCenter(new THREE.Vector3());
    // Undo any previous offset first so direction is stable
    node.position.copy(rest);
    node.updateMatrixWorld(true);
    const trueBox = new THREE.Box3().setFromObject(node);
    const trueCenter = trueBox.getCenter(new THREE.Vector3());

    let dir = trueCenter.clone().sub(skullCentroid);
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();

    // Give paired/key bones crisp textbook exploded separation (~14 cm at 100%)
    let mag = 0.14 * explodeAmount;
    if (partId === 'Mandible') { dir.set(0, -0.65, 0.72).normalize(); mag = 0.095 * explodeAmount; }
    else if (partId === 'Frontal bone') { dir.set(0, 0.55, 0.85).normalize(); mag = 0.15 * explodeAmount; }
    else if (partId === 'Occipital bone') { dir.set(0, 0.15, -1).normalize(); mag = 0.15 * explodeAmount; }
    else if (partId === 'Hyoid bone') { dir.set(0, -1, 0.25).normalize(); mag = 0.18 * explodeAmount; }
    else if (partId === 'Sphenoid bone') { dir.set(0, -0.05, 0.15).normalize(); mag = 0.05 * explodeAmount; }
    else if (/^(Malleus|Incus|Stapes)/.test(partId)) {
      dir.set(partId.endsWith('.l') ? 1 : -1, -0.1, 0.1).normalize();
      mag = 0.11 * explodeAmount;
    }

    // Convert world displacement into parent local frame cleanly
    if (node.parent) {
      const worldTarget = trueCenter.clone().addScaledVector(dir, mag);
      const localA = node.parent.worldToLocal(trueCenter.clone());
      const localB = node.parent.worldToLocal(worldTarget);
      node.position.copy(rest).add(localB.sub(localA));
    } else {
      node.position.copy(rest).addScaledVector(dir, mag);
    }
    void partCenter;
  });

  viewer?.render();
}

export function focusSkull(viewer) {
  if (!viewer) return;
  const box = ensureSkullRestData();
  if (box.isEmpty()) return;

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const dist = Math.max(0.45, maxDim * 2.15);

  const { camera, controls } = viewer;
  const startPos = camera.position.clone();
  const startTarget = controls.target.clone();
  // Frame from flattering anterior 3/4 view matching Netter skull plate
  const targetPos = center.clone().add(new THREE.Vector3(0.22, 0.08, 1).normalize().multiplyScalar(dist));

  const startTime = performance.now();
  const duration = 520;
  function step(now) {
    const t = Math.min(1, (now - startTime) / duration);
    const e = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(startPos, targetPos, e);
    controls.target.lerpVectors(startTarget, center, e);
    controls.update();
    viewer.render();
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
