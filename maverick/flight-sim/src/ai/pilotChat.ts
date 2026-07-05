import { searchAirports } from '@/data/airportSearch';
import type { Airport } from '@/types/airport';
import { airportLabel } from '@/types/airport';

export type ParsedPilotCmd =
  | { kind: 'navigate'; airport: Airport; reply: string }
  | { kind: 'takeoff'; reply: string }
  | { kind: 'land'; reply: string }
  | { kind: 'cruise'; fl: number; reply: string }
  | { kind: 'engine'; on: boolean; reply: string }
  | { kind: 'pause'; reply: string }
  | { kind: 'resume'; reply: string }
  | { kind: 'help'; reply: string }
  | { kind: 'chat'; reply: string }
  | { kind: 'unknown'; reply: string };

function norm(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

function pickAirportFromQuery(airports: Airport[], query: string): Airport | null {
  const q = query.trim();
  if (q.length < 2) return null;
  const hits = searchAirports(airports, q, 5);
  return hits[0] ?? null;
}

function extractRoutePhrase(t: string): string | null {
  const m =
    t.match(
      /\b(?:head|fly|navigate|direct|go)\s+to\s+(.+)$/i,
    ) ??
    t.match(/\b(?:route|destination)\s*(?:to|is|=)?\s*(.+)$/i) ??
    t.match(/\bto\s+([a-z0-9\s,.-]{3,})$/i);
  return m?.[1]?.trim() ?? null;
}

/** Parse natural-ish copilot commands (local, rule-based). */
export function parsePilotCommand(raw: string, airports: Airport[]): ParsedPilotCmd {
  const t = norm(raw);
  if (!t) return { kind: 'unknown', reply: 'Say again — empty message.' };

  const lower = t.toLowerCase();

  if (/\bhelp\b|\?\s*$|^commands$/i.test(t)) {
    return {
      kind: 'help',
      reply:
        'Try: fly to London · head to JFK · take off · land · FL 350 · cruise 380 · engine on · pause · resume',
    };
  }

  if (/\b(thanks|thank you|nice|good job)\b/i.test(t)) {
    return { kind: 'chat', reply: 'Roger — standing by.' };
  }

  if (/\b(pause|hold position|stop sim)\b/i.test(lower)) {
    return { kind: 'pause', reply: 'Sim paused — say resume or press Space when ready.' };
  }
  if (/\b(resume|continue|unpause|play)\b/i.test(lower)) {
    return { kind: 'resume', reply: 'Resuming — we have the aircraft.' };
  }

  if (/\bengine\s+on\b|startup|spool up/i.test(lower)) {
    return { kind: 'engine', on: true, reply: 'Engine start — thrust available.' };
  }
  if (/\bengine\s+off\b|shutdown|cutoff\b/i.test(lower)) {
    return { kind: 'engine', on: false, reply: 'Engine cut — thrust idle.' };
  }

  const flM =
    t.match(/\bfl\s*(\d{2,3})\b/i) ??
    t.match(/\bflight\s*level\s*(\d{2,3})\b/i) ??
    t.match(/\bclimb\s+(?:to\s+)?(?:fl\s*)?(\d{2,3})\b/i) ??
    t.match(/\b(?:cruise|altitude)\s*(?:fl\s*)?(\d{2,3})\b/i);
  if (flM) {
    const n = Number(flM[1]);
    if (n >= 10 && n <= 600) {
      return { kind: 'cruise', fl: n, reply: `Cruise set FL ${n} (${n * 100} ft).` };
    }
  }

  if (/\b(land|landing|final approach|on final)\b/i.test(lower)) {
    return {
      kind: 'land',
      reply:
        'Approach mode — descending toward destination field. Full landing is simplified; use manual if you want full flare.',
    };
  }

  if (/\b(take\s*off|takeoff|depart|departure|wheels up|line up and go)\b/i.test(lower)) {
    return {
      kind: 'takeoff',
      reply:
        'Cleared takeoff — engine on, lineup. Autopilot will advance thrust on the roll when the sim is running.',
    };
  }

  const place = extractRoutePhrase(lower) ?? (t.length > 3 ? t : null);
  if (place && !/^(take|land|engine|pause|resume|help)\b/i.test(place)) {
    const ap = pickAirportFromQuery(airports, place);
    if (ap) {
      return {
        kind: 'navigate',
        airport: ap,
        reply: `Direct ${airportLabel(ap)} — updating flight plan.`,
      };
    }
    return {
      kind: 'unknown',
      reply: `No airport match for “${place}”. Try a city name or code (e.g. LHR, London).`,
    };
  }

  return {
    kind: 'unknown',
    reply: 'Did not copy — try “fly to London”, “take off”, “land”, or “help”.',
  };
}
