import type { Airport } from '@/types/airport';
import rawCsv from '../../../data/airports.csv?raw';
import { splitCsvRows } from './parseCsv';

function normCell(s: string): string {
  const t = s.trim();
  if (t === '\\N' || t === '') return '';
  return t;
}

export function parseAirportsCsv(text: string): Airport[] {
  const rows = splitCsvRows(text);
  if (rows.length < 2) return [];
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const idx = (name: string) => header.indexOf(name);

  const iId = idx('id');
  const iName = idx('name');
  const iCity = idx('city');
  const iCountry = idx('country');
  const iIata = idx('iata');
  const iIcao = idx('icao');
  const iLat = idx('lat');
  const iLon = idx('long');
  const iAlt = idx('altitude');
  const iType = idx('type');

  if (
    iLat < 0 ||
    iLon < 0 ||
    iAlt < 0 ||
    iIcao < 0
  ) {
    console.warn('Unexpected airports.csv header');
    return [];
  }

  const out: Airport[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const type = normCell(cells[iType] ?? 'airport').toLowerCase();
    if (type && type !== 'airport') continue;

    const lat = Number(normCell(cells[iLat] ?? ''));
    const lon = Number(normCell(cells[iLon] ?? ''));
    const alt = Number(normCell(cells[iAlt] ?? '0'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(alt)) continue;

    const id = Number(normCell(cells[iId] ?? String(r)));
    const icao = normCell(cells[iIcao] ?? '');
    if (!icao) continue;

    out.push({
      id: Number.isFinite(id) ? id : r,
      name: normCell(cells[iName] ?? '') || 'Unknown',
      city: normCell(cells[iCity] ?? '') || 'Unknown',
      country: normCell(cells[iCountry] ?? '') || 'Unknown',
      iata: normCell(cells[iIata] ?? ''),
      icao,
      lat,
      lon,
      altitudeFt: alt,
    });
  }
  return out;
}

let cached: Airport[] | null = null;

export function getAirports(): Airport[] {
  if (!cached) cached = parseAirportsCsv(rawCsv);
  return cached;
}
