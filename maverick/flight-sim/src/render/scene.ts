import { hudTheme } from '@/theme/hudTheme';
import type { AircraftState } from '@/sim/flightTypes';
import { createJetMesh } from './jetMesh';
import { project3D, type Camera, type Vec3 } from './project';
import { rotatePoint } from './rotate';
import { renderSkyAtmosphere } from './skyDecor';
import { renderTerrain } from './terrain';

const NM_TO_WORLD = 95;
const FT_TO_WORLD_Y = 1 / 100;

/** Makes wireframe readable at chase distances (world units). */
const AIRFRAME_DRAW_SCALE = 2.8;

const jet = createJetMesh();

function worldFromNmEastNorthFtAlt(eastNm: number, northNm: number, altFt: number): Vec3 {
  return {
    x: eastNm * NM_TO_WORLD,
    y: altFt * FT_TO_WORLD_Y,
    z: northNm * NM_TO_WORLD,
  };
}

function normalizeAngle(rad: number): number {
  let r = rad;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function strokeSegment(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  color: string,
  width: number,
): void {
  if (!Number.isFinite(p1.x) || !Number.isFinite(p2.x)) return;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
}

function renderCockpitOverlay(ctx: CanvasRenderingContext2D, canvasW: number, canvasH: number): void {
  // Sleek canopy frame
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.42)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(canvasW * 0.2, canvasH);
  ctx.quadraticCurveTo(canvasW * 0.28, canvasH * 0.45, canvasW * 0.42, canvasH * 0.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(canvasW * 0.8, canvasH);
  ctx.quadraticCurveTo(canvasW * 0.72, canvasH * 0.45, canvasW * 0.58, canvasH * 0.22);
  ctx.stroke();

  // Glare shield / instrument coaming
  const topY = canvasH * 0.8;
  const grad = ctx.createLinearGradient(0, topY, 0, canvasH);
  grad.addColorStop(0, 'rgba(3, 12, 10, 0.5)');
  grad.addColorStop(1, 'rgba(2, 8, 7, 0.92)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(canvasW * 0.17, canvasH);
  ctx.lineTo(canvasW * 0.25, topY);
  ctx.lineTo(canvasW * 0.75, topY);
  ctx.lineTo(canvasW * 0.83, canvasH);
  ctx.closePath();
  ctx.fill();

  // MFD-style center display
  const mfdW = canvasW * 0.16;
  const mfdH = canvasH * 0.11;
  const mfdX = canvasW * 0.5 - mfdW / 2;
  const mfdY = canvasH * 0.83;
  ctx.fillStyle = 'rgba(0, 20, 14, 0.85)';
  ctx.fillRect(mfdX, mfdY, mfdW, mfdH);
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(mfdX, mfdY, mfdW, mfdH);
  ctx.beginPath();
  ctx.moveTo(mfdX + 8, mfdY + mfdH / 2);
  ctx.lineTo(mfdX + mfdW - 8, mfdY + mfdH / 2);
  ctx.stroke();
  ctx.restore();
}

export function renderScene(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  plane: AircraftState,
  camera: Camera,
  destEastNm: number,
  destNorthNm: number,
  destElevFt: number,
  originElevFt: number,
  runwayHeadingRad: number,
): void {
  ctx.fillStyle = hudTheme.background;
  ctx.fillRect(0, 0, canvasW, canvasH);

  const horizonY = canvasH * 0.4;

  renderSkyAtmosphere(ctx, canvasW, horizonY, camera.yawRad, plane.altitudeFt);

  const planeWorld = worldFromNmEastNorthFtAlt(plane.eastNm, plane.northNm, plane.altitudeFt);

  renderTerrain(
    ctx,
    canvasW,
    canvasH,
    camera,
    camera.position,
    planeWorld,
    plane.eastNm,
    plane.northNm,
    originElevFt,
    runwayHeadingRad,
    horizonY,
  );

  const destWorld = worldFromNmEastNorthFtAlt(destEastNm, destNorthNm, destElevFt + 80);
  const marker: Vec3[] = [
    { x: destWorld.x, y: destWorld.y + 6, z: destWorld.z },
    { x: destWorld.x + 18, y: destWorld.y - 5, z: destWorld.z },
    { x: destWorld.x - 18, y: destWorld.y - 5, z: destWorld.z },
  ];
  for (let i = 0; i < marker.length; i++) {
    const a = project3D(marker[i]!, camera, canvasW, canvasH);
    const b = project3D(marker[(i + 1) % marker.length]!, camera, canvasW, canvasH);
    if (a && b) strokeSegment(ctx, a, b, hudTheme.warning, 2.5);
  }

  const pw = planeWorld;

  type Seg = { pa: { x: number; y: number }; pb: { x: number; y: number }; depth: number };
  const segs: Seg[] = [];

  jet.edges.forEach(([ia, ib]) => {
    const va = rotatePoint(jet.vertices[ia]!, plane.pitchRad, plane.yawRad, plane.rollRad);
    const vb = rotatePoint(jet.vertices[ib]!, plane.pitchRad, plane.yawRad, plane.rollRad);
    const wa: Vec3 = {
      x: pw.x + va.x * AIRFRAME_DRAW_SCALE,
      y: pw.y + va.y * AIRFRAME_DRAW_SCALE,
      z: pw.z + va.z * AIRFRAME_DRAW_SCALE,
    };
    const wb: Vec3 = {
      x: pw.x + vb.x * AIRFRAME_DRAW_SCALE,
      y: pw.y + vb.y * AIRFRAME_DRAW_SCALE,
      z: pw.z + vb.z * AIRFRAME_DRAW_SCALE,
    };
    const pa = project3D(wa, camera, canvasW, canvasH);
    const pb = project3D(wb, camera, canvasW, canvasH);
    if (!pa || !pb) return;
    const depth = (pa.depth + pb.depth) / 2;
    segs.push({ pa, pb, depth });
  });

  segs.sort((u, v) => v.depth - u.depth);

  const glow = 'rgba(0, 255, 136, 0.22)';
  const core = hudTheme.foreground;
  const hi = hudTheme.skyAccent;

  segs.forEach(({ pa, pb, depth }) => {
    const wCore = Math.max(2.4, Math.min(7.5, 5200 / depth));
    const wGlow = wCore + 5;
    strokeSegment(ctx, pa, pb, glow, wGlow);
    strokeSegment(ctx, pa, pb, core, wCore);
  });

  const noseLocal = rotatePoint(jet.vertices[0]!, plane.pitchRad, plane.yawRad, plane.rollRad);
  const noseW: Vec3 = {
    x: pw.x + noseLocal.x * AIRFRAME_DRAW_SCALE,
    y: pw.y + noseLocal.y * AIRFRAME_DRAW_SCALE,
    z: pw.z + noseLocal.z * AIRFRAME_DRAW_SCALE,
  };
  const pn = project3D(noseW, camera, canvasW, canvasH);
  if (pn) {
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.arc(pn.x, pn.y, Math.max(5, Math.min(12, 3200 / pn.depth)), 0, Math.PI * 2);
    ctx.fill();
  }

  // Lock-on reticle at aircraft centroid (always visible when in front of camera).
  const ctr = project3D(pw, camera, canvasW, canvasH);
  if (ctr && ctr.depth > 2) {
    const r = Math.max(14, Math.min(28, 2400 / ctr.depth));
    ctx.strokeStyle = 'rgba(136, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ctr.x, ctr.y, r, 0, Math.PI * 2);
    ctx.moveTo(ctr.x - r * 1.35, ctr.y);
    ctx.lineTo(ctr.x + r * 1.35, ctr.y);
    ctx.moveTo(ctr.x, ctr.y - r * 1.35);
    ctx.lineTo(ctr.x, ctr.y + r * 1.35);
    ctx.stroke();
  }

  ctx.strokeStyle = hudTheme.skyAccent;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(canvasW / 2 - 22, horizonY);
  ctx.lineTo(canvasW / 2 + 22, horizonY);
  ctx.stroke();

  if (camera.mode === 'first') {
    renderCockpitOverlay(ctx, canvasW, canvasH);
  }
}

export function updateCamera(
  camera: Camera,
  plane: AircraftState,
  lookYawRad = 0,
  lookPitchRad = 0,
): void {
  const pw = worldFromNmEastNorthFtAlt(plane.eastNm, plane.northNm, plane.altitudeFt);
  const lookYaw = lookYawRad;
  const lookPitch = lookPitchRad;

  if (camera.mode === 'first') {
    const cockpit = rotatePoint(
      { x: 0, y: 1.35, z: 2.2 },
      plane.pitchRad,
      plane.yawRad,
      plane.rollRad,
    );
    camera.position = {
      x: pw.x + cockpit.x,
      y: pw.y + cockpit.y,
      z: pw.z + cockpit.z,
    };
    camera.yawRad = plane.yawRad + lookYaw;
    camera.pitchRad = plane.pitchRad * 0.3 + lookPitch;
  } else {
    // Tail chase camera: pulled back and slightly lower for better horizon readability.
    const back = rotatePoint(
      { x: 0, y: 12, z: -42 },
      plane.pitchRad * 0.15,
      plane.yawRad,
      plane.rollRad * 0.08,
    );
    camera.position = {
      x: pw.x + back.x,
      y: pw.y + back.y,
      z: pw.z + back.z,
    };

    // Always look at the aircraft center by default, then add freelook offsets.
    const toPlaneX = pw.x - camera.position.x;
    const toPlaneY = pw.y - camera.position.y + 4.5;
    const toPlaneZ = pw.z - camera.position.z;
    const horiz = Math.hypot(toPlaneX, toPlaneZ);
    const baseYaw = Math.atan2(toPlaneX, toPlaneZ);
    const basePitch = Math.atan2(toPlaneY, Math.max(1e-6, horiz));

    camera.yawRad = normalizeAngle(baseYaw + lookYaw);
    camera.pitchRad = Math.max(-1.3, Math.min(1.3, basePitch + lookPitch));
  }
}
