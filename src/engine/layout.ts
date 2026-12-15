import type { CornerCalibration } from '../types/lighting';

export interface LedCoord {
  x: number;
  y: number;
}

/**
 * Computes normalized monitor perimeter coordinates (x: 0..1, y: 0..1) for each LED.
 */
export function getLedPerimeterCoords(
  ledCount: number,
  corners: CornerCalibration
): LedCoord[] {
  const ordered = corners.clockwise
    ? [
        { idx: corners.topLeft, x: 0, y: 0 },
        { idx: corners.topRight, x: 1, y: 0 },
        { idx: corners.bottomRight, x: 1, y: 1 },
        { idx: corners.bottomLeft, x: 0, y: 1 },
      ]
    : [
        { idx: corners.topLeft, x: 0, y: 0 },
        { idx: corners.bottomLeft, x: 0, y: 1 },
        { idx: corners.bottomRight, x: 1, y: 1 },
        { idx: corners.topRight, x: 1, y: 0 },
      ];

  const coords: LedCoord[] = new Array(ledCount);

  for (let s = 0; s < 4; s++) {
    const a = ordered[s];
    const b = ordered[(s + 1) % 4];
    const start = ((a.idx % ledCount) + ledCount) % ledCount;
    const end = ((b.idx % ledCount) + ledCount) % ledCount;
    let segLen = (end - start + ledCount) % ledCount;
    if (segLen === 0) segLen = Math.floor(ledCount / 4);

    for (let k = 0; k < segLen; k++) {
      const ledIdx = (start + k) % ledCount;
      const frac = segLen > 1 ? k / segLen : 0;
      coords[ledIdx] = {
        x: a.x + (b.x - a.x) * frac,
        y: a.y + (b.y - a.y) * frac,
      };
    }
  }

  for (let i = 0; i < ledCount; i++) {
    if (!coords[i]) {
      coords[i] = { x: i / Math.max(1, ledCount - 1), y: 0 };
    }
  }

  return coords;
}
