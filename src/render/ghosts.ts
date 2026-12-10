import * as THREE from 'three';
import type { EnemyId } from '../data';
import { blob, flat, lathe, limb, merge, paint } from './geometry';
import { PALETTE } from './palette';

/**
 * The enemies: ghosts from Indonesian folklore (hantu nusantara), built from
 * primitives, all facing +Z (toward the squad) with the origin at their feet.
 * Shared by the horde (ZombieView, small) and the bosses (BossView, giant).
 */

/** How a ghost moves: pocong hop, kuntilanak and banaspati float, tuyul and genderuwo walk on legs, babi ngepet gallops. */
export type GhostMotion = 'hop' | 'float' | 'run' | 'stomp' | 'flame' | 'gallop';

export interface GhostLook {
  motion: GhostMotion;
  /** Unlit, self-lit material (fire). */
  glow: boolean;
  /** Legs are separate instances that swing; hip height and half spacing (m, unscaled). */
  hipY: number;
  hipX: number;
  /** Standing height (m, unscaled), for bars and boss sizing. */
  height: number;
}

export const GHOST_LOOKS: Record<EnemyId, GhostLook> = {
  pocong: { motion: 'hop', glow: false, hipY: 0, hipX: 0, height: 1.88 },
  kuntilanak: { motion: 'float', glow: false, hipY: 0, hipX: 0, height: 1.95 },
  genderuwo: { motion: 'stomp', glow: false, hipY: 0.85, hipX: 0.24, height: 2.3 },
  tuyul: { motion: 'run', glow: false, hipY: 0.36, hipX: 0.1, height: 1.17 },
  banaspati: { motion: 'flame', glow: true, hipY: 0, hipX: 0, height: 2 },
  // Only ~0.95 m at the shoulder; counted taller so the long giant boar is not oversized.
  babi: { motion: 'gallop', glow: false, hipY: 0, hipX: 0, height: 1.3 },
};

/** Debris colors when one dies. */
export const GHOST_COLORS: Record<EnemyId, readonly number[]> = {
  pocong: [PALETTE.shroud, PALETTE.shroudTie, PALETTE.corpseFace],
  kuntilanak: [PALETTE.dress, PALETTE.hair, PALETTE.paleSkin],
  genderuwo: [PALETTE.fur, PALETTE.furDark, PALETTE.furFace],
  tuyul: [PALETTE.tuyulSkin, PALETTE.loincloth, PALETTE.tuyulSkin],
  banaspati: [PALETTE.flameOuter, PALETTE.flameInner, PALETTE.bone],
  babi: [PALETTE.boar, PALETTE.boarDark, PALETTE.boarSnout],
};

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Body without the swinging legs (those come from createGhostLeg). */
export function createGhostBody(id: EnemyId): THREE.BufferGeometry {
  switch (id) {
    case 'pocong':
      return pocong();
    case 'kuntilanak':
      return kuntilanak();
    case 'genderuwo':
      return genderuwo();
    case 'tuyul':
      return tuyul();
    case 'banaspati':
      return banaspati();
    case 'babi':
      return babi();
  }
}

/** One leg hanging from the hip at the origin, or null for legless ghosts. */
export function createGhostLeg(id: EnemyId): THREE.BufferGeometry | null {
  if (id === 'tuyul') {
    return merge(
      [
        paint(limb(v(0, 0, 0), v(0, -0.26, 0.02), 0.06, 5), PALETTE.tuyulSkin),
        paint(blob(0.06, 0.04, 0.09, 0, -0.33, 0.04, 6), PALETTE.tuyulSkin),
      ].map(flat),
    );
  }
  if (id === 'genderuwo') {
    return merge(
      [
        paint(limb(v(0, 0, 0), v(0, -0.62, 0.04), 0.14, 5), PALETTE.fur),
        paint(blob(0.13, 0.08, 0.2, 0, -0.78, 0.08, 6), PALETTE.furDark),
      ].map(flat),
    );
  }
  return null;
}

/** Body with its legs baked in (corpses, which do not animate). */
export function createGhostStatue(id: EnemyId): THREE.BufferGeometry {
  const look = GHOST_LOOKS[id];
  const parts = [createGhostBody(id)];
  for (const side of [-1, 1]) {
    const leg = createGhostLeg(id);
    if (!leg) break;
    leg.translate(side * look.hipX, look.hipY, 0);
    parts.push(leg);
  }
  return parts.length === 1 ? parts[0]! : merge(parts);
}

