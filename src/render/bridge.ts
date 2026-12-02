import * as THREE from 'three';
import { moduleFrontZ } from '../logic/treadmill';
import { boxAt, merge, strut } from './geometry';
import { PALETTE } from './palette';

/**
 * Low-poly red suspension bridge over the sea.
 *
 * Parts that look the same along Z (road, sidewalks, rails, girders) are single
 * long static meshes. Parts that repeat (lane dashes, fence posts, suspender
 * cables, main cable, towers) live in span modules that scroll on a treadmill,
 * which is what makes the bridge read as moving. Every module shares the same
 * two merged geometries, so the whole bridge costs about a dozen draw calls.
 */

/** Distance between towers; a multiple of every repeat spacing below. */
const SPAN_LENGTH = 120;
const SPAN_COUNT = 4;
/** Nearest Z that must always be covered (camera sees the deck from z ≈ +3). */
const NEAR_Z = 15;

const DASH_SPACING = 8;
const DASH_LENGTH = 3.5;
const POST_SPACING = 3;
const SUSPENDER_SPACING = 6;

const STATIC_FRONT_Z = 40;
const STATIC_LENGTH = 520;

const SIDEWALK_WIDTH = 0.9;
const SIDEWALK_TOP = 0.18;
const FENCE_HEIGHT = 1.0;
const LEDGE_WIDTH = 1.8;
const TOWER_SIZE = 1.3;
const TOWER_TOP = 40;
const SEA_Y = -14;
const CABLE_LOW_Y = 2.2;

export class Bridge {
  readonly root = new THREE.Group();
  private readonly spans: THREE.Group[] = [];

  constructor(roadWidth: number) {
    this.root.name = 'bridge';
    const half = roadWidth / 2;
    const fenceX = half + SIDEWALK_WIDTH + 0.05;
    const ledgeCenterX = fenceX + LEDGE_WIDTH / 2;
    const towerX = ledgeCenterX + 0.2;

    const mats = {
      asphalt: new THREE.MeshLambertMaterial({ color: PALETTE.asphalt }),
      white: new THREE.MeshLambertMaterial({ color: PALETTE.roadLine }),
      concrete: new THREE.MeshLambertMaterial({ color: PALETTE.concrete }),
      under: new THREE.MeshLambertMaterial({ color: PALETTE.deckUnder }),
      red: new THREE.MeshLambertMaterial({ color: PALETTE.bridgeRed }),
      redDark: new THREE.MeshLambertMaterial({ color: PALETTE.bridgeRedDark }),
    };

    this.buildStatic(half, fenceX, ledgeCenterX, mats);
    this.buildSpans(fenceX, towerX, mats.white, mats.red);
  }

  /** Positions the span modules for the current scroll distance (meters). */
  update(distance: number): void {
    for (let i = 0; i < this.spans.length; i++) {
      const span = this.spans[i];
      if (span) span.position.z = moduleFrontZ(i, SPAN_COUNT, SPAN_LENGTH, distance, NEAR_Z);
    }
  }

