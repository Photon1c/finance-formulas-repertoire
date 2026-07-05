// Load theme config
let theme = {
    background: "#000000",
    foreground: "#00FF88",
    accent: "#005522",
    grid: "#003311"
};

// Try to load config.json
async function loadTheme() {
    try {
        const response = await fetch('config.json');
        const config = await response.json();
        if (config.theme) {
            theme = config.theme;
            // Apply theme to UI
            document.body.style.color = theme.foreground;
            const hudPanels = document.querySelectorAll('.hud-panel');
            hudPanels.forEach(panel => {
                panel.style.borderColor = theme.foreground;
            });
        }
    } catch (e) {
        console.log('Using default theme');
    }
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Game state
const gameState = {
    // Aircraft state
    position: { x: 0, y: 50, z: -5000 },  // Start far back (5000 feet before mission start)
    rotation: { pitch: 0, yaw: 0, roll: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    speed: 0,  // knots
    altitude: 0,  // feet
    gForce: 1.0,
    prevPitch: 0,
    afterburner: false,  // Afterburner/booster state
    
    // Mission state
    missionTime: 0,  // seconds
    missionDistance: 0,  // nautical miles
    targetDistance: 27.5,  // nautical miles
    missionPhase: 'initializing',
    autoMode: true,
    
    // Camera
    camera: {
        position: { x: 0, y: 10, z: 0 },
        target: { x: 0, y: 0, z: 0 },
        mode: 'third'  // 'first' or 'third'
    },
    
    // Terrain
    terrain: [],
    elevatedFeatures: [],  // Hills, ridges, structures
    locationSites: [],  // Flashing red location sites
    lastTerrainZ: -5000,  // Track last generated terrain Z position
    
    // Threats
    samSites: [],
    missiles: [],  // Enemy missiles
    playerMissiles: [],  // Player-fired missiles
    lastMissileFire: 0,  // Cooldown timer
    
    // Mission waypoints
    waypoints: [],
    currentWaypoint: 0,
    
    // Clouds
    clouds: [],
    
    // Missile statistics
    missilesFired: 0,
    targetsDestroyed: 0,
    
    // HUD visibility
    detailedHUDVisible: false
};

// Make canvas fit screen
function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function clear() {
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function line(p1, p2, color = theme.foreground, width = 2) {
    if (!isFinite(p1.x) || !isFinite(p1.y) || !isFinite(p2.x) || !isFinite(p2.y)) {
        return;
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
}

// 3D to 2D projection with proper sky perspective
function project3D({x, y, z}, camera) {
    // Relative position from camera
    const relX = x - camera.position.x;
    const relY = y - camera.position.y;
    const relZ = z - camera.position.z;
    
    if (relZ <= 0) return null;
    
    // Perspective with horizon line - sky appears higher up (wider FOV)
    // Adjust perspective scale based on camera mode for better third-person zoom
    const basePerspective = gameState.camera.mode === 'third' ? 800 : 1400;  // Much more zoomed out in third person
    const perspective = basePerspective / relZ;
    const horizonY = canvas.height * 0.4;  // Horizon at 40% from top (gives sky feeling)
    
    return {
        x: canvas.width / 2 + relX * perspective,
        y: horizonY - relY * perspective,  // Objects above horizon are negative Y, so subtract
        depth: relZ
    };
}

// Create F-18 wireframe model (more realistic)
// Coordinate system: X=left/right, Y=up/down, Z=forward/backward (nose points in +Z direction)
function createF18() {
    const length = 3.5;  // Total length (in Z direction)
    const width = 2.2;   // Wing span (in X direction)
    const height = 0.9;  // Body height (in Y direction)
    
    return {
        vertices: [
            // Nose - more pointed and realistic (pointing forward in +Z)
            {x: 0, y: 0, z: length/2},  // 0: nose tip (forward)
            {x: 0, y: 0.15, z: length/2 - 0.3},  // 1: nose top
            {x: 0, y: -0.15, z: length/2 - 0.3},  // 2: nose bottom
            {x: 0.1, y: 0.25, z: length/2 - 0.6},  // 3: nose side right
            {x: -0.1, y: 0.25, z: length/2 - 0.6},  // 4: nose side left
            
            // Cockpit and canopy
            {x: 0, y: 0.35, z: length/2 - 1.2},  // 5: canopy front
            {x: 0, y: 0.6, z: length/2 - 1.5},  // 6: canopy top
            {x: 0, y: 0.4, z: length/2 - 1.8},  // 7: canopy rear
            {x: 0.2, y: 0.35, z: length/2 - 1.5},  // 8: canopy right
            {x: -0.2, y: 0.35, z: length/2 - 1.5},  // 9: canopy left
            
            // Main body and fuselage
            {x: 0, y: 0, z: 0.5},  // 10: body front
            {x: 0, y: 0, z: 0},  // 11: body center
            {x: 0, y: 0, z: -0.8},  // 12: body rear
            
            // Wings - main wing (span in X direction)
            {x: width/2, y: 0, z: -0.3},  // 13: right wing tip
            {x: -width/2, y: 0, z: -0.3},  // 14: left wing tip
            {x: width/2 * 0.7, y: 0, z: 0.4},  // 15: right wing front
            {x: -width/2 * 0.7, y: 0, z: 0.4},  // 16: left wing front
            {x: width/2 * 0.5, y: 0, z: -0.8},  // 17: right wing rear
            {x: -width/2 * 0.5, y: 0, z: -0.8},  // 18: left wing rear
            
            // Twin vertical stabilizers (tails) - pointing up in Y
            {x: 0.35, y: 0.1, z: -length/2 + 0.4},  // 19: right tail base
            {x: 0.35, y: 1.2, z: -length/2 + 0.4},  // 20: right tail top
            {x: 0.35, y: 0.1, z: -length/2 + 0.2},  // 21: right tail front
            {x: 0.35, y: 0.1, z: -length/2 + 0.6},  // 22: right tail back
            
            {x: -0.35, y: 0.1, z: -length/2 + 0.4},  // 23: left tail base
            {x: -0.35, y: 1.2, z: -length/2 + 0.4},  // 24: left tail top
            {x: -0.35, y: 0.1, z: -length/2 + 0.2},  // 25: left tail front
            {x: -0.35, y: 0.1, z: -length/2 + 0.6},  // 26: left tail back
            
            // Horizontal stabilizers (tail wings) - span in X
            {x: 0.6, y: 0.2, z: -length/2 + 0.5},  // 27: right tail wing tip
            {x: -0.6, y: 0.2, z: -length/2 + 0.5},  // 28: left tail wing tip
            
            // Engine intakes
            {x: 0.45, y: -0.2, z: 0.9},  // 29: right intake front
            {x: 0.45, y: -0.2, z: 0.2},  // 30: right intake rear
            {x: -0.45, y: -0.2, z: 0.9},  // 31: left intake front
            {x: -0.45, y: -0.2, z: 0.2},  // 32: left intake rear
            
            // Tail section
            {x: 0, y: 0, z: -length/2},  // 33: tail end
            {x: 0, y: 0.3, z: -length/2},  // 34: tail top
        ],
        edges: [
            // Nose structure
            [0, 1], [0, 2], [1, 3], [1, 4], [2, 3], [2, 4],
            [3, 5], [4, 5],
            
            // Cockpit/canopy
            [5, 6], [6, 7], [5, 8], [5, 9], [8, 6], [9, 6],
            [7, 10],
            
            // Fuselage
            [10, 11], [11, 12], [12, 33], [33, 34], [34, 7],
            
            // Main wings
            [11, 13], [11, 14], [10, 15], [10, 16],
            [13, 15], [14, 16], [13, 17], [14, 18], [17, 12], [18, 12],
            [15, 17], [16, 18],  // Wing trailing edge
            
            // Twin vertical stabilizers
            [19, 20], [21, 20], [22, 20], [19, 21], [19, 22],
            [23, 24], [25, 24], [26, 24], [23, 25], [23, 26],
            [19, 12], [23, 12],  // Connect to body
            
            // Horizontal tail stabilizers
            [12, 27], [12, 28], [27, 22], [28, 26],
            
            // Engine intakes
            [5, 29], [29, 30], [30, 11],
            [5, 31], [31, 32], [32, 11],
        ]
    };
}

const f18 = createF18();

// Input handling
const keys = {};
window.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    
    // Toggle auto mode with M key
    if (e.key.toLowerCase() === 'm') {
        gameState.autoMode = !gameState.autoMode;
    }
    
    // Toggle camera view with V key
    if (e.key.toLowerCase() === 'v') {
        gameState.camera.mode = gameState.camera.mode === 'first' ? 'third' : 'first';
    }
    
    // Fire missile with Spacebar
    if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Space') {
        e.preventDefault();
        firePlayerMissile();
    }
});

window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
});