/** A corpse wrapped in a shroud, tied at the feet, neck and over the head; hops (its legs are bound). */
function pocong(): THREE.BufferGeometry {
  const parts = [
    paint(
      lathe([
        [0.08, 0],
        [0.2, 0.05],
        [0.25, 0.3],
        [0.27, 0.75],
        [0.25, 1.1],
        [0.2, 1.32],
        [0.1, 1.4],
      ], 8),
      PALETTE.shroud,
    ),
    paint(blob(0.17, 0.2, 0.17, 0, 1.56, 0, 7), PALETTE.shroud), // wrapped head
    paint(blob(0.11, 0.13, 0.05, 0, 1.55, 0.14, 7), PALETTE.corpseFace), // face in the opening
    paint(blob(0.035, 0.03, 0.02, -0.045, 1.58, 0.185, 4), PALETTE.socket), // sunken eyes
    paint(blob(0.035, 0.03, 0.02, 0.045, 1.58, 0.185, 4), PALETTE.socket),
    paint(blob(0.04, 0.015, 0.02, 0, 1.48, 0.18, 4), PALETTE.socket), // mouth
    paint(blob(0.13, 0.03, 0.13, 0, 1.4, 0, 6), PALETTE.shroudTie), // ties
    paint(blob(0.22, 0.03, 0.22, 0, 0.18, 0, 6), PALETTE.shroudTie),
    paint(blob(0.08, 0.03, 0.08, 0, 1.74, 0, 6), PALETTE.shroudTie),
    paint(lathe([[0.07, 1.74], [0.05, 1.8], [0.09, 1.86], [0.01, 1.88]], 8), PALETTE.shroud), // top knot
  ];
  return merge(parts.map(flat));
}

/** A long-haired woman in a white dress who floats, arms reaching out. */
function kuntilanak(): THREE.BufferGeometry {
  const parts = [
    paint(
      lathe([
        [0.3, 0.02],
        [0.33, 0.12],
        [0.26, 0.5],
        [0.2, 0.9],
        [0.17, 1.2],
        [0.14, 1.38],
        [0.07, 1.46],
      ], 8),
      PALETTE.dress,
    ),
    paint(blob(0.13, 0.16, 0.14, 0, 1.6, 0.02, 7), PALETTE.paleSkin), // head
    paint(blob(0.2, 0.5, 0.13, 0, 1.3, -0.07, 7), PALETTE.hair), // hair down the back
    paint(blob(0.16, 0.1, 0.16, 0, 1.73, -0.01, 6), PALETTE.hair), // crown
    paint(blob(0.07, 0.3, 0.05, -0.08, 1.38, 0.12, 6), PALETTE.hair), // strands over the face
    paint(blob(0.07, 0.3, 0.05, 0.08, 1.38, 0.12, 6), PALETTE.hair),
    paint(blob(0.025, 0.02, 0.02, -0.04, 1.62, 0.15, 4), PALETTE.ghostEye), // eyes behind the hair
    paint(blob(0.025, 0.02, 0.02, 0.04, 1.62, 0.15, 4), PALETTE.ghostEye),
    paint(limb(v(-0.16, 1.36, 0), v(-0.2, 1.3, 0.48), 0.045, 5), PALETTE.paleSkin), // arms
    paint(limb(v(0.16, 1.36, 0), v(0.2, 1.3, 0.48), 0.045, 5), PALETTE.paleSkin),
    paint(blob(0.05, 0.03, 0.09, -0.2, 1.29, 0.55, 5), PALETTE.paleSkin), // clawed hands
    paint(blob(0.05, 0.03, 0.09, 0.2, 1.29, 0.55, 5), PALETTE.paleSkin),
  ];
  return merge(parts.map(flat));
}

/** A huge, hunched, hairy brute with glowing red eyes and long arms. */
function genderuwo(): THREE.BufferGeometry {
  const parts = [
    paint(blob(0.36, 0.26, 0.3, 0, 0.95, 0, 6), PALETTE.furDark), // hips
    paint(blob(0.44, 0.5, 0.36, 0, 1.42, 0.02, 7), PALETTE.fur), // torso
    paint(blob(0.52, 0.26, 0.36, 0, 1.78, -0.06, 6), PALETTE.furDark), // shoulder hump
    paint(blob(0.22, 0.24, 0.22, 0, 2.02, 0.16, 6), PALETTE.fur), // head
    paint(blob(0.15, 0.14, 0.08, 0, 1.98, 0.32, 7), PALETTE.furFace), // face
    paint(blob(0.045, 0.035, 0.02, -0.07, 2.03, 0.39, 4), PALETTE.ghostEye), // eyes
    paint(blob(0.045, 0.035, 0.02, 0.07, 2.03, 0.39, 4), PALETTE.ghostEye),
    paint(blob(0.025, 0.05, 0.02, -0.05, 1.89, 0.38, 4), PALETTE.fang), // fangs
    paint(blob(0.025, 0.05, 0.02, 0.05, 1.89, 0.38, 4), PALETTE.fang),
    paint(limb(v(-0.48, 1.72, 0), v(-0.6, 0.78, 0.22), 0.13, 6), PALETTE.fur), // long arms
    paint(limb(v(0.48, 1.72, 0), v(0.6, 0.78, 0.22), 0.13, 6), PALETTE.fur),
    paint(blob(0.15, 0.13, 0.17, -0.62, 0.66, 0.26, 6), PALETTE.furFace), // hands
    paint(blob(0.15, 0.13, 0.17, 0.62, 0.66, 0.26, 6), PALETTE.furFace),
  ];
  return merge(parts.map(flat));
}

