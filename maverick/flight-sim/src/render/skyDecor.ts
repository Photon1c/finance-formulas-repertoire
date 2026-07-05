function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3 - 2 * t);
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Time + altitude aware atmosphere:
 * - daylight gradient and sun at day
 * - stars + moon at night
 * - thinner clouds at high altitude
 */
export function renderSkyAtmosphere(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  horizonY: number,
  yawRad: number,
  altitudeFt: number,
): void {
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  const dayT = clamp01(Math.cos(((hour - 12) / 12) * Math.PI) * 0.5 + 0.5);
  const nightT = 1 - dayT;
  const highAltT = smoothstep(12000, 36000, altitudeFt);

  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, `rgba(${Math.round(8 + 85 * dayT)}, ${Math.round(14 + 105 * dayT)}, ${Math.round(26 + 165 * dayT)}, 1)`);
  sky.addColorStop(0.52, `rgba(${Math.round(8 + 48 * dayT)}, ${Math.round(16 + 82 * dayT)}, ${Math.round(30 + 145 * dayT)}, 1)`);
  sky.addColorStop(1, `rgba(${Math.round(9 + 20 * dayT)}, ${Math.round(18 + 35 * dayT)}, ${Math.round(24 + 60 * dayT)}, 1)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvasW, horizonY);

  if (nightT > 0.1) {
    const starAlpha = (0.2 + highAltT * 0.45) * nightT;
    ctx.save();
    ctx.fillStyle = `rgba(200, 230, 255, ${starAlpha})`;
    for (let i = 0; i < 140; i++) {
      const x = (hash(i + 11) * canvasW + yawRad * 40 * (0.04 + hash(i + 7) * 0.06)) % canvasW;
      const y = hash(i * 3 + 19) * (horizonY * 0.9);
      const r = hash(i * 5 + 31) < 0.86 ? 1 : 1.8;
      ctx.beginPath();
      ctx.arc(x < 0 ? x + canvasW : x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const bodyX = (0.76 + Math.sin(yawRad * 0.25) * 0.08) * canvasW;
  const bodyY = (0.17 + (1 - dayT) * 0.08) * horizonY;
  if (dayT >= 0.35) {
    const g = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, 80);
    g.addColorStop(0, `rgba(255, 245, 170, ${0.85 * dayT})`);
    g.addColorStop(0.5, `rgba(255, 210, 120, ${0.28 * dayT})`);
    g.addColorStop(1, 'rgba(255, 180, 80, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bodyX, bodyY, 78, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const moon = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, 34);
    moon.addColorStop(0, `rgba(220, 235, 255, ${0.55 + nightT * 0.25})`);
    moon.addColorStop(1, 'rgba(130, 160, 220, 0)');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(bodyX, bodyY, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  const cloudAlpha = 0.17 * (1 - highAltT * 0.7) * (0.45 + dayT * 0.75);
  for (let layer = 0; layer < 3; layer++) {
    const yBand = 0.16 + layer * 0.13;
    const count = 6 + layer * 4;
    for (let i = 0; i < count; i++) {
      const seed = i + layer * 41;
      const wrap = canvasW + 220;
      let cx = hash(seed + 3) * wrap - 110;
      cx += yawRad * (11 + layer * 6) * (0.18 + hash(seed + 9) * 0.4);
      cx %= wrap;
      if (cx < -110) cx += wrap;
      const cy = (yBand + hash(seed + 17) * 0.12) * horizonY;
      const rw = 80 + hash(seed + 29) * (130 + layer * 30);
      const rh = 16 + hash(seed + 43) * (26 + layer * 12);
      const rot = (hash(seed + 53) - 0.5) * 0.35;
      const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rw * 1.1);
      cg.addColorStop(0, `rgba(240, 245, 255, ${cloudAlpha})`);
      cg.addColorStop(0.55, `rgba(180, 205, 230, ${cloudAlpha * 0.6})`);
      cg.addColorStop(1, 'rgba(40, 72, 100, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
