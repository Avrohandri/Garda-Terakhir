import tuningJson from './tuning.json';
import type { CameraConfig } from '../logic/camera';

export interface Tuning {
  simulation: { tickRate: number; maxSubSteps: number };
  world: {
    /** Meters per second the world moves toward the camera. */
    scrollSpeed: number;
    roadWidth: number;
    /** Logical lane centers (x, meters) used for placing objects. */
    lanes: number[];
    spawnAhead: number;
    despawnBehind: number;
  };
  squad: {
    startSoldiers: number;
    maxSoldiers: number;
    maxVisibleSoldiers: number;
    spacing: number;
  };
  input: { dragSensitivity: number; lerpPerSecond: number; keyboardSpeed: number };
  gates: { stepHP: number };
  camera: CameraConfig;
}

/**
 * Creates a fresh, mutable copy of the default tuning so the debug GUI
 * can tweak values at runtime without touching the imported JSON module.
 */
export function loadTuning(): Tuning {
  const tuning: Tuning = structuredClone(tuningJson);
  return tuning;
}