/** A small bald child-spirit with a big head, pointed ears and red eyes; very quick. */
function tuyul(): THREE.BufferGeometry {
  const parts = [
    paint(blob(0.17, 0.2, 0.15, 0, 0.56, 0.02, 6), PALETTE.tuyulSkin), // pot belly
    paint(blob(0.17, 0.08, 0.15, 0, 0.38, 0, 7), PALETTE.loincloth), // loincloth
    paint(blob(0.21, 0.22, 0.21, 0, 0.92, 0.04, 7), PALETTE.tuyulSkin), // big bald head
    paint(blob(0.04, 0.08, 0.03, -0.21, 0.97, 0.02, 5), PALETTE.tuyulSkin), // pointed ears
    paint(blob(0.04, 0.08, 0.03, 0.21, 0.97, 0.02, 5), PALETTE.tuyulSkin),
    paint(blob(0.045, 0.04, 0.02, -0.075, 0.95, 0.23, 5), PALETTE.ghostEye), // red eyes
    paint(blob(0.045, 0.04, 0.02, 0.075, 0.95, 0.23, 5), PALETTE.ghostEye),
    paint(blob(0.06, 0.02, 0.02, 0, 0.83, 0.23, 4), PALETTE.socket), // grin
    paint(limb(v(-0.16, 0.66, 0), v(-0.24, 0.46, 0.14), 0.045, 5), PALETTE.tuyulSkin), // arms
    paint(limb(v(0.16, 0.66, 0), v(0.24, 0.46, 0.14), 0.045, 5), PALETTE.tuyulSkin),
  ];
  return merge(parts.map(flat));
}

/** A flying ball of fire around a skull; the flames trail back as it rushes in. */
function banaspati(): THREE.BufferGeometry {
  const flame = paint(
    lathe([
      [0.02, -0.36],
      [0.26, -0.24],
      [0.36, 0.02],
      [0.3, 0.3],
      [0.16, 0.56],
      [0.01, 0.9],
    ], 8),
    PALETTE.flameOuter,
  );
  flame.rotateX(-0.95); // tip trails behind and up
  const tongues = [-1, 1].map((side) => {
    const g = paint(lathe([[0.01, 0], [0.12, 0.12], [0.08, 0.35], [0.01, 0.55]], 6), PALETTE.flameOuter);
    g.rotateX(-1.2);
    g.rotateZ(side * 0.6);
    g.translate(side * 0.2, 0.15, -0.05);
    return g;
  });
  const parts = [
    flame,
    ...tongues,
    paint(blob(0.27, 0.27, 0.27, 0, 0, 0.04, 6), PALETTE.flameInner), // hot core
    paint(blob(0.19, 0.2, 0.18, 0, 0.02, 0.2, 6), PALETTE.bone), // skull
    paint(blob(0.12, 0.07, 0.1, 0, -0.12, 0.24, 6), PALETTE.bone), // jaw
    paint(blob(0.05, 0.05, 0.03, -0.07, 0.05, 0.36, 4), PALETTE.socket), // eye sockets
    paint(blob(0.05, 0.05, 0.03, 0.07, 0.05, 0.36, 4), PALETTE.socket),
    paint(blob(0.02, 0.03, 0.02, 0, -0.04, 0.37, 4), PALETTE.socket), // nose hole
  ];
  const g = merge(parts.map(flat));
  g.translate(0, 1.1, 0); // floats at chest height
  return g;
}

/**
 * Babi ngepet: the black boar a man turns into to steal money at night
 * (pesugihan). Bristly mane, red eyes, tusks; charges straight ahead.
 */