// Generate clouds (wider field)
function generateClouds() {
    const numClouds = 150;  // More clouds
    const totalDistance = 27.5 * 6076;
    const cloudHeightMin = 150;  // Minimum cloud height
    const cloudHeightMax = 350;  // Maximum cloud height (wider range)
    const cloudWidth = 600;  // Much wider field of view
    
    gameState.clouds = [];
    for (let i = 0; i < numClouds; i++) {
        const z = Math.random() * (totalDistance + 15000) - 5000;  // Extended range
        const x = (Math.random() - 0.5) * cloudWidth;  // Much wider spread
        const y = cloudHeightMin + Math.random() * (cloudHeightMax - cloudHeightMin);
        
        gameState.clouds.push({
            x: x,
            y: y,
            z: z,
            size: 50 + Math.random() * 80,  // Larger clouds
            density: 0.3 + Math.random() * 0.4,
            vertices: [],
            generated: false
        });
    }
}

// Generate cloud shape (wireframe cloud)
function generateCloudShape(cloud) {
    if (cloud.generated) return;
    
    const numPoints = 12;
    cloud.vertices = [];
    
    // Create a more organic cloud shape
    for (let i = 0; i < numPoints; i++) {
        const angle = (i / numPoints) * Math.PI * 2;
        const radiusVariation = 0.6 + Math.random() * 0.4;
        const radius = cloud.size * radiusVariation;
        
        cloud.vertices.push({
            x: cloud.x + Math.cos(angle) * radius,
            y: cloud.y + Math.sin(angle) * radius * 0.4,  // Flatten vertically (clouds are wider than tall)
            z: cloud.z + (Math.random() - 0.5) * cloud.size * 0.4
        });
    }
    
    cloud.generated = true;
}

// Draw clouds
function drawClouds() {
    // Sort clouds by depth for proper rendering (wider visibility)
    const visibleClouds = gameState.clouds
        .filter(cloud => {
            const dist = Math.abs(cloud.z - gameState.position.z);
            const lateralDist = Math.abs(cloud.x - gameState.position.x);
            return dist < 3000 && lateralDist < 400 && cloud.y > gameState.position.y - 100;  // Wider field, more clouds visible
        })
        .sort((a, b) => {
            // Sort by distance (farthest first)
            return Math.abs(b.z - gameState.position.z) - Math.abs(a.z - gameState.position.z);
        });
    
    visibleClouds.forEach(cloud => {
        // Only generate shape when needed
        if (!cloud.generated) {
            generateCloudShape(cloud);
        }
        
        // Draw cloud wireframe
        ctx.strokeStyle = theme.grid;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 5]);
        
        // Draw cloud outline
        let visiblePoints = 0;
        for (let i = 0; i < cloud.vertices.length; i++) {
            const v1 = project3D(cloud.vertices[i], gameState.camera);
            const v2 = project3D(cloud.vertices[(i + 1) % cloud.vertices.length], gameState.camera);
            
            if (v1 && v2 && v1.y > 0 && v1.y < canvas.height) {
                line(v1, v2, theme.grid, 1);
                visiblePoints++;
            }
        }
        
        // Draw some internal structure (only if cloud is visible)
        if (visiblePoints > 0) {
            for (let i = 0; i < cloud.vertices.length; i += 3) {
                const v1 = project3D(cloud.vertices[i], gameState.camera);
                const v2 = project3D(cloud.vertices[(i + 3) % cloud.vertices.length], gameState.camera);
                
                if (v1 && v2 && v1.y > 0 && v1.y < canvas.height) {
                    line(v1, v2, theme.accent, 0.5);
                }
            }
        }
        
        ctx.setLineDash([]);
    });
}

// Manual flight controls
function updateManualControls(dt) {
    const controlSensitivity = 2.0;
    const pitchRate = 0.02;
    const rollRate = 0.03;
    const yawRate = 0.015;
    
    // Afterburner/booster (Shift key)
    gameState.afterburner = keys['shift'] || false;
    
    // Pitch (nose up/down) - W/S or Arrow Up/Down
    if (keys['w'] || keys['arrowup']) {
        gameState.rotation.pitch += pitchRate;
    }
    if (keys['s'] || keys['arrowdown']) {
        gameState.rotation.pitch -= pitchRate;
    }
    
    // Roll (banking) - A/D or Arrow Left/Right
    if (keys['a'] || keys['arrowleft']) {
        gameState.rotation.roll -= rollRate;
    }
    if (keys['d'] || keys['arrowright']) {
        gameState.rotation.roll += rollRate;
    }
    
    // Yaw (turning) - Q/E
    if (keys['q']) {
        gameState.rotation.yaw -= yawRate;
    }
    if (keys['e']) {
        gameState.rotation.yaw += yawRate;
    }
    
    // Clamp rotations
    gameState.rotation.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, gameState.rotation.pitch));
    gameState.rotation.roll = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, gameState.rotation.roll));
    
    // Maintain minimum speed (stall speed)
    if (gameState.speed < 300) {
        gameState.speed = 300;  // Minimum 300 knots
    }
    
    // Afterburner boost
    const baseSpeed = gameState.speed;
    const afterburnerBoost = gameState.afterburner ? 200 : 0;  // 200 knot boost
    gameState.speed = baseSpeed + afterburnerBoost;
    
    // Apply physics based on rotation
    const speed = gameState.speed * 0.028;  // Convert knots to units/sec
    
    // Forward velocity based on pitch and yaw
    gameState.velocity.x = Math.sin(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch) * speed;
    gameState.velocity.y = -Math.sin(gameState.rotation.pitch) * speed;  // Negative because up is positive Y
    gameState.velocity.z = Math.cos(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch) * speed;
    
    // Update position
    gameState.position.x += gameState.velocity.x * dt * 60;
    gameState.position.y += gameState.velocity.y * dt * 60;
    gameState.position.z += gameState.velocity.z * dt * 60;
    
    // Update speed display
    const unitsPerSecToKnots = 1 / 0.028;
    const actualSpeed = Math.sqrt(gameState.velocity.x*gameState.velocity.x + 
                                   gameState.velocity.y*gameState.velocity.y + 
                                   gameState.velocity.z*gameState.velocity.z);
    gameState.speed = actualSpeed * unitsPerSecToKnots;
    
    // Calculate G-force
    const pitchChange = Math.abs(gameState.rotation.pitch - (gameState.prevPitch || 0)) / dt;
    gameState.prevPitch = gameState.rotation.pitch;
    gameState.gForce = 1.0 + Math.abs(gameState.rotation.pitch) * 3 + pitchChange * 2;
    gameState.gForce = Math.min(gameState.gForce, 12.5);
    
    // Update mission stats
    gameState.altitude = gameState.position.y * 100;
    gameState.missionTime += dt;
    const traveledFeet = Math.max(0, gameState.position.z);
    gameState.missionDistance = traveledFeet / 6076;
}

// Rotate point around origin
function rotatePoint({x, y, z}, pitch, yaw, roll) {
    // Apply rotations in order: pitch (X), yaw (Y), roll (Z)
    let px = x, py = y, pz = z;
    
    // Pitch (rotation around X)
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const py_pitch = py * cosP - pz * sinP;
    const pz_pitch = py * sinP + pz * cosP;
    py = py_pitch;
    pz = pz_pitch;
    
    // Yaw (rotation around Y)
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const px_yaw = px * cosY + pz * sinY;
    const pz_yaw = -px * sinY + pz * cosY;
    px = px_yaw;
    pz = pz_yaw;
    
    // Roll (rotation around Z)
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const px_roll = px * cosR - py * sinR;
    const py_roll = px * sinR + py * cosR;
    px = px_roll;
    py = py_roll;
    
    return {x: px, y: py, z: pz};
}