  private buildStatic(
    half: number,
    fenceX: number,
    ledgeCenterX: number,
    mats: Record<'asphalt' | 'white' | 'concrete' | 'under' | 'red' | 'redDark', THREE.Material>,
  ): void {
    const L = STATIC_LENGTH;
    const zc = STATIC_FRONT_Z - L / 2;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string): void => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.root.add(mesh);
    };

    // Road surface: top face at y = 0.
    add(boxAt(half * 2, 0.4, L, 0, -0.2, zc), mats.asphalt, 'road');

    const white: THREE.BufferGeometry[] = [];
    const concrete: THREE.BufferGeometry[] = [];
    const red: THREE.BufferGeometry[] = [];
    const redDark: THREE.BufferGeometry[] = [];

    for (const side of [-1, 1]) {
      // Solid edge line.
      white.push(boxAt(0.18, 0.02, L, side * (half - 0.35), 0.011, zc));
      // Raised sidewalk.
      concrete.push(boxAt(SIDEWALK_WIDTH, 0.6, L, side * (half + SIDEWALK_WIDTH / 2), SIDEWALK_TOP - 0.3, zc));
      // Fence rails (posts live in the scrolling spans).
      red.push(boxAt(0.14, 0.14, L, side * fenceX, SIDEWALK_TOP + FENCE_HEIGHT, zc));
      red.push(boxAt(0.08, 0.08, L, side * fenceX, SIDEWALK_TOP + FENCE_HEIGHT * 0.5, zc));
      // Outer ledge where suspenders anchor.
      redDark.push(boxAt(LEDGE_WIDTH, 0.5, L, side * ledgeCenterX, -0.15, zc));
      // Side girder below the deck.
      red.push(boxAt(0.5, 2.4, L, side * (ledgeCenterX + LEDGE_WIDTH / 2 - 0.25), -1.6, zc));
    }

    add(merge(white), mats.white, 'roadEdgeLines');
    add(merge(concrete), mats.concrete, 'sidewalks');
    add(merge(red), mats.red, 'rails');
    add(merge(redDark), mats.redDark, 'ledges');
    const deckWidth = (ledgeCenterX + LEDGE_WIDTH / 2) * 2;
    add(boxAt(deckWidth, 1.2, L, 0, -1.0, zc), mats.under, 'deckUnderside');
  }

  private buildSpans(fenceX: number, towerX: number, whiteMat: THREE.Material, redMat: THREE.Material): void {
    const L = SPAN_LENGTH;
    const white: THREE.BufferGeometry[] = [];
    const red: THREE.BufferGeometry[] = [];

    // Center dashed line (the gate-pair split sits on it).
    for (let z = 0; z < L; z += DASH_SPACING) {
      white.push(boxAt(0.2, 0.02, DASH_LENGTH, 0, 0.012, -z - DASH_LENGTH / 2));
    }

    const cableY = (z: number): number => {
      const t = (z + L / 2) / (L / 2); // −1 at the far tower, 0 mid-span, +1 at the near tower
      return CABLE_LOW_Y + (TOWER_TOP - CABLE_LOW_Y) * t * t;
    };

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (const side of [-1, 1]) {
      // Fence posts.
      for (let z = 0; z < L; z += POST_SPACING) {
        red.push(boxAt(0.12, FENCE_HEIGHT, 0.12, side * fenceX, SIDEWALK_TOP + FENCE_HEIGHT / 2, -z - POST_SPACING / 2));
      }
      // Vertical suspender cables between the deck ledge and the main cable.
      for (let z = SUSPENDER_SPACING; z < L; z += SUSPENDER_SPACING) {
        const top = cableY(-z);
        red.push(boxAt(0.09, top, 0.09, side * towerX, top / 2, -z));
      }
      // Main cable, approximated by straight segments along the parabola.
      const segments = 24;
      for (let i = 0; i < segments; i++) {
        const z0 = -(i / segments) * L;
        const z1 = -((i + 1) / segments) * L;
        a.set(side * towerX, cableY(z0), z0);
        b.set(side * towerX, cableY(z1), z1);
        red.push(strut(a, b, 0.28));
      }
      // Tower leg rising from the sea, plus a wide pier base at the waterline.
      const legHeight = TOWER_TOP - SEA_Y;
      red.push(boxAt(TOWER_SIZE, legHeight, TOWER_SIZE, side * towerX, SEA_Y + legHeight / 2, 0));
      red.push(boxAt(TOWER_SIZE * 1.6, 1.2, TOWER_SIZE * 1.6, side * towerX, 0.6, 0));
      red.push(boxAt(TOWER_SIZE * 2.4, 2.5, TOWER_SIZE * 2.4, side * towerX, SEA_Y + 1.0, 0));
    }

    const whiteGeo = merge(white);
    const redGeo = merge(red);
    for (let i = 0; i < SPAN_COUNT; i++) {
      const span = new THREE.Group();
      span.name = `span${i}`;
      span.add(new THREE.Mesh(whiteGeo, whiteMat));
      span.add(new THREE.Mesh(redGeo, redMat));
      this.spans.push(span);
      this.root.add(span);
    }
    this.update(0);
  }
}
