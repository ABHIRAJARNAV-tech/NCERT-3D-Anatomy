// Procedural Biomechanical Animations on Real Static Z-Anatomy GLB Meshes
// Builds a temporary lossless anatomical pivot rig computed directly from the
// loaded bone world bounding boxes (Hip, Knee, Ankle, Shoulder, Elbow, Wrist,
// Spine, Neck/Atlas, Ribcage & Sternum).
import * as THREE from 'three';
import { getMeshRegistry } from './loadModel.js';
import { isSkullPart } from '../data/ncert.js';
import { setSkullExplode, getSkullExplode, clearSkullRestCache } from './skullColors.js';

export const ANIMATION_LIST = [
  { id: 'walk', label: 'Walk', icon: '🚶', desc: 'Opposite arm & leg swing, knee flexion, pelvis bob & twist' },
  { id: 'run', label: 'Run', icon: '🏃', desc: 'Faster stride, forward trunk lean, high knee lift & elbow pump' },
  { id: 'wave', label: 'Hand Wave', icon: '👋', desc: 'Shoulder abduction (ball & socket) + elbow hinge wave' },
  { id: 'squat', label: 'Squat', icon: '🏋️', desc: 'Hip & knee flexion, ankle dorsiflexion, arm balance raise' },
  { id: 'jumpjack', label: 'Jumping Jack', icon: '⭐', desc: 'Symmetric arm & leg abduction with hop' },
  { id: 'breathe', label: 'Breathing', icon: '🫁', desc: 'Bucket-handle rib expansion & pump-handle sternum rise' },
  { id: 'head', label: 'Head Nod / Turn', icon: '🗣️', desc: 'Atlanto-occipital "Yes" nod & Atlas–Axis "No" pivot joint' },
  { id: 'kick', label: 'Leg Kick', icon: '🦵', desc: 'Right hip flexion & knee hinge extension kick' }
];

let rig = null;
let activeAnim = null;
let playing = false;
let speed = 1.0;
let simTime = 0;
let lastFrameTs = 0;
let rafId = null;
let boundViewer = null;
const listeners = new Set();

function emit() {
  const s = getAnimationState();
  listeners.forEach(cb => cb(s));
}

export function subscribeAnimation(cb) {
  listeners.add(cb);
  cb(getAnimationState());
  return () => listeners.delete(cb);
}

export function getAnimationState() {
  return {
    activeAnim,
    playing,
    speed
  };
}

function getBox(id) {
  const node = getMeshRegistry().get(id);
  if (!node) return null;
  node.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(node);
  return b.isEmpty() ? null : b;
}

function getCenter(id) {
  const b = getBox(id);
  return b ? b.getCenter(new THREE.Vector3()) : null;
}

function classifyBone(partId) {
  const side = partId.endsWith('.l') ? 'l' : partId.endsWith('.r') ? 'r' : null;

  if (side) {
    if (/^(Talus|Calcaneus|Navicular bone|Cuboid bone|Medial cuneiform bone|Intermediate cuneiform bone|Lateral cuneiform bone|Sesamoid bones of foot)\.[lr]$/.test(partId)) {
      return `ankle_${side}`;
    }
    if (/metatarsal bone\.[lr]$/.test(partId) || /phalanx of .+ finger of foot\.[lr]$/.test(partId)) {
      return `ankle_${side}`;
    }
    if (/^(Tibia|Fibula|Patella)\.[lr]$/.test(partId)) {
      return `knee_${side}`;
    }
    if (/^Femur\.[lr]$/.test(partId)) {
      return `hip_${side}`;
    }
    if (/^(Scaphoid|Lunate|Triquetrum|Pisiform|Trapezium|Trapezoid|Capitate|Hamate) bone\.[lr]$/.test(partId)) {
      return `wrist_${side}`;
    }
    if (/metacarpal bone\.[lr]$/.test(partId) || /phalanx of .+ finger of hand\.[lr]$/.test(partId)) {
      return `wrist_${side}`;
    }
    if (/^(Radius|Ulna)\.[lr]$/.test(partId)) {
      return `elbow_${side}`;
    }
    if (/^Humerus\.[lr]$/.test(partId)) {
      return `shoulder_${side}`;
    }
    if (/^(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth) rib\.[lr]$/.test(partId) || /^Costal cartilage of .+ rib\.[lr]$/.test(partId)) {
      return `rib_${side}`;
    }
    if (/^(Clavicle|Scapula)\.[lr]$/.test(partId)) {
      return 'spine';
    }
    if (/^Hip bone\.[lr]$/.test(partId)) {
      return 'root';
    }
  }

  if (isSkullPart(partId) || /^(Thyroid cartilage|Cricoid cartilage|Arytenoid cartilage|Corniculate cartilage|Atlas \(C1\)|Axis \(C2\))/.test(partId)) {
    return 'neck';
  }
  if (/^(Manubrium of sternum|Body of sternum|Xiphoid process)$/.test(partId)) {
    return 'sternum';
  }
  if (/^Vertebra (C[3-7]|T\d+|L[1-5])$/.test(partId)) {
    return 'spine';
  }
  if (partId === 'Sacrum' || partId === 'Coccyx') {
    return 'root';
  }
  return null;
}