// Draw afterburner/booster jet spray
function drawAfterburner() {
    if (!gameState.afterburner) return;
    
    // Calculate engine positions (back of aircraft)
    const enginePos1 = {x: 0.45, y: -0.2, z: -1.5};  // Right engine
    const enginePos2 = {x: -0.45, y: -0.2, z: -1.5}; // Left engine
    
    // Rotate engine positions
    const rot1 = rotatePoint(enginePos1, gameState.rotation.pitch, gameState.rotation.yaw, gameState.rotation.roll);
    const rot2 = rotatePoint(enginePos2, gameState.rotation.pitch, gameState.rotation.yaw, gameState.rotation.roll);
    
    // Calculate exhaust direction (opposite to forward direction)
    const exhaustLength = 3.0;
    const exhaustAngle = Math.atan2(
        Math.sin(gameState.rotation.yaw),
        Math.cos(gameState.rotation.yaw)
    );
    const exhaustPitch = gameState.rotation.pitch;
    
    // Create exhaust particles
    const numParticles = 15;
    for (let i = 0; i < numParticles; i++) {
        const t = i / numParticles;
        const particleLength = exhaustLength * (0.3 + t * 0.7);
        const spread = (Math.random() - 0.5) * 0.4;
        
        // Right engine exhaust
        const exhaust1Start = {
            x: gameState.position.x + rot1.x,
            y: gameState.position.y + rot1.y,
            z: gameState.position.z + rot1.z
        };
        const exhaust1End = {
            x: exhaust1Start.x - Math.sin(exhaustAngle) * particleLength + spread,
            y: exhaust1Start.y - Math.sin(exhaustPitch) * particleLength * 0.5 + spread * 0.5,
            z: exhaust1Start.z - Math.cos(exhaustAngle) * particleLength
        };
        
        // Left engine exhaust
        const exhaust2Start = {
            x: gameState.position.x + rot2.x,
            y: gameState.position.y + rot2.y,
            z: gameState.position.z + rot2.z
        };
        const exhaust2End = {
            x: exhaust2Start.x - Math.sin(exhaustAngle) * particleLength + spread,
            y: exhaust2Start.y - Math.sin(exhaustPitch) * particleLength * 0.5 + spread * 0.5,
            z: exhaust2Start.z - Math.cos(exhaustAngle) * particleLength
        };
        
        // Draw exhaust trails
        const p1 = project3D(exhaust1Start, gameState.camera);
        const p1End = project3D(exhaust1End, gameState.camera);
        const p2 = project3D(exhaust2Start, gameState.camera);
        const p2End = project3D(exhaust2End, gameState.camera);
        
        // Varying colors for heat effect
        const intensity = 0.6 + Math.random() * 0.4;
        const color = `rgba(${255 * intensity}, ${136 * intensity}, ${136 * intensity}, ${0.8 + t * 0.2})`;
        
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 + t * 2;
        
        if (p1 && p1End) {
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p1End.x, p1End.y);
            ctx.stroke();
        }
        
        if (p2 && p2End) {
            ctx.beginPath();
            ctx.moveTo(p2.x, p2.y);
            ctx.lineTo(p2End.x, p2End.y);
            ctx.stroke();
        }
    }
    
    // Reset stroke style
    ctx.strokeStyle = theme.foreground;
}

// Draw aircraft
function drawAircraft() {
    // Only draw aircraft in third person view (not in first person)
    if (gameState.camera.mode === 'first') {
        // In first person, only draw afterburner if visible
        drawAfterburner();
        return;
    }
    
    // Third person view: draw full aircraft
    f18.edges.forEach(([i1, i2]) => {
        const v1 = f18.vertices[i1];
        const v2 = f18.vertices[i2];
        
        const rot1 = rotatePoint(v1, gameState.rotation.pitch, gameState.rotation.yaw, gameState.rotation.roll);
        const rot2 = rotatePoint(v2, gameState.rotation.pitch, gameState.rotation.yaw, gameState.rotation.roll);
        
        const p1 = project3D({
            x: gameState.position.x + rot1.x,
            y: gameState.position.y + rot1.y,
            z: gameState.position.z + rot1.z
        }, gameState.camera);
        
        const p2 = project3D({
            x: gameState.position.x + rot2.x,
            y: gameState.position.y + rot2.y,
            z: gameState.position.z + rot2.z
        }, gameState.camera);
        
        if (p1 && p2) {
            line(p1, p2, theme.foreground, 2);
        }
    });
    
    // Draw afterburner effect
    drawAfterburner();
}

// Procedural terrain generation - generates infinite terrain chunks
function generateTerrainChunk(startZ, endZ) {
    const segmentLength = 50;  // Segment length
    const valleyWidth = 80;
    const numSegments = Math.ceil((endZ - startZ) / segmentLength);
    
    const newTerrain = [];
    const newFeatures = [];
    const newSites = [];
    
    for (let i = 0; i < numSegments; i++) {
        const z = startZ + i * segmentLength;
        const seed = Math.floor(z / 100);  // Use seed for consistent procedural generation
        
        // Procedural height map using seeded random
        const noise1 = Math.sin(seed * 0.1) * 15;
        const noise2 = Math.cos(seed * 0.05) * 10;
        const noise3 = Math.sin(seed * 0.15) * 8;
        const baseElevation = noise1 + noise2 + noise3;
        
        const currentWidth = valleyWidth * (0.7 + Math.sin(seed * 0.02) * 0.3);
        const xVariation = Math.sin(seed * 0.08) * 5;
        const floorY = baseElevation;
        
        // Valley floor
        newTerrain.push({
            type: 'floor',
            left: {x: -currentWidth/2 + xVariation, y: floorY, z: z},
            right: {x: currentWidth/2 + xVariation, y: floorY, z: z}
        });
        
        // Valley walls
        const wallHeight = 60 + Math.sin(seed * 0.1) * 40 + Math.cos(seed * 0.07) * 25;
        newTerrain.push({
            type: 'leftWall',
            bottom: {x: -currentWidth/2 + xVariation, y: floorY, z: z},
            top: {x: -currentWidth/2 + xVariation, y: floorY + wallHeight, z: z}
        });
        newTerrain.push({
            type: 'rightWall',
            bottom: {x: currentWidth/2 + xVariation, y: floorY, z: z},
            top: {x: currentWidth/2 + xVariation, y: floorY + wallHeight, z: z}
        });
        
        // Procedural mountains outside valley (every 6 segments)
        if (i % 6 === 0) {
            const side = (seed % 2 === 0) ? 1 : -1;
            const mountainX = side * (currentWidth/2 + 20 + (seed % 30));
            const mountainHeight = 80 + (seed % 120);  // Taller mountains
            const mountainBase = 15 + (seed % 25);
            
            newFeatures.push({
                type: 'mountain',
                x: mountainX + xVariation,
                y: floorY,
                z: z,
                height: mountainHeight,
                baseWidth: mountainBase,
                seed: seed
            });
        }
        
        // Hills inside/around valley
        if (i % 8 === 0) {
            const side = (seed % 3 === 0) ? 1 : -1;
            const hillX = side * (currentWidth/2 * 0.7 + (seed % 15));
            newFeatures.push({
                type: 'hill',
                x: hillX + xVariation,
                y: floorY,
                z: z,
                height: 20 + (seed % 40),
                width: 6 + (seed % 12),
                seed: seed
            });
        }
        
        // Flashing red location sites (every 25 segments)
        if (i % 25 === 0) {
            const siteSeed = seed % 1000;  // Use seed for deterministic placement
            const siteX = ((siteSeed % 100) / 100 - 0.5) * currentWidth * 0.8 + xVariation;
            newSites.push({
                x: siteX,
                y: floorY + 3,
                z: z,
                flashPhase: (siteSeed % 100) / 100 * Math.PI * 2,  // Deterministic phase
                seed: seed
            });
        }
    }
    
    return { terrain: newTerrain, features: newFeatures, sites: newSites };
}

// Initialize terrain
function generateTerrain() {
    const initialZ = -5000;
    const initialChunk = generateTerrainChunk(initialZ, initialZ + 5000);
    gameState.terrain = initialChunk.terrain;
    gameState.elevatedFeatures = initialChunk.features;
    gameState.locationSites = initialChunk.sites;
    gameState.lastTerrainZ = initialZ + 5000;
}

