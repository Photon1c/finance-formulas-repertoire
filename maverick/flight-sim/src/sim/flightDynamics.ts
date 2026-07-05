import { bearingFromOffsetsDeg } from '@/geo/nav';
import type { AircraftState } from './flightTypes';

const FT_PER_NM = 6076.12;

function shortestHeadingDeltaRad(current: number, target: number): number {
  let d = target - current;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function slewTowardHeadingRad(current: number, target: number, dt: number, ratePerSec: number): number {
  const err = shortestHeadingDeltaRad(current, target);
  return current + err * Math.min(1, dt * ratePerSec);
}

export interface KeysHeld {
  w: boolean;
  s: boolean;
  a: boolean;
  d: boolean;
  q: boolean;
  e: boolean;
  shift: boolean;
  arrowUp: boolean;
  arrowDown: boolean;
  arrowLeft: boolean;
  arrowRight: boolean;
}

export function tickFlight(
  state: AircraftState,
  keys: KeysHeld,
  dt: number,
  options: {
    destEastNm: number;
    destNorthNm: number;
    cruiseAltFt: number;
    originElevFt: number;
    grounded: boolean;
    runwayHeadingRad: number;
    /** AP airborne: stay on runway extended centerline until climb builds. */
    holdRunwayCourse: boolean;
  },
): void {
  const pitchRate = 0.026;
  const rollRate = 0.036;
  const yawRateGround = 0.022;

  state.afterburner = state.engineOn && keys.shift;
  state.flightTimeSec += dt;

  if (!state.autoPilot) {
    if (!options.grounded) {
      if (keys.q) state.pitchRad -= pitchRate;
      if (keys.e) state.pitchRad += pitchRate;
      if (keys.arrowDown) state.pitchRad -= pitchRate;
      if (keys.arrowUp) state.pitchRad += pitchRate;

      if (keys.a) state.rollRad -= rollRate;
      if (keys.d) state.rollRad += rollRate;
      if (keys.arrowLeft) state.rollRad -= rollRate;
      if (keys.arrowRight) state.rollRad += rollRate;
    } else {
      if (keys.a || keys.arrowLeft) state.yawRad -= yawRateGround;
      if (keys.d || keys.arrowRight) state.yawRad += yawRateGround;
      const steering = keys.a || keys.arrowLeft || keys.d || keys.arrowRight;
      if (!steering) {
        state.yawRad = slewTowardHeadingRad(state.yawRad, options.runwayHeadingRad, dt, 3.2);
      }
      state.rollRad *= 0.88;
      state.pitchRad *= 0.8;
    }
  } else if (options.grounded) {
    state.rollRad *= 0.65;
    state.yawRad = slewTowardHeadingRad(state.yawRad, options.runwayHeadingRad, dt, 3.8);
    state.pitchRad *= 0.85;
  } else if (state.autoPilot && options.holdRunwayCourse) {
    const desiredHdgDeg = ((options.runwayHeadingRad / (Math.PI / 180) + 360) % 360);
    const curHdg = ((state.yawRad / (Math.PI / 180)) + 360) % 360;
    let err = desiredHdgDeg - curHdg;
    if (err > 180) err -= 360;
    if (err < -180) err += 360;
    const bankLimit = Math.PI / 6;
    state.rollRad = Math.max(-bankLimit, Math.min(bankLimit, (-err / 180) * bankLimit * 1.8));
    state.yawRad += (err / 180) * 0.014 * 9 * dt * 60;
    const altErr = options.cruiseAltFt - state.altitudeFt;
    const pitchCmd =
      Math.abs(err) < 22 ? Math.max(0.04, Math.min(0.16, altErr / 7000 + 0.06)) : -state.rollRad * 0.06;
    state.pitchRad += (pitchCmd - state.pitchRad) * 0.055 * dt * 60;
  } else {
    const yawRate = 0.016;
    const desiredHdg = bearingFromOffsetsDeg(
      state.eastNm,
      state.northNm,
      options.destEastNm,
      options.destNorthNm,
    );
    const curHdg = ((state.yawRad / (Math.PI / 180)) + 360) % 360;
    let err = desiredHdg - curHdg;
    if (err > 180) err -= 360;
    if (err < -180) err += 360;
    const bankLimit = Math.PI / 5.5;
    state.rollRad = Math.max(-bankLimit, Math.min(bankLimit, (-err / 180) * bankLimit * 2.2));
    state.yawRad += (err / 180) * yawRate * 9 * dt * 60;
    const altErr = options.cruiseAltFt - state.altitudeFt;
    const pitchCmd =
      Math.abs(err) < 30 ? Math.max(-0.11, Math.min(0.11, altErr / 9500)) : -state.rollRad * 0.07;
    state.pitchRad += (pitchCmd - state.pitchRad) * 0.048 * dt * 60;
  }

  state.pitchRad = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, state.pitchRad));
  state.rollRad = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, state.rollRad));

  if (options.grounded) {
    let accel = 0;
    if (state.engineOn) {
      // Idle spool + throttle input. Shift is a deliberate burner boost.
      accel = 8;
      if (keys.w) accel += 34;
      if (keys.shift) accel += 78;
      // Autopilot: advance thrust for takeoff roll without needing W.
      if (state.autoPilot) accel += 42;
    }
    state.speedKts += accel * dt;
    if (keys.s) state.speedKts -= 155 * dt;
    if (!state.engineOn) state.speedKts -= 22 * dt;
    state.speedKts = Math.max(0, Math.min(state.speedKts, state.afterburner ? 175 : 155));
    state.pitchRad *= 0.88;
    state.rollRad *= 0.85;
  } else if (!state.autoPilot) {
    const capLow = 55;
    const capHigh = state.afterburner ? 780 : 520;
    if (state.engineOn) {
      if (keys.w) state.speedKts += 165 * dt;
      if (keys.shift) state.speedKts += 145 * dt;
    }
    if (keys.s) state.speedKts -= 210 * dt;
    if (!state.engineOn) state.speedKts -= 32 * dt;
    state.speedKts = Math.max(capLow, Math.min(capHigh, state.speedKts));
  } else {
    const cruise = state.engineOn ? (state.afterburner ? 640 : 430) : 150;
    state.speedKts += (cruise - state.speedKts) * Math.min(1, dt * 0.42);
    state.speedKts = Math.max(135, Math.min(state.speedKts, state.afterburner ? 720 : 540));
  }

  if (options.grounded) {
    const nmPerSec = state.speedKts / 3600;
    state.eastNm += Math.sin(state.yawRad) * nmPerSec * dt;
    state.northNm += Math.cos(state.yawRad) * nmPerSec * dt;
  } else {
    const nmPerSec = (state.speedKts / 3600) * Math.cos(state.pitchRad);
    state.eastNm += Math.sin(state.yawRad) * nmPerSec * dt;
    state.northNm += Math.cos(state.yawRad) * nmPerSec * dt;
    const fps = (state.speedKts * FT_PER_NM / 3600) * Math.sin(state.pitchRad);
    state.altitudeFt += fps * dt;
  }

  const pitchChange = Math.abs(state.pitchRad - state.prevPitchRad) / Math.max(dt, 1e-6);
  state.prevPitchRad = state.pitchRad;
  state.gLoad = 1 + Math.abs(state.pitchRad) * 2.1 + pitchChange * 1.6;
  state.gLoad = Math.min(state.gLoad, 9);

  const terrain = options.originElevFt;
  if (state.altitudeFt < terrain + 5) {
    state.altitudeFt = terrain + 5;
    if (state.speedKts < 45) state.pitchRad *= 0.9;
  }
}
