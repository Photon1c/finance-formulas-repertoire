import type { Vec3 } from './project';

export function rotatePoint(p: Vec3, pitch: number, yaw: number, roll: number): Vec3 {
  let { x, y, z } = p;

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  let ny = y * cosP - z * sinP;
  let nz = y * sinP + z * cosP;
  y = ny;
  z = nz;

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  let nx = x * cosY + z * sinY;
  nz = -x * sinY + z * cosY;
  x = nx;
  z = nz;

  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  nx = x * cosR - y * sinR;
  ny = x * sinR + y * cosR;
  x = nx;
  y = ny;

  return { x, y, z };
}