// Update infinite terrain - generate ahead, remove behind
function updateInfiniteTerrain() {
    const viewDistance = 3000;  // How far ahead to generate
    const cleanupDistance = 1000;  // How far behind to keep
    
    const playerZ = gameState.position.z;
    const aheadZ = playerZ + viewDistance;
    const behindZ = playerZ - cleanupDistance;
    
    // Generate new terrain ahead
    if (aheadZ > gameState.lastTerrainZ) {
        const newChunk = generateTerrainChunk(gameState.lastTerrainZ, aheadZ);
        gameState.terrain.push(...newChunk.terrain);
        gameState.elevatedFeatures.push(...newChunk.features);
        gameState.locationSites.push(...newChunk.sites);
        gameState.lastTerrainZ = aheadZ;
    }
    
    // Remove old terrain behind player
    gameState.terrain = gameState.terrain.filter(segment => {
        const z = segment.left?.z ?? segment.bottom?.z ?? -Infinity;
        return z > behindZ;
    });
    
    gameState.elevatedFeatures = gameState.elevatedFeatures.filter(feature => {
        return feature.z > behindZ;
    });
    
    gameState.locationSites = gameState.locationSites.filter(site => {
        return site.z > behindZ;
    });
}

// Draw terrain
function drawTerrain() {
    // Draw valley floor and walls
    gameState.terrain.forEach(segment => {
        if (segment.type === 'floor') {
            const p1 = project3D(segment.left, gameState.camera);
            const p2 = project3D(segment.right, gameState.camera);
            if (p1 && p2) {
                line(p1, p2, theme.accent, 1);
            }
        } else {
            const p1 = project3D(segment.bottom, gameState.camera);
            const p2 = project3D(segment.top, gameState.camera);
            if (p1 && p2) {
                line(p1, p2, theme.grid, 1);
            }
        }
    });
    
    // Draw elevated features (hills, ridges, plateaus, mountains)
    gameState.elevatedFeatures.forEach(feature => {
        if (feature.z > gameState.position.z + 150 || feature.z < gameState.position.z - 50) return;
        
        if (feature.type === 'mountain') {
            // Draw mountain as layered triangles/pyramid
            const base = project3D({x: feature.x, y: feature.y, z: feature.z}, gameState.camera);
            const top = project3D({x: feature.x, y: feature.y + feature.height, z: feature.z}, gameState.camera);
            
            // Base corners
            const frontLeft = project3D({x: feature.x - feature.baseWidth/2, y: feature.y, z: feature.z + feature.baseWidth/2}, gameState.camera);
            const frontRight = project3D({x: feature.x + feature.baseWidth/2, y: feature.y, z: feature.z + feature.baseWidth/2}, gameState.camera);
            const backLeft = project3D({x: feature.x - feature.baseWidth/2, y: feature.y, z: feature.z - feature.baseWidth/2}, gameState.camera);
            const backRight = project3D({x: feature.x + feature.baseWidth/2, y: feature.y, z: feature.z - feature.baseWidth/2}, gameState.camera);
            
            if (base && top) {
                // Draw base
                if (frontLeft && frontRight) line(base, frontLeft, theme.foreground, 2);
                if (frontRight && backRight) line(base, frontRight, theme.foreground, 2);
                if (backRight && backLeft) line(base, backRight, theme.foreground, 2);
                if (backLeft && frontLeft) line(base, backLeft, theme.foreground, 2);
                
                // Draw to top
                line(base, top, theme.foreground, 3);
                
                // Draw top edges
                if (frontLeft) line(top, frontLeft, theme.foreground, 2);
                if (frontRight) line(top, frontRight, theme.foreground, 2);
                if (backLeft) line(top, backLeft, theme.foreground, 2);
                if (backRight) line(top, backRight, theme.foreground, 2);
            }
        } else if (feature.type === 'hill') {
            // Draw hill as pyramid
            const base = project3D({x: feature.x, y: feature.y, z: feature.z}, gameState.camera);
            const top = project3D({x: feature.x, y: feature.y + feature.height, z: feature.z}, gameState.camera);
            const front = project3D({x: feature.x, y: feature.y, z: feature.z + feature.width/2}, gameState.camera);
            const back = project3D({x: feature.x, y: feature.y, z: feature.z - feature.width/2}, gameState.camera);
            const left = project3D({x: feature.x - feature.width/2, y: feature.y, z: feature.z}, gameState.camera);
            const right = project3D({x: feature.x + feature.width/2, y: feature.y, z: feature.z}, gameState.camera);
            
            if (base && top) {
                line(base, top, theme.foreground, 2);
                if (front) line(base, front, theme.foreground, 1);
                if (back) line(base, back, theme.foreground, 1);
                if (left) line(base, left, theme.foreground, 1);
                if (right) line(base, right, theme.foreground, 1);
            }
        } else if (feature.type === 'plateau') {
            // Draw plateau/mesa as a box
            const frontLeft = project3D({x: feature.x - feature.width/2, y: feature.y, z: feature.z}, gameState.camera);
            const frontRight = project3D({x: feature.x + feature.width/2, y: feature.y, z: feature.z}, gameState.camera);
            const backLeft = project3D({x: feature.x - feature.width/2, y: feature.y, z: feature.z - feature.length}, gameState.camera);
            const backRight = project3D({x: feature.x + feature.width/2, y: feature.y, z: feature.z - feature.length}, gameState.camera);
            const topFrontLeft = project3D({x: feature.x - feature.width/2, y: feature.y + feature.height, z: feature.z}, gameState.camera);
            const topFrontRight = project3D({x: feature.x + feature.width/2, y: feature.y + feature.height, z: feature.z}, gameState.camera);
            const topBackLeft = project3D({x: feature.x - feature.width/2, y: feature.y + feature.height, z: feature.z - feature.length}, gameState.camera);
            const topBackRight = project3D({x: feature.x + feature.width/2, y: feature.y + feature.height, z: feature.z - feature.length}, gameState.camera);
            
            if (frontLeft && frontRight && backLeft && backRight) {
                // Base rectangle
                line(frontLeft, frontRight, theme.foreground, 1);
                line(backLeft, backRight, theme.foreground, 1);
                line(frontLeft, backLeft, theme.foreground, 1);
                line(frontRight, backRight, theme.foreground, 1);
                
                // Top rectangle
                if (topFrontLeft && topFrontRight && topBackLeft && topBackRight) {
                    line(topFrontLeft, topFrontRight, theme.foreground, 2);
                    line(topBackLeft, topBackRight, theme.foreground, 2);
                    line(topFrontLeft, topBackLeft, theme.foreground, 2);
                    line(topFrontRight, topBackRight, theme.foreground, 2);
                    
                    // Vertical edges
                    line(frontLeft, topFrontLeft, theme.foreground, 1);
                    line(frontRight, topFrontRight, theme.foreground, 1);
                    line(backLeft, topBackLeft, theme.foreground, 1);
                    line(backRight, topBackRight, theme.foreground, 1);
                }
            }
        } else if (feature.type === 'ridge') {
            // Draw ridge on wall
            const bottom = project3D({x: feature.x, y: feature.y, z: feature.z}, gameState.camera);
            const top = project3D({x: feature.x, y: feature.y + feature.height, z: feature.z}, gameState.camera);
            const front = project3D({x: feature.x, y: feature.y + feature.height * 0.5, z: feature.z + feature.width/2}, gameState.camera);
            const back = project3D({x: feature.x, y: feature.y + feature.height * 0.5, z: feature.z - feature.width/2}, gameState.camera);
            
            if (bottom && top) {
                line(bottom, top, theme.foreground, 2);
                if (front) line(bottom, front, theme.foreground, 1);
                if (back) line(bottom, back, theme.foreground, 1);
            }
        }
    });
    
    // Draw flashing red location sites
    drawLocationSites();
}

