import type { Airport } from '@/types/airport';

const DEG = Math.PI / 180;
const R_EARTH_NM = 3440.065; // nautical miles (mean Earth radius)

export interface EastNorthNm {
  eastNm: number;
  northNm: number;
}

/** Flat-earth tangent-plane offset from origin (good enough for HUD distances under ~500 NM). */
export function offsetNmFromOrigin(originLat: number, originLon: number, lat: number, lon: number): EastNorthNm {
  const lat0 = originLat * DEG;
  const dLat = (lat - originLat) * DEG;
  const dLon = (lon - originLon) * DEG;
  const northNm = ((lat - originLat) / 1) * 60;
  const eastNm = ((lon - originLon) / 1) * 60 * Math.cos(lat0);
  void dLat;
  void dLon;
  return { eastNm, northNm };
}

/** Inverse: approximate lat/lon from NM east/north of origin. */
export function latLonFromOffsetNm(
  originLat: number,
  originLon: number,
  eastNm: number,
  northNm: number,
): { lat: number; lon: number } {
  const lat = originLat + northNm / 60;
  const lon = originLon + eastNm / (60 * Math.cos(originLat * DEG));
  return { lat, lon };
}

export function haversineNm(a: Pick<Airport, 'lat' | 'lon'>, b: Pick<Airport, 'lat' | 'lon'>): number {
  const φ1 = a.lat * DEG;
  const φ2 = b.lat * DEG;
  const Δφ = (b.lat - a.lat) * DEG;
  const Δλ = (b.lon - a.lon) * DEG;
  const s =
    Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  return R_EARTH_NM * c;
}

/** Initial bearing from a → b, degrees clockwise from north [0,360). */
export function bearingDeg(a: Pick<Airport, 'lat' | 'lon'>, b: Pick<Airport, 'lat' | 'lon'>): number {
  const φ1 = a.lat * DEG;
  const φ2 = b.lat * DEG;
  const Δλ = (b.lon - a.lon) * DEG;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const θ = Math.atan2(y, x);
  const deg = (θ / DEG + 360) % 360;
  return deg;
}

/** Bearing from flat offset (east,north) to target offset — for nose cue in game space. */
export function bearingFromOffsetsDeg(
  planeE: number,
  planeN: number,
  tgtE: number,
  tgtN: number,
): number {
  const de = tgtE - planeE;
  const dn = tgtN - planeN;
  const rad = Math.atan2(de, dn);
  return (rad / DEG + 360) % 360;
}
