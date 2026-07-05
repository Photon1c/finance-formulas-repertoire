const BACKGROUND = "#101010"
const FOREGROUND = "#50FF50"

const game = document.getElementById("game");
const ctx = game.getContext("2d")

// Make canvas fit the screen
function resizeCanvas() {
    game.width = window.innerWidth;
    game.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function clear() {
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, game.width, game.height)
}

function line(p1, p2) {
    // Check if both points are valid (not infinity/NaN and within reasonable bounds)
    if (!isFinite(p1.x) || !isFinite(p1.y) || !isFinite(p2.x) || !isFinite(p2.y)) {
        return;
    }
    // Clip to screen bounds with some margin
    const margin = 100;
    if ((p1.x < -margin && p2.x < -margin) || 
        (p1.x > game.width + margin && p2.x > game.width + margin) ||
        (p1.y < -margin && p2.y < -margin) ||
        (p1.y > game.height + margin && p2.y > game.height + margin)) {
        return;
    }
    
    ctx.lineWidth = 2;
    ctx.strokeStyle = FOREGROUND
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
}

function screen(p) {
    // Normalize from -1..1 to screen coordinates
    return {
        x: (p.x + 1) / 2 * game.width,
        y: (1 - (p.y + 1) / 2) * game.height,
    }
}

function project({x, y, z}, scale = 1) {
    // Ensure z is always positive and large enough to avoid division issues
    const minZ = 0.1;
    const safeZ = Math.max(z, minZ);
    return {
        x: (x / safeZ) * scale,
        y: (y / safeZ) * scale,
    }
}

const FPS = 60;

function translate_z({x, y, z}, dz) {
    return {x, y, z: z + dz};
}

function rotate_xz({x, y, z}, angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return {
        x: x*c - z*s,
        y,
        z: x*s + z*c,
    };
}

// Calculate bounds to center the structure
function calculateBounds() {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    
    for (const v of vs) {
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
        minZ = Math.min(minZ, v.z);
        maxZ = Math.max(maxZ, v.z);
    }
    
    return {
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2,
        centerZ: (minZ + maxZ) / 2,
        sizeX: maxX - minX,
        sizeY: maxY - minY,
        sizeZ: maxZ - minZ,
    };
}

const bounds = calculateBounds();
// Set camera distance to fit the structure
const maxSize = Math.max(bounds.sizeX, bounds.sizeY, bounds.sizeZ);
const dz = maxSize * 1.8;  // Distance to view the whole structure
const projectionScale = 0.8;  // Scale factor to fit screen nicely
let angle = 0;

// Center the structure at origin
const centeredVs = vs.map(v => ({
    x: v.x - bounds.centerX,
    y: v.y - bounds.centerY,
    z: v.z - bounds.centerZ
}));

function frame() {
    const dt = 1/FPS;
    // Much slower rotation
    angle += Math.PI * dt / 8;  // About 22.5 degrees per second
    clear()
    
    for (const f of fs) {
        for (let i = 0; i < f.length; ++i) {
            const a = centeredVs[f[i]];
            const b = centeredVs[f[(i+1)%f.length]];
            
            // Rotate vertices
            const rotatedA = rotate_xz(a, angle);
            const rotatedB = rotate_xz(b, angle);
            
            // Translate and project
            const translatedA = translate_z(rotatedA, dz);
            const translatedB = translate_z(rotatedB, dz);
            const projectedA = project(translatedA, projectionScale);
            const projectedB = project(translatedB, projectionScale);
            
            // Convert to screen coordinates
            const screenA = screen(projectedA);
            const screenB = screen(projectedB);
            
            // Only draw if both points are in front of the camera (z > 0 after translation)
            if (translatedA.z > 0 && translatedB.z > 0) {
                line(screenA, screenB);
            }
        }
    }
    setTimeout(frame, 1000/FPS);
}
setTimeout(frame, 1000/FPS);