// Draw flashing red location sites
function drawLocationSites() {
    const flashSpeed = 0.1;
    const currentTime = gameState.missionTime;
    
    gameState.locationSites.forEach(site => {
        if (site.z > gameState.position.z + 150 || site.z < gameState.position.z - 50) return;
        
        // Calculate flash intensity (0.3 to 1.0)
        const flash = 0.3 + (Math.sin(currentTime * flashSpeed + site.flashPhase) * 0.5 + 0.5) * 0.7;
        
        // Draw site as pyramid/tower
        const base = project3D({x: site.x, y: site.y, z: site.z}, gameState.camera);
        const top = project3D({x: site.x, y: site.y + 8, z: site.z}, gameState.camera);
        
        // Base corners
        const size = 2;
        const frontLeft = project3D({x: site.x - size, y: site.y, z: site.z + size}, gameState.camera);
        const frontRight = project3D({x: site.x + size, y: site.y, z: site.z + size}, gameState.camera);
        const backLeft = project3D({x: site.x - size, y: site.y, z: site.z - size}, gameState.camera);
        const backRight = project3D({x: site.x + size, y: site.y, z: site.z - size}, gameState.camera);
        
        if (base && top) {
            const redColor = `rgba(255, 0, 136, ${flash})`;
            ctx.strokeStyle = redColor;
            ctx.lineWidth = 2;
            
            // Draw base
            if (frontLeft && frontRight) {
                ctx.beginPath();
                ctx.moveTo(base.x, base.y);
                ctx.lineTo(frontLeft.x, frontLeft.y);
                ctx.lineTo(frontRight.x, frontRight.y);
                ctx.closePath();
                ctx.stroke();
            }
            
            // Draw to top
            ctx.beginPath();
            ctx.moveTo(base.x, base.y);
            ctx.lineTo(top.x, top.y);
            ctx.stroke();
            
            // Draw top edges
            if (frontLeft) {
                ctx.beginPath();
                ctx.moveTo(top.x, top.y);
                ctx.lineTo(frontLeft.x, frontLeft.y);
                ctx.stroke();
            }
            if (frontRight) {
                ctx.beginPath();
                ctx.moveTo(top.x, top.y);
                ctx.lineTo(frontRight.x, frontRight.y);
                ctx.stroke();
            }
            
            // Draw pulsing circle indicator
            ctx.strokeStyle = redColor;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(base.x, base.y, 8 * flash, 0, Math.PI * 2);
            ctx.stroke();
        }
    });
    
    // Reset stroke style
    ctx.strokeStyle = theme.foreground;
}

// Generate SAM sites along the valley
function generateSAMsites() {
    const totalDistance = 27.5 * 6076;  // Total distance in feet
    const numSites = 12;
    const spacing = totalDistance / (numSites + 1);
    
    for (let i = 0; i < numSites; i++) {
        const side = i % 2 === 0 ? 1 : -1;  // Alternate sides
        const offset = (Math.random() - 0.5) * 4;
        const z = (i + 1) * spacing;
        
        gameState.samSites.push({
            x: side * 12 + offset,
            y: 2,
            z: z,
            active: true,
            fired: false,
            fireTime: null,
            minRange: 500,  // Minimum engagement range
            maxRange: 2000  // Maximum engagement range
        });
    }
}

// Draw SAM sites
function drawSAMsites() {
    gameState.samSites.forEach((site, index) => {
        if (site.z > gameState.position.z + 50 || site.z < gameState.position.z - 20) return;
        
        // Simple pyramid representation
        const base = project3D({x: site.x, y: site.y, z: site.z}, gameState.camera);
        const top = project3D({x: site.x, y: site.y + 3, z: site.z}, gameState.camera);
        const left = project3D({x: site.x - 1, y: site.y, z: site.z}, gameState.camera);
        const right = project3D({x: site.x + 1, y: site.y, z: site.z}, gameState.camera);
        const front = project3D({x: site.x, y: site.y, z: site.z + 1}, gameState.camera);
        const back = project3D({x: site.x, y: site.y, z: site.z - 1}, gameState.camera);
        
        if (base && top) {
            line(base, top, site.active ? '#FF0088' : theme.accent, 2);
            if (left) line(base, left, site.active ? '#FF0088' : theme.accent, 1);
            if (right) line(base, right, site.active ? '#FF0088' : theme.accent, 1);
            if (front) line(base, front, site.active ? '#FF0088' : theme.accent, 1);
            if (back) line(base, back, site.active ? '#FF0088' : theme.accent, 1);
        }
    });
}

// Generate mission waypoints
// Mission: 27.5 NM in 2:30 at 660 knots (or 4:00 at 412.5 knots)
// Maverick's run: 27.5 NM in 2:15 at 733 knots
function generateWaypoints() {
    // Mission distance: 27.5 nautical miles = 50,930 meters ≈ 167,093 feet
    // At 660 knots (1,088 ft/s), 2:30 = 150 seconds
    // At 733 knots (1,238 ft/s), 2:15 = 135 seconds
    
    const totalDistance = 27.5 * 6076;  // Convert NM to feet
    const missionTime = 150;  // 2:30 in seconds
    const targetSpeed = 660;  // knots (Maverick would use 733)
    
    gameState.waypoints = [
        {x: 0, y: 50, z: -5000, speed: 480, description: 'Initial Approach', time: 0},
        {x: 0, y: 30, z: -2000, speed: 540, description: 'Enter Valley', time: 30},
        {x: 0, y: 20, z: 0, speed: targetSpeed, description: 'Accelerate to 660 KTS', time: 60},
        {x: 0, y: 15, z: totalDistance * 0.3, speed: targetSpeed, description: 'Low Level Run', time: 90},
        {x: 0, y: 12, z: totalDistance * 0.6, speed: targetSpeed, description: 'Mid Run - 10G Pull Coming', time: 120},
        {x: 0, y: 10, z: totalDistance * 0.85, speed: targetSpeed, description: 'Final Approach', time: 135},
        {x: 0, y: 35, z: totalDistance * 0.95, speed: targetSpeed, description: '10G Pull Up!', time: 145, gForce: 10},
        {x: 0, y: 50, z: totalDistance, speed: 480, description: 'Mission Complete', time: missionTime}
    ];
    
    gameState.targetDistance = 27.5;  // nautical miles
}

// Auto mode: follow waypoints
function updateAutoMode(dt) {
    if (gameState.waypoints.length === 0) return;
    
    const currentWP = gameState.waypoints[gameState.currentWaypoint];
    if (!currentWP) return;
    
    const dx = currentWP.x - gameState.position.x;
    const dy = currentWP.y - gameState.position.y;
    const dz = currentWP.z - gameState.position.z;
    
    const distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
    
    if (distance < 200) {  // Waypoint reached (200 feet tolerance)
        gameState.currentWaypoint++;
        if (gameState.currentWaypoint >= gameState.waypoints.length) {
            gameState.currentWaypoint = gameState.waypoints.length - 1;
            gameState.missionPhase = 'complete';
            return;
        }
    }
    
    const targetWP = gameState.waypoints[gameState.currentWaypoint];
    const targetDx = targetWP.x - gameState.position.x;
    const targetDy = targetWP.y - gameState.position.y;
    const targetDz = targetWP.z - gameState.position.z;
    
    // Target speed (convert knots to units per second)
    // 1 knot = 1.68781 ft/s, but we're using a simplified scale
    // For our coordinate system, we'll use a conversion factor
    const knotsToUnitsPerSec = 0.028;  // Rough conversion for visualization
    const targetSpeed = targetWP.speed * knotsToUnitsPerSec;
    
    // Calculate desired direction
    const distToWP = Math.sqrt(targetDx*targetDx + targetDy*targetDy + targetDz*targetDz);
    const dirX = distToWP > 0 ? targetDx / distToWP : 0;
    const dirY = distToWP > 0 ? targetDy / distToWP : 0;
    const dirZ = distToWP > 0 ? targetDz / distToWP : 0;
    
    // Smoothly accelerate to target speed
    const currentSpeedUnits = gameState.velocity.z;
    const speedDiff = targetSpeed - currentSpeedUnits;
    const acceleration = speedDiff * dt * 3;  // Acceleration rate
    gameState.velocity.z += acceleration;
    gameState.velocity.z = Math.min(gameState.velocity.z, targetSpeed);
    
    // Update position based on velocity
    gameState.position.x += dirX * gameState.velocity.z * dt * 60;
    gameState.position.y += dirY * gameState.velocity.z * dt * 60;
    gameState.position.z += dirZ * gameState.velocity.z * dt * 60;
    
    // Calculate pitch and yaw from direction
    gameState.rotation.pitch = Math.atan2(-dirY, Math.sqrt(dirX*dirX + dirZ*dirZ));
    gameState.rotation.yaw = Math.atan2(dirX, dirZ);
    
    // Calculate G-force based on pitch change rate (simplified)
    const pitchChange = Math.abs(gameState.rotation.pitch - (gameState.prevPitch || 0)) / dt;
    gameState.prevPitch = gameState.rotation.pitch;
    
    // Base G-force from pitch (pull-up/pull-down)
    if (targetWP.gForce) {
        gameState.gForce = targetWP.gForce;  // Override for 10G pull-up
    } else {
        gameState.gForce = 1.0 + Math.abs(gameState.rotation.pitch) * 3 + pitchChange * 2;
    }
    gameState.gForce = Math.min(gameState.gForce, 12.5);  // Max 12.5G (Maverick's limit)
    
    // Update mission stats
    const unitsPerSecToKnots = 1 / 0.028;  // Inverse of conversion above
    gameState.speed = gameState.velocity.z * unitsPerSecToKnots;
    gameState.altitude = gameState.position.y * 100;  // Rough conversion to feet
    gameState.missionTime += dt;
    
    // Calculate distance traveled (starting from z = 0)
    const traveledFeet = Math.max(0, gameState.position.z);
    gameState.missionDistance = traveledFeet / 6076;  // Convert to nautical miles
    
    // Check for waypoint time-based transitions
    const nextWP = gameState.waypoints[gameState.currentWaypoint];
    if (nextWP && gameState.missionTime >= nextWP.time && gameState.currentWaypoint < gameState.waypoints.length - 1) {
        if (nextWP.gForce) {
            gameState.gForce = nextWP.gForce;
        }
    }
    
    // Update mission phase
    if (targetWP) {
        gameState.missionPhase = targetWP.description;
        document.getElementById('mission-phase').textContent = targetWP.description;
        
        // Show waypoint info
        const wpInfo = `WP ${gameState.currentWaypoint + 1}/${gameState.waypoints.length} - Speed: ${targetWP.speed} KTS`;
        const wpElement = document.getElementById('waypoint-info');
        if (wpElement) {
            wpElement.textContent = wpInfo;
        }
    }
}

