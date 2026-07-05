import type { Vec3 } from './project';

/**
 * Wireframe jet (X right, Y up, Z forward / nose).
 * Geometry scaled for readability at chase-camera distances.
 */
export function createJetMesh(): { vertices: Vec3[]; edges: [number, number][] } {
  const S = 4.2;
  const L = 4 * S;
  const W = 2.5 * S;

  const z = (v: number) => v;

  const vertices: Vec3[] = [
    { x: 0, y: 0, z: z(L / 2) },
    { x: 0, y: 0.22 * S, z: z(L / 2 - 0.35 * S) },
    { x: 0, y: 0.42 * S, z: z(L / 2 - 1.25 * S) },
    { x: 0, y: 0.62 * S, z: z(L / 2 - 1.65 * S) },
    { x: 0, y: 0, z: z(0.45 * S) },
    { x: 0, y: 0, z: z(-0.95 * S) },
    { x: W / 2, y: 0.05 * S, z: z(-0.42 * S) },
    { x: -W / 2, y: 0.05 * S, z: z(-0.42 * S) },
    { x: W / 2 * 0.72, y: 0, z: z(0.42 * S) },
    { x: -W / 2 * 0.72, y: 0, z: z(0.42 * S) },
    { x: W / 2 * 0.55, y: -0.12 * S, z: z(-0.72 * S) },
    { x: -W / 2 * 0.55, y: -0.12 * S, z: z(-0.72 * S) },
    { x: 0.42 * S, y: 0.18 * S, z: z(-L / 2 + 0.52 * S) },
    { x: 0.42 * S, y: 1.15 * S, z: z(-L / 2 + 0.52 * S) },
    { x: -0.42 * S, y: 0.18 * S, z: z(-L / 2 + 0.52 * S) },
    { x: -0.42 * S, y: 1.15 * S, z: z(-L / 2 + 0.52 * S) },
    { x: 0, y: 0, z: z(-L / 2) },
    { x: 0, y: -0.28 * S, z: z(0.15 * S) },
    { x: 0.55 * S, y: 0, z: z(0.05 * S) },
    { x: -0.55 * S, y: 0, z: z(0.05 * S) },
    { x: 0.85 * S, y: 0.08 * S, z: z(-L / 2 + 0.62 * S) },
    { x: -0.85 * S, y: 0.08 * S, z: z(-L / 2 + 0.62 * S) },
  ];

  const edges: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [2, 4],
    [4, 5],
    [5, 16],
    [5, 6],
    [5, 7],
    [8, 9],
    [8, 6],
    [9, 7],
    [6, 10],
    [7, 11],
    [10, 11],
    [12, 13],
    [14, 15],
    [5, 12],
    [5, 14],
    [13, 15],
    [16, 13],
    [16, 15],
    [4, 18],
    [4, 19],
    [18, 19],
    [1, 18],
    [1, 19],
    [5, 20],
    [5, 21],
    [20, 21],
    [17, 5],
    [17, 4],
    [0, 17],
    [3, 13],
    [3, 15],
    [6, 8],
    [7, 9],
  ];

  return { vertices, edges };
}
