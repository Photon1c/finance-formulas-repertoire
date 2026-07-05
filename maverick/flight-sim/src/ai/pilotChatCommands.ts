import { airportFromPlanInput, searchAirports } from '@/data/airportSearch';
import type { Airport } from '@/types/airport';
import { airportLabel } from '@/types/airport';

export type PilotChatCmd =
  | { kind: 'help' }
  | { kind: 'set_destination'; airport: Airport }
  | { kind: 'set_origin'; airport: Airport }
  | { kind: 'takeoff_depart' }
  | { kind: 'approach_land' }
  | { kind: 'set_cruise_fl'; fl: number }
  | { kind: 'engine'; on: boolean }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'unknown'; hint: string };

function norm(s: string): string {
  return s.trim().replace(/\s+/gu, ' ');
}

function stripLeading(s: string, re: RegExp): string | null {
  const m = s.match(re);
  return m?.[1] != null ? norm(m[1]!) : null;
}

function bestAirportFromPhrase(airports: Airport[], phrase: string): Airport | null {
  const p = norm(phrase);
  if (!p) return null;
  const fromField = airportFromPlanInput(airports, p);
  if (fromField) return fromField;
  const hits = searchAirports(airports, p, 1);
  return hits[0] ?? null;
}

/** Parse natural-language pilot intent (local rules, no network). */
export function parsePilotCommand(raw: string, airports: Airport[]): PilotChatCmd {
  const line = norm(raw);
  if (!line) return { kind: 'unknown', hint: 'empty' };

  const low = line.toLowerCase();

  if (/^(help|\?|commands|what can you do)/u.test(low)) return { kind: 'help' };

  if (/\b(pause|hold position|freeze)\b/u.test(low)) return { kind: 'pause' };
  if (/\b(resume|continue|unpause|play sim)\b/u.test(low)) return { kind: 'resume' };

  if (/\b(engine|engines)\s+on\b/u.test(low) || /\b(start|spool)\s+engines?\b/u.test(low)) {
    return { kind: 'engine', on: true };
  }
  if (/\b(engine|engines)\s+off\b/u.test(low) || /\b(shutdown|cut)\s+engines?\b/u.test(low)) {
    return { kind: 'engine', on: false };
  }

  if (
    /\b(take off|takeoff|depart|departure|cleared for takeoff|line up|roll)\b/u.test(low) ||
    /\b(wheels up|rotate)\b/u.test(low)
  ) {
    return { kind: 'takeoff_depart' };
  }

  if (/\b(land|landing|final approach|configure approach|descend to land)\b/u.test(low)) {
    return { kind: 'approach_land' };
  }

  const flMatch = low.match(/\b(?:fl|flight level)\s*(\d{2,3})\b/u);
  if (flMatch) {
    const fl = Number(flMatch[1]);
    if (fl >= 30 && fl <= 600) return { kind: 'set_cruise_fl', fl };
  }
  const altKMatch = low.match(/\b(\d{1,3})\s*k\s*(?:ft|feet)?\b/u);
  if (altKMatch) {
    const k = Number(altKMatch[1]);
    if (k >= 1 && k <= 50) return { kind: 'set_cruise_fl', fl: k * 10 };
  }

  const destPhrase =
    stripLeading(line, /^(?:fly|head|direct|navigate|go)\s+to\s+(.+)$/iu) ??
    stripLeading(line, /^(?:set\s+)?(?:destination|dest)\s+(?:to\s+)?(.+)$/iu) ??
    stripLeading(line, /^route\s+to\s+(.+)$/iu);

  if (destPhrase) {
    const a = bestAirportFromPhrase(airports, destPhrase);
    if (a) return { kind: 'set_destination', airport: a };
    return { kind: 'unknown', hint: `destination:${destPhrase}` };
  }

  const origPhrase =
    stripLeading(line, /^(?:reposition|reposition\s+at|spawn\s+at|set\s+origin\s+to)\s+(.+)$/iu) ??
    stripLeading(line, /^origin\s+(.+)$/iu);

  if (origPhrase) {
    const a = bestAirportFromPhrase(airports, origPhrase);
    if (a) return { kind: 'set_origin', airport: a };
    return { kind: 'unknown', hint: `origin:${origPhrase}` };
  }

  const guess = bestAirportFromPhrase(airports, line);
  if (guess) return { kind: 'set_destination', airport: guess };

  return { kind: 'unknown', hint: line };
}

export function helpPilotChatText(): string {
  return [
    'Try:',
    '• fly to London / head to LHR / direct to KEF',
    '• take off / depart',
    '• land (approach — lowers cruise toward destination)',
    '• FL 350 / cruise fl 370',
    '• engine on · engine off',
    '• pause · resume',
  ].join('\n');
}

export function formatCmdAck(cmd: PilotChatCmd): string {
  switch (cmd.kind) {
    case 'help':
      return helpPilotChatText();
    case 'set_destination':
      return `Roger — direct ${airportLabel(cmd.airport)}.`;
    case 'set_origin':
      return `Copy — origin set ${airportLabel(cmd.airport)}. Reposition on runway if needed.`;
    case 'takeoff_depart':
      return 'Cleared — executing departure from flight plan origin, engines to idle takeoff thrust. Fly runway heading.';
    case 'approach_land':
      return 'Descending profile — cruise set for approach at destination field.';
    case 'set_cruise_fl':
      return `Flight level ${cmd.fl} — cruise altitude updated.`;
    case 'engine':
      return cmd.on ? 'Engines starting.' : 'Engines shutdown.';
    case 'pause':
      return 'Holding — simulation paused.';
    case 'resume':
      return 'Resuming — simulation running.';
    default:
      return "Say again — I didn't catch that. Type \"help\".";
  }
}