// Update camera to follow aircraft with proper perspective
function updateCamera() {
    if (gameState.camera.mode === 'first') {
        // First person view: camera at cockpit position
        const cockpitOffset = 0.5;  // Slightly forward from center
        const cockpitHeight = 0.6;  // At canopy height
        
        // Rotate cockpit offset based on aircraft orientation
        const cockpitOffsetRotated = rotatePoint(
            {x: 0, y: cockpitHeight, z: cockpitOffset},
            gameState.rotation.pitch,
            gameState.rotation.yaw,
            gameState.rotation.roll
        );
        
        gameState.camera.position.x = gameState.position.x + cockpitOffsetRotated.x;
        gameState.camera.position.y = gameState.position.y + cockpitOffsetRotated.y;
        gameState.camera.position.z = gameState.position.z + cockpitOffsetRotated.z;
        
        // Camera looks in the direction aircraft is pointing
        const lookAhead = 50;
        gameState.camera.target.x = gameState.position.x + Math.sin(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch) * lookAhead;
        gameState.camera.target.y = gameState.position.y - Math.sin(gameState.rotation.pitch) * lookAhead;
        gameState.camera.target.z = gameState.position.z + Math.cos(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch) * lookAhead;
    } else {
        // Third person view: camera behind and slightly above aircraft (zoomed out more)
        const followDistance = 45;  // Much further back for better view
        const followHeight = 15;  // Higher up
        
        // Calculate camera position behind aircraft
        const backOffset = rotatePoint(
            {x: 0, y: followHeight, z: -followDistance},
            gameState.rotation.pitch * 0.2,  // Smoother camera following
            gameState.rotation.yaw,
            gameState.rotation.roll * 0.1
        );
        
        gameState.camera.position.x = gameState.position.x + backOffset.x;
        gameState.camera.position.y = gameState.position.y + backOffset.y;
        gameState.camera.position.z = gameState.position.z + backOffset.z;
        
        // Camera looks ahead based on aircraft pitch/yaw (look further ahead)
        const lookAhead = 60;
        gameState.camera.target.x = gameState.position.x + Math.sin(gameState.rotation.yaw) * lookAhead;
        gameState.camera.target.y = gameState.position.y - Math.sin(gameState.rotation.pitch) * lookAhead;
        gameState.camera.target.z = gameState.position.z + Math.cos(gameState.rotation.yaw) * lookAhead;
    }
}

// Update detailed technical HUD
function updateDetailedHUD() {
    // Airspeed
    const speedElement = document.getElementById('det-speed');
    if (speedElement) {
        speedElement.textContent = Math.round(gameState.speed) + ' KTS';
        if (gameState.gForce > 8) speedElement.classList.add('warning');
        else speedElement.classList.remove('warning');
    }
    
    // Ground speed (horizontal velocity)
    const groundSpeedElement = document.getElementById('det-ground-speed');
    if (groundSpeedElement) {
        const groundSpeed = Math.sqrt(
            gameState.velocity.x * gameState.velocity.x + 
            gameState.velocity.z * gameState.velocity.z
        ) * 35;  // Rough conversion to knots
        groundSpeedElement.textContent = Math.round(groundSpeed) + ' KTS';
    }
    
    // Vertical speed
    const verticalSpeedElement = document.getElementById('det-vertical-speed');
    if (verticalSpeedElement) {
        const verticalSpeed = gameState.velocity.y * 35;  // Rough conversion
        verticalSpeedElement.textContent = (verticalSpeed > 0 ? '+' : '') + Math.round(verticalSpeed) + ' FPM';
    }
    
    // Altitude
    const altitudeElement = document.getElementById('det-altitude');
    if (altitudeElement) {
        altitudeElement.textContent = Math.round(gameState.altitude) + ' FT';
    }
    
    // Pitch (degrees)
    const pitchElement = document.getElementById('det-pitch');
    if (pitchElement) {
        const pitchDeg = (gameState.rotation.pitch * 180 / Math.PI).toFixed(1);
        pitchElement.textContent = pitchDeg + '°';
        if (Math.abs(gameState.rotation.pitch) > 0.7) pitchElement.classList.add('warning');
        else pitchElement.classList.remove('warning');
    }
    
    // Roll (degrees)
    const rollElement = document.getElementById('det-roll');
    if (rollElement) {
        const rollDeg = (gameState.rotation.roll * 180 / Math.PI).toFixed(1);
        rollElement.textContent = rollDeg + '°';
        if (Math.abs(gameState.rotation.roll) > 0.8) rollElement.classList.add('warning');
        else rollElement.classList.remove('warning');
    }
    
    // Yaw (degrees)
    const yawElement = document.getElementById('det-yaw');
    if (yawElement) {
        const yawDeg = (gameState.rotation.yaw * 180 / Math.PI).toFixed(1);
        yawElement.textContent = yawDeg + '°';
    }
    
    // G-force
    const gForceElement = document.getElementById('det-gforce');
    if (gForceElement) {
        gForceElement.textContent = gameState.gForce.toFixed(2) + ' G';
        if (gameState.gForce > 8) {
            gForceElement.classList.add('warning');
        } else {
            gForceElement.classList.remove('warning');
        }
    }
    
    // Afterburner
    const afterburnerElement = document.getElementById('det-afterburner');
    if (afterburnerElement) {
        afterburnerElement.textContent = gameState.afterburner ? 'ON' : 'OFF';
        if (gameState.afterburner) {
            afterburnerElement.classList.add('warning');
        } else {
            afterburnerElement.classList.remove('warning');
        }
    }
    
    // Throttle (estimated based on speed)
    const throttleElement = document.getElementById('det-throttle');
    if (throttleElement) {
        const throttle = Math.min(100, Math.round((gameState.speed / 660) * 100));
        throttleElement.textContent = throttle + '%';
    }
    
    // Position
    const posXElement = document.getElementById('det-pos-x');
    if (posXElement) posXElement.textContent = Math.round(gameState.position.x) + ' FT';
    const posYElement = document.getElementById('det-pos-y');
    if (posYElement) posYElement.textContent = Math.round(gameState.position.y) + ' FT';
    const posZElement = document.getElementById('det-pos-z');
    if (posZElement) posZElement.textContent = Math.round(gameState.position.z) + ' FT';
    
    // Missile stats
    const missilesFiredElement = document.getElementById('det-missiles-fired');
    if (missilesFiredElement) missilesFiredElement.textContent = gameState.missilesFired;
    const targetsDestroyedElement = document.getElementById('det-targets-destroyed');
    if (targetsDestroyedElement) targetsDestroyedElement.textContent = gameState.targetsDestroyed;
    
    // Accuracy
    const accuracyElement = document.getElementById('det-accuracy');
    if (accuracyElement) {
        const accuracy = gameState.missilesFired > 0 
            ? Math.round((gameState.targetsDestroyed / gameState.missilesFired) * 100) 
            : 0;
        accuracyElement.textContent = accuracy + '%';
    }
    
    // Missiles in flight
    const missilesFlightElement = document.getElementById('det-missiles-flight');
    if (missilesFlightElement) {
        missilesFlightElement.textContent = gameState.playerMissiles.length;
    }
}

