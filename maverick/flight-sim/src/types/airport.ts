export interface Airport {
  id: number;
  name: string;
  city: string;
  country: string;
  iata: string;
  icao: string;
  lat: number;
  lon: number;
  altitudeFt: number;
}

/** Stable label for UI and search */
export function airportLabel(a: Airport): string {
  const code = a.iata || a.icao || '?';
  return `${code} — ${a.city}, ${a.country}`;
}
