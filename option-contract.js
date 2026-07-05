// Procedurally generate a grid of cubes
function createCube(x, y, z, size, height) {
    const hs = size / 2;
    const h = height;
    // 8 vertices of a cube
    return [
        {x: x - hs, y: y - hs, z: z + h},  // top front left
        {x: x + hs, y: y - hs, z: z + h},  // top front right
        {x: x + hs, y: y + hs, z: z + h},  // top back right
        {x: x - hs, y: y + hs, z: z + h},  // top back left
        {x: x - hs, y: y - hs, z: z},      // bottom front left
        {x: x + hs, y: y - hs, z: z},      // bottom front right
        {x: x + hs, y: y + hs, z: z},      // bottom back right
        {x: x - hs, y: y + hs, z: z},      // bottom back left
    ];
}

function createCubeFaces(vertexOffset) {
    // Returns face indices for a cube starting at vertexOffset
    // Each face is defined by vertex indices
    return [
        [0, 1, 2, 3],  // top face
        [4, 5, 6, 7],  // bottom face
        [0, 1, 5, 4],  // front face
        [2, 3, 7, 6],  // back face
        [1, 2, 6, 5],  // right face
        [0, 3, 7, 4],  // left face
    ].map(face => face.map(i => i + vertexOffset));
}

// Generate a grid of cubes
const GRID_SIZE = 17;  // 17x17 grid
const CUBE_SIZE = 0.8;
const BASE_Z = 0;

const vs = [];
const fs = [];

for (let i = 0; i < GRID_SIZE; i++) {
    for (let j = 0; j < GRID_SIZE; j++) {
        const x = (i - GRID_SIZE / 2) * CUBE_SIZE;
        const y = (j - GRID_SIZE / 2) * CUBE_SIZE;
        // Generate height based on distance from center (creates a pattern)
        const distFromCenter = Math.sqrt(
            Math.pow(i - GRID_SIZE / 2, 2) + 
            Math.pow(j - GRID_SIZE / 2, 2)
        );
        const maxDist = Math.sqrt(Math.pow(GRID_SIZE / 2, 2) * 2);
        const normalizedDist = distFromCenter / maxDist;
        // Create a wave pattern
        const height = Math.sin(normalizedDist * Math.PI * 4) * 0.3 + 
                      Math.cos((i + j) * 0.3) * 0.2 + 0.1;
        
        const cubeVertices = createCube(x, y, BASE_Z, CUBE_SIZE, height);
        const vertexOffset = vs.length;
        vs.push(...cubeVertices);
        fs.push(...createCubeFaces(vertexOffset));
    }
}