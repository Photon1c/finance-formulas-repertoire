/** Canvas-local camera + perspective (same convention as maverick.js). */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Camera {
  position: Vec3;
  mode: 'first' | 'third';
  /** Heading in radians; forward in world is (sin(yaw), 0, cos(yaw)) — matches aircraft body yaw. */
  yawRad: number;
  /** Pitch in radians; positive looks slightly upward in camera space. */
  pitchRad: number;
}

/**
 * Project world → screen. Camera basis: right = (cos(yaw), 0, -sin(yaw)),
 * forward = (sin(yaw), 0, cos(yaw)), up = (0, 1, 0), then pitch about right.
 */
export function project3D(
  point: Vec3,
  camera: Camera,
  canvasW: number,
  canvasH: number,
): { x: number; y: number; depth: number } | null {
  const relX = point.x - camera.position.x;
  const relY = point.y - camera.position.y;
  const relZ = point.z - camera.position.z;

  const cosY = Math.cos(camera.yawRad);
  const sinY = Math.sin(camera.yawRad);
  const yawX = relX * cosY - relZ * sinY;
  const yawZ = relX * sinY + relZ * cosY;

  const cosP = Math.cos(camera.pitchRad);
  const sinP = Math.sin(camera.pitchRad);
  const camY = relY * cosP - yawZ * sinP;
  const camZ = relY * sinP + yawZ * cosP;
  const camX = yawX;

  if (camZ <= 1e-4) return null;

  const basePerspective = camera.mode === 'third' ? 800 : 1400;
  const perspective = basePerspective / camZ;
  const horizonY = canvasH * 0.4;

  return {
    x: canvasW / 2 + camX * perspective,
    y: horizonY - camY * perspective,
    depth: camZ,
  };
}