function makePivot(worldPos, parent) {
  const g = new THREE.Group();
  g.position.copy(worldPos);
  parent.add(g);
  g.updateMatrixWorld(true);
  return g;
}

function buildRig(viewer) {
  if (rig) return rig;
  if (!viewer?.scene) return null;

  // Ensure skull is assembled before binding meshes to the neck pivot
  if (getSkullExplode() > 0) {
    setSkullExplode(0, viewer);
  }

  viewer.scene.updateMatrixWorld(true);

  // Measure real anatomical joint positions directly from Z-Anatomy bone bboxes
  const femurL = getBox('Femur.l');
  const femurR = getBox('Femur.r');
  const tibiaL = getBox('Tibia.l');
  const tibiaR = getBox('Tibia.r');
  const talusL = getBox('Talus.l');
  const talusR = getBox('Talus.r');
  const humerusL = getBox('Humerus.l');
  const humerusR = getBox('Humerus.r');
  const radiusL = getBox('Radius.l');
  const radiusR = getBox('Radius.r');
  const scaphL = getBox('Scaphoid bone.l');
  const scaphR = getBox('Scaphoid bone.r');
  const sacrum = getBox('Sacrum');
  const l5 = getBox('Vertebra L5');
  const atlas = getBox('Atlas (C1)');
  const sternum = getCenter('Body of sternum');
  const t6 = getCenter('Vertebra T6');

  if (!femurL || !femurR || !humerusL || !humerusR || !sacrum) {
    return null;
  }

  const hLC = humerusL.getCenter(new THREE.Vector3());
  const hRC = humerusR.getCenter(new THREE.Vector3());
  const leftSign = hLC.x >= hRC.x ? 1 : -1;
  const frontSign = (sternum && t6 && sternum.z < t6.z) ? -1 : 1;

  // Root at pelvis center
  const rootPos = sacrum.getCenter(new THREE.Vector3());
  rootPos.y = (femurL.max.y + femurR.max.y) * 0.5 + 0.04;

  // Spine pivot at L5/Sacrum junction
  const spinePos = l5
    ? new THREE.Vector3(l5.getCenter(new THREE.Vector3()).x, l5.min.y, l5.getCenter(new THREE.Vector3()).z)
    : rootPos.clone().add(new THREE.Vector3(0, 0.09, 0));

  // Neck pivot at Atlas (C1)
  const neckPos = atlas
    ? atlas.getCenter(new THREE.Vector3())
    : new THREE.Vector3(spinePos.x, Math.max(humerusL.max.y, humerusR.max.y) + 0.14, spinePos.z);

  // Hip joint centers (top-medial portion of femur bbox = femoral head in acetabulum)
  const hipPos = (box, sideSign) => {
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    return new THREE.Vector3(c.x - sideSign * size.x * 0.25, box.max.y - size.y * 0.06, c.z);
  };
  const kneePos = (fBox, tBox) => {
    const fc = fBox.getCenter(new THREE.Vector3());
    const tc = tBox ? tBox.getCenter(new THREE.Vector3()) : fc;
    return new THREE.Vector3((fc.x + tc.x) * 0.5, tBox ? tBox.max.y - 0.01 : fBox.min.y, (fc.z + tc.z) * 0.5);
  };
  const anklePos = (tBox, taBox) => {
    const c = taBox ? taBox.getCenter(new THREE.Vector3()) : tBox.getCenter(new THREE.Vector3());
    return new THREE.Vector3(c.x, taBox ? taBox.max.y - 0.01 : tBox.min.y, c.z);
  };

  // Shoulder joint centers (top-medial edge of humerus = humeral head in glenoid cavity)
  const shoulderPos = (box, sideSign) => {
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    return new THREE.Vector3(c.x - sideSign * size.x * 0.16, box.max.y - size.y * 0.09, c.z);
  };
  const elbowPos = (hBox, rBox) => {
    const hc = hBox.getCenter(new THREE.Vector3());
    return new THREE.Vector3(hc.x, rBox ? (hBox.min.y + rBox.max.y) * 0.5 : hBox.min.y, hc.z);
  };
  const wristPos = (rBox, sBox) => {
    const c = sBox ? sBox.getCenter(new THREE.Vector3()) : rBox.getCenter(new THREE.Vector3());
    return new THREE.Vector3(c.x, sBox ? sBox.max.y : rBox.min.y, c.z);
  };

  const ribCenterY = sternum ? sternum.y : (neckPos.y + spinePos.y) * 0.58;
  const ribZ = t6 ? t6.z : spinePos.z;
  const ribLPos = new THREE.Vector3(spinePos.x + leftSign * 0.025, ribCenterY, ribZ);
  const ribRPos = new THREE.Vector3(spinePos.x - leftSign * 0.025, ribCenterY, ribZ);

  const rootHolder = new THREE.Group();
  rootHolder.name = '__ncertAnimRig';
  viewer.scene.add(rootHolder);
  rootHolder.updateMatrixWorld(true);

  const root = makePivot(rootPos, rootHolder);
  const spine = makePivot(spinePos.clone().sub(rootPos), root);
  const neck = makePivot(neckPos.clone().sub(spinePos), spine);
  const ribL = makePivot(ribLPos.clone().sub(spinePos), spine);
  const ribR = makePivot(ribRPos.clone().sub(spinePos), spine);
  const sternumPivot = makePivot(
    (sternum || spinePos.clone().add(new THREE.Vector3(0, 0.3, frontSign * 0.12))).clone().sub(spinePos),
    spine
  );

  const sLPos = shoulderPos(humerusL, leftSign);
  const sRPos = shoulderPos(humerusR, -leftSign);
  const eLPos = elbowPos(humerusL, radiusL);
  const eRPos = elbowPos(humerusR, radiusR);
  const wLPos = radiusL ? wristPos(radiusL, scaphL) : eLPos.clone().add(new THREE.Vector3(0, -0.25, 0));
  const wRPos = radiusR ? wristPos(radiusR, scaphR) : eRPos.clone().add(new THREE.Vector3(0, -0.25, 0));

  const shoulderL = makePivot(sLPos.clone().sub(spinePos), spine);
  const elbowL = makePivot(eLPos.clone().sub(sLPos), shoulderL);
  const wristL = makePivot(wLPos.clone().sub(eLPos), elbowL);

  const shoulderR = makePivot(sRPos.clone().sub(spinePos), spine);
  const elbowR = makePivot(eRPos.clone().sub(sRPos), shoulderR);
  const wristR = makePivot(wRPos.clone().sub(eRPos), elbowR);

  const hLPos = hipPos(femurL, leftSign);
  const hRPos = hipPos(femurR, -leftSign);
  const kLPos = kneePos(femurL, tibiaL);
  const kRPos = kneePos(femurR, tibiaR);
  const aLPos = tibiaL ? anklePos(tibiaL, talusL) : kLPos.clone().add(new THREE.Vector3(0, -0.4, 0));
  const aRPos = tibiaR ? anklePos(tibiaR, talusR) : kRPos.clone().add(new THREE.Vector3(0, -0.4, 0));

  const hipL = makePivot(hLPos.clone().sub(rootPos), root);
  const kneeL = makePivot(kLPos.clone().sub(hLPos), hipL);
  const ankleL = makePivot(aLPos.clone().sub(kLPos), kneeL);

  const hipR = makePivot(hRPos.clone().sub(rootPos), root);
  const kneeR = makePivot(kRPos.clone().sub(hRPos), hipR);
  const ankleR = makePivot(aRPos.clone().sub(kRPos), kneeR);

  const pivots = {
    root, spine, neck, rib_l: ribL, rib_r: ribR, sternum: sternumPivot,
    shoulder_l: shoulderL, elbow_l: elbowL, wrist_l: wristL,
    shoulder_r: shoulderR, elbow_r: elbowR, wrist_r: wristR,
    hip_l: hipL, knee_l: kneeL, ankle_l: ankleL,
    hip_r: hipR, knee_r: kneeR, ankle_r: ankleR
  };

  // Reparent real skeletal meshes into pivots while preserving exact world transforms
  const saved = [];
  getMeshRegistry().forEach((node, partId) => {
    const slot = classifyBone(partId);
    if (!slot || !pivots[slot] || !node.parent) return;

    saved.push({
      node,
      parent: node.parent,
      position: node.position.clone(),
      quaternion: node.quaternion.clone(),
      scale: node.scale.clone()
    });
    pivots[slot].attach(node);
  });

  // Record base local positions of pivots for additive motion offsets
  const restRootY = root.position.y;
  const restSternumPos = sternumPivot.position.clone();

  rig = {
    holder: rootHolder,
    pivots,
    saved,
    leftSign,
    frontSign,
    restRootY,
    restSternumPos,
    // Vector-derived exact biomechanical rotation axes:
    // +angle around swingFwdAxis rotates a hanging limb FORWARD (toward front)
    swingFwdAxis: new THREE.Vector3(-frontSign, 0, 0),
    // +angle around pitchFwdAxis pitches an upright head/torso FORWARD (chin down)
    pitchFwdAxis: new THREE.Vector3(frontSign, 0, 0),
    // +angle around abductLeftAxis lifts LEFT limb OUT to the left
    abductLeftAxis: new THREE.Vector3(0, 0, leftSign),
    // +angle around abductRightAxis lifts RIGHT limb OUT to the right
    abductRightAxis: new THREE.Vector3(0, 0, -leftSign),
    yawAxis: new THREE.Vector3(0, 1, 0)
  };
  return rig;
}