// Update HUD
function updateHUD() {
    // Show speed with afterburner indicator
    let speedText = Math.round(gameState.speed).toString();
    if (gameState.afterburner) {
        speedText += ' 🔥';
    }
    document.getElementById('speed').textContent = speedText;
    document.getElementById('altitude').textContent = Math.round(gameState.altitude);
    
    // G-force display with warning
    const gForceElement = document.getElementById('gforce');
    gForceElement.textContent = gameState.gForce.toFixed(1);
    if (gameState.gForce > 8) {
        gForceElement.classList.add('warning');
        gForceElement.style.color = '#FF0088';
    } else {
        gForceElement.classList.remove('warning');
        gForceElement.style.color = theme.foreground;
    }
    
    document.getElementById('distance').textContent = gameState.missionDistance.toFixed(1);
    
    const minutes = Math.floor(gameState.missionTime / 60);
    const seconds = Math.floor(gameState.missionTime % 60);
    document.getElementById('time').textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    
    const remaining = gameState.targetDistance - gameState.missionDistance;
    document.getElementById('target-distance').textContent = remaining > 0 ? remaining.toFixed(1) : '0.0';
    
    const activeThreats = gameState.samSites.filter(s => s.active && !s.fired).length;
    document.getElementById('threats').textContent = activeThreats;
    
    document.getElementById('missiles').textContent = gameState.missiles.length;
    
    // Player missiles counter
    const playerMissilesElement = document.getElementById('player-missiles');
    if (playerMissilesElement) {
        playerMissilesElement.textContent = gameState.playerMissiles.length;
    }
    
    // Missile statistics
    const missilesFiredElement = document.getElementById('missiles-fired');
    if (missilesFiredElement) {
        missilesFiredElement.textContent = gameState.missilesFired;
    }
    const targetsHitElement = document.getElementById('targets-hit');
    if (targetsHitElement) {
        targetsHitElement.textContent = gameState.targetsDestroyed;
    }
    
    // Update detailed HUD if visible
    if (gameState.detailedHUDVisible) {
        updateDetailedHUD();
    }
    
    // Update mission status with view mode
    let statusText = gameState.autoMode ? 'AUTO MODE' : 'MANUAL MODE';
    statusText += ` | ${gameState.camera.mode.toUpperCase()} PERSON`;
    document.getElementById('mission-status').textContent = statusText;
}

// Fire player missile
function firePlayerMissile() {
    const currentTime = Date.now();
    // Infinite missiles for debugging (no cooldown)
    // Cooldown: 500ms between shots
    // if (currentTime - gameState.lastMissileFire < 500) return;
    
    gameState.lastMissileFire = currentTime;
    gameState.missilesFired++;
    
    // Calculate missile launch position (front of aircraft)
    const launchOffset = rotatePoint(
        {x: 0, y: 0, z: 1.5},  // Front of aircraft
        gameState.rotation.pitch,
        gameState.rotation.yaw,
        gameState.rotation.roll
    );
    
    // Find nearest location site as target
    let target = null;
    let nearestDistance = Infinity;
    
    gameState.locationSites.forEach(site => {
        const dx = site.x - gameState.position.x;
        const dy = site.y - gameState.position.y;
        const dz = site.z - gameState.position.z;
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
        
        // Only target sites ahead or nearby (within 2000 units)
        if (dz > -500 && dz < 2000 && dist < nearestDistance) {
            nearestDistance = dist;
            target = site;
        }
    });
    
    // Calculate initial forward direction
    let forwardX, forwardY, forwardZ;
    
    if (target) {
        // Direct missile toward target
        const dx = target.x - (gameState.position.x + launchOffset.x);
        const dy = target.y - (gameState.position.y + launchOffset.y);
        const dz = target.z - (gameState.position.z + launchOffset.z);
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
        
        forwardX = dx / dist;
        forwardY = dy / dist;
        forwardZ = dz / dist;
    } else {
        // Default forward direction if no target
        forwardX = Math.sin(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch);
        forwardY = -Math.sin(gameState.rotation.pitch);
        forwardZ = Math.cos(gameState.rotation.yaw) * Math.cos(gameState.rotation.pitch);
    }
    
    // Create advanced homing missile
    gameState.playerMissiles.push({
        x: gameState.position.x + launchOffset.x,
        y: gameState.position.y + launchOffset.y,
        z: gameState.position.z + launchOffset.z,
        vx: forwardX,
        vy: forwardY,
        vz: forwardZ,
        speed: 2000,  // Very fast player missile
        lifetime: 5.0,  // 5 second lifetime
        type: 'player',
        target: target,  // Store target for homing
        targetIndex: target ? gameState.locationSites.indexOf(target) : -1
    });
}

// Update missiles (enemy)
function updateMissiles(dt) {
    gameState.missiles.forEach((missile, index) => {
        // Move missile toward aircraft
        const dx = gameState.position.x - missile.x;
        const dy = gameState.position.y - missile.y;
        const dz = gameState.position.z - missile.z;
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
        
        if (dist < 50) {
            // Missile impact (for now, just remove)
            gameState.missiles.splice(index, 1);
            return;
        }
        
        // Move missile
        const speed = 1500 * dt;  // Fast missile
        missile.x += (dx / dist) * speed;
        missile.y += (dy / dist) * speed;
        missile.z += (dz / dist) * speed;
    });
    
    // Update player missiles with homing (iterate backwards to safely remove items)
    for (let index = gameState.playerMissiles.length - 1; index >= 0; index--) {
        const missile = gameState.playerMissiles[index];
        // Find nearest target if no target assigned or target was destroyed
        if (!missile.target || missile.targetIndex < 0 || missile.targetIndex >= gameState.locationSites.length) {
            let nearestDistance = Infinity;
            let nearestTarget = null;
            let nearestIndex = -1;
            
            gameState.locationSites.forEach((site, siteIndex) => {
                const dx = site.x - missile.x;
                const dy = site.y - missile.y;
                const dz = site.z - missile.z;
                const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
                
                // Target sites ahead or nearby (within 3000 units)
                if (dz > -500 && dz < 3000 && dist < nearestDistance) {
                    nearestDistance = dist;
                    nearestTarget = site;
                    nearestIndex = siteIndex;
                }
            });
            
            if (nearestTarget) {
                missile.target = nearestTarget;
                missile.targetIndex = nearestIndex;
            }
        }
        
        // Homing logic: guide missile toward target
        if (missile.target && missile.targetIndex >= 0 && missile.targetIndex < gameState.locationSites.length) {
            const target = gameState.locationSites[missile.targetIndex];
            
            // Re-verify target is still the same object
            if (target === missile.target) {
                // Calculate direction to target
                const dx = target.x - missile.x;
                const dy = target.y - missile.y;
                const dz = target.z - missile.z;
                const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
                
                // Check for hit
                if (dist < 15) {
                    // Target destroyed!
                    gameState.targetsDestroyed++;
                    // Remove target from location sites
                    gameState.locationSites.splice(missile.targetIndex, 1);
                    // Remove missile
                    gameState.playerMissiles.splice(index, 1);
                    continue;
                }
                
                // Homing guidance: gradually turn toward target
                const homingStrength = 0.15;  // How aggressively to turn
                const targetVx = dx / dist;
                const targetVy = dy / dist;
                const targetVz = dz / dist;
                
                // Blend current velocity with target direction
                missile.vx = missile.vx * (1 - homingStrength) + targetVx * homingStrength;
                missile.vy = missile.vy * (1 - homingStrength) + targetVy * homingStrength;
                missile.vz = missile.vz * (1 - homingStrength) + targetVz * homingStrength;
                
                // Normalize velocity vector
                const vMag = Math.sqrt(missile.vx*missile.vx + missile.vy*missile.vy + missile.vz*missile.vz);
                if (vMag > 0) {
                    missile.vx /= vMag;
                    missile.vy /= vMag;
                    missile.vz /= vMag;
                }
            } else {
                // Target was destroyed, clear reference
                missile.target = null;
                missile.targetIndex = -1;
            }
        }
        
        // Move missile forward
        const moveDist = missile.speed * dt;
        missile.x += missile.vx * moveDist;
        missile.y += missile.vy * moveDist;
        missile.z += missile.vz * moveDist;
        
        // Decrease lifetime
        missile.lifetime -= dt;
        
        // Remove if expired
        if (missile.lifetime <= 0) {
            gameState.playerMissiles.splice(index, 1);
        }
    }
}

