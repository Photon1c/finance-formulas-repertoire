import type { Airport } from '@/types/airport';

export interface FlightPlan {
  origin: Airport;
  destination: Airport;
  cruiseAltFt: number;
}

export interface AircraftState {
  /** NM east of origin */
  eastNm: number;
  /** NM north of origin */
  northNm: number;
  altitudeFt: number;
  speedKts: number;
  pitchRad: number;
  yawRad: number;
  rollRad: number;
  prevPitchRad: number;
  gLoad: number;
  autoPilot: boolean;
  engineOn: boolean;
  afterburner: boolean;
  flightTimeSec: number;
}

export function createAircraftAtAirport(origin: Airport): AircraftState {
  return {
    eastNm: 0,
    northNm: 0,
    altitudeFt: origin.altitudeFt + 50,
    speedKts: 0,
    pitchRad: 0,
    yawRad: 0,
    rollRad: 0,
    prevPitchRad: 0,
    gLoad: 1,
    autoPilot: false,
    engineOn: false,
    afterburner: false,
    flightTimeSec: 0,
  };
}
