import type { Airport } from '@/types/airport';
import { airportLabel } from '@/types/airport';

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/** Resolve by IATA (3) or ICAO (4). */
export function resolveAirport(airports: Airport[], query: string): Airport | null {
  const q = normalizeCode(query);
  if (q.length < 3) return null;
  const byIata = airports.find((a) => a.iata && normalizeCode(a.iata) === q);
  if (byIata) return byIata;
  const byIcao = airports.find((a) => normalizeCode(a.icao) === q);
  return byIcao ?? null;
}

/**
 * Match flight-plan text fields: raw ICAO/IATA, or labels like "KEF — City, Country".
 */
export function airportFromPlanInput(airports: Airport[], raw: string): Airport | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const stripLabel = trimmed
    .split(/\u2014/u)[0]
    ?.split(/\u2013/u)[0]
    ?.split(/\|/u)[0]
    ?.trim();
  const head = stripLabel ?? trimmed;

  const firstTok = head.split(/\s+/u)[0] ?? head;
  let hit = resolveAirport(airports, firstTok);
  if (hit) return hit;

  hit = resolveAirport(airports, normalizeCode(head));
  if (hit) return hit;

  const compact = normalizeCode(trimmed).slice(0, 4);
  return resolveAirport(airports, compact);
}

export function searchAirports(airports: Airport[], needle: string, limit = 14): Airport[] {
  const n = needle.trim().toLowerCase();
  if (n.length < 2) return [];

  const scored: { a: Airport; s: number }[] = [];
  for (const a of airports) {
    const label = airportLabel(a).toLowerCase();
    const city = a.city.toLowerCase();
    const country = a.country.toLowerCase();
    const icao = a.icao.toLowerCase();
    const iata = (a.iata || '').toLowerCase();

    let s = 0;
    if (iata && iata.startsWith(n)) s += 120;
    if (icao.startsWith(n)) s += 100;
    if (city.includes(n)) s += 40;
    if (country.includes(n)) s += 15;
    if (label.includes(n)) s += 25;
    if (a.name.toLowerCase().includes(n)) s += 10;
    if (s > 0) scored.push({ a, s });
  }

  scored.sort((x, y) => y.s - x.s);
  const out: Airport[] = [];
  const seen = new Set<number>();
  for (const { a } of scored) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}