// Check SAM firing logic
function updateSAMsites(dt) {
    gameState.samSites.forEach((site) => {
        if (!site.active || site.fired) return;
        
        const dx = gameState.position.x - site.x;
        const dy = gameState.position.y - site.y;
        const dz = gameState.position.z - site.z;
        const dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
        
        // Check if aircraft is in range and approaching
        if (dist > site.minRange && dist < site.maxRange && dz > 0) {
            // Fire missile with some probability
            if (Math.random() < 0.02 * dt * 60) {  // Low probability per frame
                site.fired = true;
                site.fireTime = gameState.missionTime;
                
                // Launch missile
                gameState.missiles.push({
                    x: site.x,
                    y: site.y + 2,
                    z: site.z,
                    vx: 0,
                    vy: 0,
                    vz: 0
                });
            }
        }
    });
}

// Draw missiles
function drawMissiles() {
    // Draw enemy missiles (red)
    gameState.missiles.forEach(missile => {
        const p1 = project3D(missile, gameState.camera);
        const p2 = project3D({
            x: missile.x,
            y: missile.y + 2,
            z: missile.z
        }, gameState.camera);
        
        if (p1 && p2) {
            line(p1, p2, '#FF0088', 3);
            
            // Draw small crosshair at missile position
            ctx.strokeStyle = '#FF0088';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p1.x - 5, p1.y);
            ctx.lineTo(p1.x + 5, p1.y);
            ctx.moveTo(p1.x, p1.y - 5);
            ctx.lineTo(p1.x, p1.y + 5);
            ctx.stroke();
        }
    });
    
    // Draw player missiles (green/cyan, more advanced looking)
    gameState.playerMissiles.forEach(missile => {
        const p1 = project3D(missile, gameState.camera);
        const p2 = project3D({
            x: missile.x + missile.vx * 0.5,
            y: missile.y + missile.vy * 0.5,
            z: missile.z + missile.vz * 0.5
        }, gameState.camera);
        
        if (p1 && p2) {
            // Bright green/cyan for player missiles
            line(p1, p2, theme.foreground, 4);
            
            // Draw advanced missile trail
            ctx.strokeStyle = theme.foreground;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p1.x - 6, p1.y);
            ctx.lineTo(p1.x + 6, p1.y);
            ctx.moveTo(p1.x, p1.y - 6);
            ctx.lineTo(p1.x, p1.y + 6);
            ctx.stroke();
            
            // Add glow effect
            ctx.strokeStyle = theme.accent;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, 8, 0, Math.PI * 2);
            ctx.stroke();
        }
    });
}

// Main update loop
function update(dt) {
    if (gameState.autoMode) {
        updateAutoMode(dt);
    } else {
        updateManualControls(dt);
    }
    updateInfiniteTerrain();  // Generate infinite terrain
    updateSAMsites(dt);
    updateMissiles(dt);
    updateCamera();
}

// Draw horizon/centerline with proper sky perspective
function drawHorizon() {
    const horizonY = canvas.height * 0.4;  // Horizon line (sky above, ground below)
    
    // Draw horizon line
    ctx.strokeStyle = theme.foreground;
    ctx.lineWidth = 2;
    ctx.setLineDash([15, 5]);
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(canvas.width, horizonY);
    ctx.stroke();
    ctx.setLineDash([]);
    
    // Draw sky gradient effect (subtle)
    ctx.fillStyle = 'rgba(0, 85, 34, 0.1)';
    ctx.fillRect(0, 0, canvas.width, horizonY);
    
    // Draw ground gradient effect
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, horizonY, canvas.width, canvas.height - horizonY);
}

// Draw HUD reticle (crosshair)
function drawReticle() {
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    ctx.strokeStyle = theme.foreground;
    ctx.lineWidth = 2;
    
    // Center crosshair
    const size = 30;
    ctx.beginPath();
    ctx.moveTo(centerX - size, centerY);
    ctx.lineTo(centerX + size, centerY);
    ctx.moveTo(centerX, centerY - size);
    ctx.lineTo(centerX, centerY + size);
    ctx.stroke();
    
    // Outer circle
    ctx.beginPath();
    ctx.arc(centerX, centerY, 50, 0, Math.PI * 2);
    ctx.stroke();
}

// Main render loop
function render() {
    clear();
    drawHorizon();
    drawClouds();
    drawTerrain();
    drawSAMsites();
    drawMissiles();
    drawAircraft();  // Includes afterburner effect
    drawReticle();
    updateHUD();
}

// Game loop
const FPS = 60;
let lastTime = Date.now();

function frame() {
    const currentTime = Date.now();
    const dt = (currentTime - lastTime) / 1000;
    lastTime = currentTime;
    
    update(dt);
    render();
    
    setTimeout(frame, 1000 / FPS);
}

// YouTube integration
function extractYouTubeVideoId(url) {
    if (!url) return null;
    url = url.trim();
    
    // Handle direct video ID (11 characters)
    if (/^[a-zA-Z0-9_-]{11}$/.test(url)) {
        return url;
    }
    
    // Extract from various YouTube URL formats
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/watch\?.*v=([a-zA-Z0-9_-]{11})/,
    ];
    
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            return match[1];
        }
    }
    
    return null;
}

window.loadYouTubeVideo = function() {
    const input = document.getElementById('youtube-url');
    const url = input.value.trim();
    
    let videoId;
    if (url) {
        videoId = extractYouTubeVideoId(url);
        if (!videoId) {
            alert('Please enter a valid YouTube URL or Video ID');
            return;
        }
    } else {
        // Use default video
        videoId = 'tsngE0VGrtY';  // Default Moscow Dreams synthwave track
    }
    
    const playerDiv = document.getElementById('youtube-player');
    // Start with mute=1 for reliable autoplay (modern browsers block unmuted autoplay)
    // User can unmute using YouTube's built-in controls when they show the video
    playerDiv.innerHTML = `
        <iframe 
            id="youtube-iframe"
            width="100%" 
            height="100%" 
            src="https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=1&modestbranding=1&rel=0&loop=1&playlist=${videoId}&enablejsapi=1" 
            frameborder="0" 
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
            allowfullscreen>
        </iframe>
    `;
    
    // Auto-hide the player after showing it briefly (for initial load)
    // Video will auto-play (muted) in background
    playerDiv.classList.remove('hidden');
    setTimeout(() => {
        playerDiv.classList.add('hidden');
        // Update toggle button text
        const toggleBtn = document.getElementById('youtube-toggle');
        if (toggleBtn) {
            toggleBtn.textContent = '🎵 Show Player';
        }
    }, 4000);  // Hide after 4 seconds
    
    // Update toggle button
    const toggleBtn = document.getElementById('youtube-toggle');
    if (toggleBtn) {
        toggleBtn.textContent = '🎵 Show Player';
    }
    
    if (url) {
        input.value = '';
    }
};

// Toggle YouTube player visibility
window.toggleYouTubePlayer = function() {
    const playerDiv = document.getElementById('youtube-player');
    const toggleBtn = document.getElementById('youtube-toggle');
    
    if (playerDiv.classList.contains('hidden')) {
        playerDiv.classList.remove('hidden');
        if (toggleBtn) toggleBtn.textContent = '🎵 Hide Player';
        
        // When showing, try to unmute (requires user interaction)
        // User can also unmute manually via YouTube controls
        setTimeout(() => {
            try {
                const iframe = document.getElementById('youtube-iframe');
                if (iframe && iframe.contentWindow) {
                    // Try to unmute via postMessage
                    iframe.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', '*');
                }
            } catch (e) {
                // Silently fail - user can unmute manually
            }
        }, 500);
    } else {
        playerDiv.classList.add('hidden');
        if (toggleBtn) toggleBtn.textContent = '🎵 Show Player';
    }
};

// Initialize
loadTheme().then(() => {
    generateTerrain();
    generateSAMsites();
    generateClouds();
    generateWaypoints();
    
    // Load default YouTube audio (with delay to ensure DOM is ready)
    setTimeout(() => {
        // Check if player div exists
        const playerDiv = document.getElementById('youtube-player');
        if (playerDiv) {
            loadYouTubeVideo();
        }
        
        // Allow Enter key to load video
        const input = document.getElementById('youtube-url');
        if (input) {
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    loadYouTubeVideo();
                }
            });
        }
    }, 500);  // Increased delay to ensure everything is ready
    
    frame();
});
