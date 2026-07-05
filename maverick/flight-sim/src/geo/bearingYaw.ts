import type { Airport } from '@/types/airport';

const DEG = Math.PI / 180;

/** True compass yaw (rad) from airport → airport (0° = north, clockwise positive). */
export function runwayYawRad(origin: Pick<Airport, 'lat' | 'lon'>, destination: Pick<Airport, 'lat' | 'lon'>): number {
  const φ1 = origin.lat * DEG;
  const φ2 = destination.lat * DEG;
  const Δλ = (destination.lon - origin.lon) * DEG;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return Math.atan2(y, x);
}