function babi(): THREE.BufferGeometry {
  const parts = [
    paint(blob(0.3, 0.29, 0.56, 0, 0.56, -0.02, 8), PALETTE.boar), // barrel body
    paint(blob(0.33, 0.33, 0.3, 0, 0.62, 0.26, 7), PALETTE.boar), // heavy shoulders
    paint(blob(0.07, 0.12, 0.58, 0, 0.88, 0.04, 6), PALETTE.boarDark), // bristly mane along the back
    paint(blob(0.22, 0.21, 0.25, 0, 0.6, 0.62, 7), PALETTE.boar), // head
    paint(lathe([[0.12, 0], [0.13, 0.12], [0.11, 0.2], [0.001, 0.21]], 8).rotateX(Math.PI / 2).translate(0, 0.53, 0.78), PALETTE.boarSnout), // snout
    paint(blob(0.025, 0.03, 0.015, -0.045, 0.54, 0.99, 4), PALETTE.socket), // nostrils
    paint(blob(0.025, 0.03, 0.015, 0.045, 0.54, 0.99, 4), PALETTE.socket),
    paint(blob(0.04, 0.035, 0.02, -0.1, 0.7, 0.83, 4), PALETTE.ghostEye), // red eyes
    paint(blob(0.04, 0.035, 0.02, 0.1, 0.7, 0.83, 4), PALETTE.ghostEye),
    paint(limb(v(-0.1, 0.48, 0.86), v(-0.14, 0.62, 0.95), 0.022, 4), PALETTE.fang), // tusks
    paint(limb(v(0.1, 0.48, 0.86), v(0.14, 0.62, 0.95), 0.022, 4), PALETTE.fang),
    paint(blob(0.05, 0.11, 0.03, 0, 0, 0, 5).rotateZ(0.35).translate(-0.16, 0.84, 0.56), PALETTE.boarDark), // ears
    paint(blob(0.05, 0.11, 0.03, 0, 0, 0, 5).rotateZ(-0.35).translate(0.16, 0.84, 0.56), PALETTE.boarDark),
    paint(limb(v(0, 0.66, -0.56), v(0, 0.8, -0.68), 0.025, 4), PALETTE.boarDark), // tail
  ];
  for (const [x, z] of [[-0.17, 0.34], [0.17, 0.34], [-0.17, -0.38], [0.17, -0.38]] as const) {
    parts.push(paint(limb(v(x, 0.42, z), v(x, 0.06, z + 0.03), 0.075, 5), PALETTE.boar)); // short legs
    parts.push(paint(blob(0.07, 0.05, 0.08, x, 0.04, z + 0.04, 5), PALETTE.hoof));
  }
  return merge(parts.map(flat));
}

const BASE_PHASE_SPEED = 6;

/**
 * Pose for a ghost at time `t` (seconds) with per-instance `seed` 0..1.
 * Writes position offset (y), rotation and a uniform/vertical scale into `out`.
 * `speed` < 1 slows the cycle down (giant bosses).
 */
export function ghostPose(
  motion: GhostMotion,
  t: number,
  seed: number,
  out: { y: number; pitch: number; yaw: number; roll: number; squash: number; stride: number },
  speed = 1,
): void {
  const phase = t * BASE_PHASE_SPEED * speed + seed * 20;
  out.yaw = (seed - 0.5) * 0.4;
  out.stride = 0;
  out.squash = 1;
  switch (motion) {
    case 'hop': {
      // Bound feet: little jumps, squashing on landing.
      const s = Math.abs(Math.sin(phase * 0.75));
      out.y = s * 0.32;
      out.squash = 0.9 + 0.1 * Math.min(1, s * 3);
      out.pitch = 0.04;
      out.roll = Math.sin(phase * 0.375) * 0.06;
      break;
    }
    case 'float':
      out.y = 0.28 + Math.sin(phase * 0.4) * 0.1;
      out.pitch = 0.22; // leaning into the glide
      out.roll = Math.sin(phase * 0.3) * 0.08;
      break;
    case 'run':
      out.y = Math.abs(Math.sin(phase * 1.6)) * 0.06;
      out.pitch = 0.22;
      out.roll = Math.sin(phase * 1.6) * 0.08;
      out.stride = Math.sin(phase * 1.6) * 0.8;
      break;
    case 'stomp':
      out.y = Math.abs(Math.sin(phase * 0.6)) * 0.07;
      out.pitch = 0.16;
      out.roll = Math.sin(phase * 0.6) * 0.1;
      out.stride = Math.sin(phase * 0.6) * 0.45;
      break;
    case 'gallop': {
      // Charging boar: rocking-horse gallop, nose dipping on every bound; it runs dead straight.
      const c = phase * 1.9;
      out.y = Math.abs(Math.sin(c)) * 0.12;
      out.pitch = Math.sin(c) * 0.13;
      out.roll = 0;
      out.yaw *= 0.2;
      out.squash = 1 + Math.cos(2 * c) * 0.03;
      break;
    }
    case 'flame':
      out.y = Math.sin(phase * 0.5) * 0.15;
      out.pitch = 0;
      out.roll = Math.sin(phase * 0.7) * 0.15;
      out.squash = 1 + Math.sin(t * 22 + seed * 40) * 0.05; // flicker
      break;
  }
}