function resetPivots(r) {
  Object.values(r.pivots).forEach(p => p.quaternion.identity());
  r.pivots.root.position.y = r.restRootY;
  r.pivots.sternum.position.copy(r.restSternumPos);
}

const _q = new THREE.Quaternion();
function rot(pivot, axis, angle) {
  _q.setFromAxisAngle(axis, angle);
  pivot.quaternion.multiply(_q);
}

function applyPose(r, animId, t) {
  resetPivots(r);
  const { pivots: p, swingFwdAxis: sf, pitchFwdAxis: pf, abductLeftAxis: abL, abductRightAxis: abR, yawAxis: yw } = r;

  if (animId === 'walk') {
    const w = t * 5.0;
    const s = Math.sin(w);
    const c = Math.cos(w);

    // Opposite hip swing
    const lHip = s * 0.44;
    const rHip = -s * 0.44;
    rot(p.hip_l, sf, lHip);
    rot(p.hip_r, sf, rHip);

    // Knee bends backward (-) on swing recovery phase
    const lKnee = -Math.max(0, c * 0.65 + 0.14);
    const rKnee = -Math.max(0, -c * 0.65 + 0.14);
    rot(p.knee_l, sf, lKnee);
    rot(p.knee_r, sf, rKnee);

    // Ankle dorsiflexion / plantarflexion
    rot(p.ankle_l, sf, Math.sin(w - 0.5) * 0.22);
    rot(p.ankle_r, sf, Math.sin(w + Math.PI - 0.5) * 0.22);

    // Counter-swinging arms + slight forward elbow flexion
    rot(p.shoulder_l, sf, -s * 0.46);
    rot(p.shoulder_r, sf, s * 0.46);
    rot(p.elbow_l, sf, 0.25 + Math.max(0, -s) * 0.35);
    rot(p.elbow_r, sf, 0.25 + Math.max(0, s) * 0.35);

    // Subtle pelvis bounce, trunk twist & gentle head counter-stabilization
    p.root.position.y = r.restRootY + Math.abs(s) * 0.032 - 0.012;
    rot(p.root, yw, s * 0.08);
    rot(p.spine, yw, -s * 0.14);
    rot(p.neck, yw, s * 0.06);
  } else if (animId === 'run') {
    const w = t * 8.5;
    const s = Math.sin(w);
    const c = Math.cos(w);

    rot(p.spine, pf, 0.18);
    rot(p.neck, pf, -0.14);

    rot(p.hip_l, sf, s * 0.78 + 0.12);
    rot(p.hip_r, sf, -s * 0.78 + 0.12);
    rot(p.knee_l, sf, -(0.28 + Math.max(0, c) * 1.15));
    rot(p.knee_r, sf, -(0.28 + Math.max(0, -c) * 1.15));
    rot(p.ankle_l, sf, Math.sin(w - 0.4) * 0.3);
    rot(p.ankle_r, sf, Math.sin(w + Math.PI - 0.4) * 0.3);

    // Pumping elbows bent near ~90°
    rot(p.shoulder_l, sf, -s * 0.85);
    rot(p.shoulder_r, sf, s * 0.85);
    rot(p.elbow_l, sf, 1.35 + Math.max(0, -s) * 0.25);
    rot(p.elbow_r, sf, 1.35 + Math.max(0, s) * 0.25);

    p.root.position.y = r.restRootY + Math.abs(s) * 0.075 - 0.025;
    rot(p.root, yw, s * 0.11);
    rot(p.spine, yw, -s * 0.2);
  } else if (animId === 'wave') {
    const w = t * 5.6;
    // Raise right arm outward & upward, wave forearm side to side
    rot(p.shoulder_r, abR, 2.05);
    rot(p.elbow_r, abR, 0.75 + Math.sin(w) * 0.45);
    rot(p.wrist_r, abR, Math.sin(w - 0.3) * 0.25);
    // Gentle relaxed left arm & slight head tilt
    rot(p.shoulder_l, abL, 0.12);
    rot(p.elbow_l, sf, 0.15);
    rot(p.neck, yw, 0.12 * Math.sin(t * 1.6));
  } else if (animId === 'squat') {
    const depth = (Math.sin(t * 2.2 - Math.PI / 2) + 1) * 0.5; // 0..1 smooth
    rot(p.hip_l, sf, depth * 1.12);
    rot(p.hip_r, sf, depth * 1.12);
    rot(p.knee_l, sf, -depth * 1.25);
    rot(p.knee_r, sf, -depth * 1.25);
    rot(p.ankle_l, sf, depth * 0.35);
    rot(p.ankle_r, sf, depth * 0.35);
    rot(p.spine, pf, depth * 0.35);
    rot(p.neck, pf, -depth * 0.28);
    // Arms raise forward for balance
    rot(p.shoulder_l, sf, depth * 1.45);
    rot(p.shoulder_r, sf, depth * 1.45);
    p.root.position.y = r.restRootY - depth * 0.28;
  } else if (animId === 'jumpjack') {
    const k = (Math.sin(t * 4.8 - Math.PI / 2) + 1) * 0.5;
    rot(p.shoulder_l, abL, 0.1 + k * 2.65);
    rot(p.shoulder_r, abR, 0.1 + k * 2.65);
    rot(p.elbow_l, sf, 0.12);
    rot(p.elbow_r, sf, 0.12);
    rot(p.hip_l, abL, k * 0.42);
    rot(p.hip_r, abR, k * 0.42);
    rot(p.knee_l, sf, -k * 0.08);
    rot(p.knee_r, sf, -k * 0.08);
    p.root.position.y = r.restRootY + Math.sin(k * Math.PI) * 0.09;
  } else if (animId === 'breathe') {
    const inhale = (Math.sin(t * 1.9 - Math.PI / 2) + 1) * 0.5;
    // Bucket-handle bilateral rib elevation + outward swing
    rot(p.rib_l, abL, inhale * 0.095);
    rot(p.rib_r, abR, inhale * 0.095);
    rot(p.rib_l, pf, -inhale * 0.07);
    rot(p.rib_r, pf, -inhale * 0.07);
    // Pump-handle sternum lift & forward shift
    p.sternum.position.set(
      r.restSternumPos.x,
      r.restSternumPos.y + inhale * 0.022,
      r.restSternumPos.z + r.frontSign * inhale * 0.028
    );
    // Subtle shoulder rise on deep inhale
    rot(p.shoulder_l, abL, inhale * 0.045);
    rot(p.shoulder_r, abR, inhale * 0.045);
  } else if (animId === 'head') {
    const phase = t % 6.0;
    if (phase < 3.0) {
      // "Yes" nod (Atlanto-occipital condyloid joint)
      rot(p.neck, pf, Math.sin(phase * Math.PI * 1.33) * 0.36);
    } else {
      // "No" rotation (Atlas–Axis pivot joint!)
      rot(p.neck, yw, Math.sin((phase - 3.0) * Math.PI * 1.33) * 0.58);
    }
  } else if (animId === 'kick') {
    const cycle = (Math.sin(t * 3.0 - Math.PI / 2) + 1) * 0.5;
    const snap = Math.pow(cycle, 1.35);
    rot(p.hip_r, sf, snap * 1.05);
    rot(p.knee_r, sf, -(1 - snap) * 0.72 * cycle);
    rot(p.ankle_r, sf, -snap * 0.25);
    // Counter-balance left leg & arms
    rot(p.hip_l, sf, -snap * 0.12);
    rot(p.spine, pf, -snap * 0.12);
    rot(p.shoulder_l, sf, snap * 0.55);
    rot(p.shoulder_r, sf, -snap * 0.35);
    rot(p.elbow_l, sf, 0.35);
    rot(p.elbow_r, sf, 0.35);
  }
}

