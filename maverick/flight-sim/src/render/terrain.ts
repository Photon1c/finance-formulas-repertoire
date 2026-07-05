import { hudTheme } from '@/theme/hudTheme';
import type { Camera } from './project';
import type { Vec3 } from './project';
import { project3D } from './project';

/** Must match scene.ts world scaling. */
const NM_TO_WORLD = 95;
const FT_TO_WORLD_Y = 1 / 100;

/**
 * Synthetic terrain MSL (feet) anchored to departure elevation.
 * Smooth multi-scale variation reads as hills/ridges during flight.
 */
export function terrainElevFtMSL(originElevFt: number, eastNm: number, northNm: number): number {
  const e = eastNm;
  const n = northNm;
  const a = 320 * Math.sin(e * 0.045 + n * 0.031);
  const b = 190 * Math.sin(n * 0.078 - e * 0.052);
  const c = 110 * Math.sin((e + n) * 0.024 + 1.7);
  const d = 65 * Math.sin(e * 0.016) * Math.cos(n * 0.019);
  return originElevFt + a + b + c + d;
}

export function terrainWorldY(originElevFt: number, eastNm: number, northNm: number): number {
  return terrainElevFtMSL(originElevFt, eastNm, northNm) * FT_TO_WORLD_Y;
}

function strokePoly(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  color: string,
  width: number,
): void {
  if (pts.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
  ctx.stroke();
}

/** Jagged forest silhouette above ridge poly — reads as treeline vs sky. */
function drawTreeline(
  ctx: CanvasRenderingContext2D,
  ridgePts: { x: number; y: number }[],
  canvasH: number,
  intensity: number,
): void {
  if (ridgePts.length < 2) return;
  const tops = ridgePts.map((p, i) => {
    const wobble =
      (3 + (Math.sin(i * 1.37 + 0.2) * 0.5 + 0.5) * 11 * intensity) *
      (0.85 + (Math.sin(i * 2.91) * 0.5 + 0.5) * 0.35);
    return { x: p.x, y: p.y - wobble };
  });

  ctx.fillStyle = `rgba(0, 38, 22, ${0.42 * intensity + 0.14})`;
  ctx.beginPath();
  ctx.moveTo(ridgePts[0]!.x, ridgePts[0]!.y);
  for (let i = 0; i < tops.length; i++) ctx.lineTo(tops[i]!.x, tops[i]!.y);
  for (let i = ridgePts.length - 1; i >= 0; i--) ctx.lineTo(ridgePts[i]!.x, ridgePts[i]!.y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = `rgba(0, 95, 55, ${0.55 * intensity + 0.2})`;
  ctx.lineWidth = Math.max(0.85, 1.35 * intensity);
  ctx.beginPath();
  ctx.moveTo(tops[0]!.x, tops[0]!.y);
  for (let i = 1; i < tops.length; i++) ctx.lineTo(tops[i]!.x, tops[i]!.y);
  ctx.stroke();

  for (let i = 0; i < ridgePts.length; i += 2) {
    const p = ridgePts[i]!;
    const t = tops[i]!;
    if (p.y < canvasH - 2 && t.y < p.y) {
      ctx.strokeStyle = `rgba(0, 52, 32, ${0.4 * intensity + 0.12})`;
      ctx.lineWidth = 0.65 + intensity * 0.55;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    }
  }
}

function projectStrip(
  camera: Camera,
  canvasW: number,
  canvasH: number,
  originElevFt: number,
  rfX: number,
  rfZ: number,
  rrX: number,
  rrZ: number,
  width: number,
  alongStart: number,
  alongEnd: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const corners: [number, number][] = [
    [alongStart, -width],
    [alongEnd, -width],
    [alongEnd, width],
    [alongStart, width],
  ];
  for (const [along, side] of corners) {
    const wx = rfX * along + rrX * side;
    const wz = rfZ * along + rrZ * side;
    const e = wx / NM_TO_WORLD;
    const n = wz / NM_TO_WORLD;
    const wy = terrainWorldY(originElevFt, e, n) + 0.1;
    const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
    if (!p || p.depth <= 0.5) return [];
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

function fillPoly(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], fill: string): void {
  if (pts.length < 3) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
  ctx.closePath();
  ctx.fill();
}

/** Ground gradient + distant ridge silhouette + projected terrain grid + runway at origin. */
export function renderTerrain(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  camera: Camera,
  camPos: Vec3,
  planeWorld: Vec3,
  planeEastNm: number,
  planeNorthNm: number,
  originElevFt: number,
  runwayHeadingRad: number,
  horizonY: number,
): void {
  const bottomGrad = ctx.createLinearGradient(0, horizonY, 0, canvasH);
  bottomGrad.addColorStop(0, 'rgba(0, 48, 28, 0.92)');
  bottomGrad.addColorStop(0.35, 'rgba(0, 26, 14, 0.96)');
  bottomGrad.addColorStop(1, 'rgba(0, 10, 8, 1)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, horizonY, canvasW, canvasH - horizonY);

  const fwdX = Math.sin(camera.yawRad);
  const fwdZ = Math.cos(camera.yawRad);
  const rtX = Math.cos(camera.yawRad);
  const rtZ = -Math.sin(camera.yawRad);

  const farRidgePts: { x: number; y: number }[] = [];
  const Dfar = 7200;
  for (let i = 0; i <= 40; i++) {
    const u = (i / 40) * 2 - 1;
    const lateral = u * 6400;
    const wx = camPos.x + fwdX * Dfar + rtX * lateral;
    const wz = camPos.z + fwdZ * Dfar + rtZ * lateral;
    const e = wx / NM_TO_WORLD;
    const n = wz / NM_TO_WORLD;
    const wy = terrainWorldY(originElevFt, e, n);
    const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
    if (p) farRidgePts.push({ x: p.x, y: p.y });
  }
  if (farRidgePts.length >= 3) {
    ctx.fillStyle = 'rgba(0, 38, 22, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, canvasH);
    ctx.lineTo(farRidgePts[0]!.x, farRidgePts[0]!.y);
    for (let i = 1; i < farRidgePts.length; i++) ctx.lineTo(farRidgePts[i]!.x, farRidgePts[i]!.y);
    ctx.lineTo(canvasW, canvasH);
    ctx.closePath();
    ctx.fill();
    strokePoly(ctx, farRidgePts, 'rgba(0, 120, 72, 0.22)', 1.2);
    drawTreeline(ctx, farRidgePts, canvasH, 0.55);
  }

  const ridgePts: { x: number; y: number }[] = [];
  const D = 3800;
  const halfSpan = 5600;
  const steps = 52;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * 2 - 1;
    const lateral = u * halfSpan;
    const wx = camPos.x + fwdX * D + rtX * lateral;
    const wz = camPos.z + fwdZ * D + rtZ * lateral;
    const e = wx / NM_TO_WORLD;
    const n = wz / NM_TO_WORLD;
    const wy = terrainWorldY(originElevFt, e, n);
    const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
    if (p) ridgePts.push({ x: p.x, y: p.y });
  }

  if (ridgePts.length >= 3) {
    ctx.fillStyle = 'rgba(0, 62, 34, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, canvasH);
    ctx.lineTo(ridgePts[0]!.x, ridgePts[0]!.y);
    for (let i = 1; i < ridgePts.length; i++) ctx.lineTo(ridgePts[i]!.x, ridgePts[i]!.y);
    ctx.lineTo(canvasW, canvasH);
    ctx.closePath();
    ctx.fill();
    strokePoly(ctx, ridgePts, 'rgba(0, 255, 136, 0.38)', 1.8);
    drawTreeline(ctx, ridgePts, canvasH, 1);
  }

  ctx.globalAlpha = 0.42;
  ctx.strokeStyle = hudTheme.grid;
  const pw = planeWorld;

  for (let gx = -14; gx <= 14; gx++) {
    const pts: { x: number; y: number }[] = [];
    const baseX = pw.x + gx * 165 + (pw.x % 165);
    for (let s = -6; s <= 36; s++) {
      const t = s / 36;
      const fwd = 420 + t * 5200;
      const wx = baseX + fwdX * fwd;
      const wz = pw.z + fwdZ * fwd;
      const e = wx / NM_TO_WORLD;
      const n = wz / NM_TO_WORLD;
      const wy = terrainWorldY(originElevFt, e, n);
      const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
      if (p && p.depth > 0.5 && p.y < canvasH + 120 && p.y > horizonY - 280) pts.push({ x: p.x, y: p.y });
    }
    strokePoly(ctx, pts, hudTheme.grid, 1);
  }

  for (let gz = -6; gz <= 28; gz++) {
    const pts: { x: number; y: number }[] = [];
    const baseZ = pw.z + gz * 175 + (pw.z % 175);
    for (let s = -10; s <= 10; s++) {
      const lateral = s * 420;
      const wx = pw.x + rtX * lateral + fwdX * 80;
      const wz = baseZ + rtZ * lateral + fwdZ * 80;
      const e = wx / NM_TO_WORLD;
      const n = wz / NM_TO_WORLD;
      const wy = terrainWorldY(originElevFt, e, n);
      const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
      if (p && p.depth > 0.5 && p.y < canvasH + 120 && p.y > horizonY - 280) pts.push({ x: p.x, y: p.y });
    }
    strokePoly(ctx, pts, hudTheme.grid, 1);
  }

  ctx.globalAlpha = 1;

  const distOriginNm = Math.hypot(planeEastNm, planeNorthNm);
  const runwayFade = distOriginNm < 28 ? 1 : Math.max(0, 1 - (distOriginNm - 28) / 55);
  if (runwayFade > 0.04) {
    const rfX = Math.sin(runwayHeadingRad);
    const rfZ = Math.cos(runwayHeadingRad);
    const rrX = Math.cos(runwayHeadingRad);
    const rrZ = -Math.sin(runwayHeadingRad);
    const ox = 0;
    const oz = 0;
    const rw = 26;

    ctx.globalAlpha = 0.4 + runwayFade * 0.5;
    const runwayBody = projectStrip(
      camera,
      canvasW,
      canvasH,
      originElevFt,
      rfX,
      rfZ,
      rrX,
      rrZ,
      rw - 1.8,
      -250,
      250,
    );
    fillPoly(ctx, runwayBody, `rgba(16, 24, 20, ${0.68 + runwayFade * 0.2})`);

    for (let c = -7; c <= 7; c++) {
      if (c % 2 === 0) continue;
      const d0 = c * 32 - 12;
      const d1 = d0 + 16;
      const centerDash = projectStrip(
        camera,
        canvasW,
        canvasH,
        originElevFt,
        rfX,
        rfZ,
        rrX,
        rrZ,
        1.3,
        d0,
        d1,
      );
      fillPoly(ctx, centerDash, `rgba(220, 255, 235, ${0.4 + runwayFade * 0.35})`);
    }

    for (const threshold of [-205, 205]) {
      const bar = projectStrip(
        camera,
        canvasW,
        canvasH,
        originElevFt,
        rfX,
        rfZ,
        rrX,
        rrZ,
        rw - 6,
        threshold - 2,
        threshold + 2,
      );
      fillPoly(ctx, bar, `rgba(220, 245, 230, ${0.38 + runwayFade * 0.32})`);
    }

    for (let side = -1; side <= 1; side += 2) {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 18; i++) {
        const u = i / 18;
        const along = (u - 0.5) * 520;
        const wx = ox + rfX * along + rrX * rw * side;
        const wz = oz + rfZ * along + rrZ * rw * side;
        const e = wx / NM_TO_WORLD;
        const n = wz / NM_TO_WORLD;
        const wy = terrainWorldY(originElevFt, e, n) + 0.08;
        const p = project3D({ x: wx, y: wy, z: wz }, camera, canvasW, canvasH);
        if (p && p.depth > 0.5) pts.push({ x: p.x, y: p.y });
      }
      strokePoly(ctx, pts, `rgba(0, 255, 136, ${0.5 + runwayFade * 0.45})`, 2.2);
    }
    ctx.globalAlpha = 1;
  }
}