function tick(ts) {
  if (!playing || !activeAnim || !rig || !boundViewer) {
    rafId = null;
    return;
  }
  const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
  lastFrameTs = ts;
  simTime += dt * speed;
  applyPose(rig, activeAnim, simTime);
  boundViewer.render();
  rafId = requestAnimationFrame(tick);
}

export function startAnimation(animId, viewer) {
  boundViewer = viewer;
  if (!viewer) return false;
  const r = buildRig(viewer);
  if (!r) return false;

  if (activeAnim !== animId) {
    simTime = 0;
  }
  activeAnim = animId;
  playing = true;
  lastFrameTs = 0;
  applyPose(r, activeAnim, simTime);
  viewer.render();

  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);
  emit();
  return true;
}

export function toggleAnimationPlay(viewer) {
  if (!activeAnim) return;
  boundViewer = viewer || boundViewer;
  playing = !playing;
  if (playing) {
    lastFrameTs = 0;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  } else if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  emit();
}

export function setAnimationSpeed(nextSpeed) {
  speed = THREE.MathUtils.clamp(Number(nextSpeed) || 1, 0.25, 2.5);
  emit();
}

export function stopAndResetAnimation(viewer) {
  playing = false;
  activeAnim = null;
  simTime = 0;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (rig) {
    const activeScene = viewer?.scene || boundViewer?.scene;
    activeScene?.updateMatrixWorld(true);
    rig.saved.forEach(item => {
      item.parent.attach(item.node);
      item.node.position.copy(item.position);
      item.node.quaternion.copy(item.quaternion);
      item.node.scale.copy(item.scale);
    });
    rig.holder.parent?.remove(rig.holder);
    rig = null;
    clearSkullRestCache();
  }
  (viewer || boundViewer)?.render();
  emit();
}
