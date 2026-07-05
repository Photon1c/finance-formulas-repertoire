const BACKGROUND = "#000000"
const FOREGROUND = "#00FF88"
const ROAD_COLOR = "#333333"
const ROAD_LINE_COLOR = "#00FF88"
const BUILDING_COLOR = "#005522"

const game = document.getElementById("game");
const ctx = game.getContext("2d")

// Initialize game state first (needed for resizeCanvas)
const gameState = {
    carX: 0,  // Lateral position (-1 to 1)
    speed: 0.05,  // Forward speed
    roadOffset: 0,  // For road scrolling
    cameraZ: -2,  // Camera Z position
    cameraY: 0.8,  // Camera height (higher = more top-down)
    horizonY: 0,  // Will be set in resizeCanvas
};

// Make canvas fit the screen
function resizeCanvas() {
    game.width = window.innerWidth;
    game.height = window.innerHeight;
    // Update horizon when canvas resizes (lower for more top-down view)
    gameState.horizonY = game.height * 0.65;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function clear() {
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, game.width, game.height)
}

function line(p1, p2, color = FOREGROUND, width = 2) {
    if (!isFinite(p1.x) || !isFinite(p1.y) || !isFinite(p2.x) || !isFinite(p2.y)) {
        return;
    }
    
    ctx.lineWidth = width;
    ctx.strokeStyle = color
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
}

// 3D to 2D projection (adjusted for higher, more zoomed out top-down view)
function project3D({x, y, z}, cameraZ = 0, cameraY = 0, horizonY = 0, scale = 1) {
    if (z <= cameraZ) return null;
    const depth = z - cameraZ;
    const perspective = scale / depth;
    // Adjust for higher camera (cameraY offset)
    const adjustedY = y - cameraY;
    return {
        x: game.width / 2 + x * perspective,
        y: horizonY - adjustedY * perspective,
        depth: depth
    };
}

// Create wireframe Delorean car (tail view - correct orientation)
// Coordinate system: X=left/right, Y=up/down, Z=forward/backward (front = +Z)
function createDelorean() {
    const length = 0.6;   // Forward/backward (Z direction)
    const width = 0.5;    // Left/right (X direction)
    const height = 0.25;  // Up/down (Y direction)
    const wheelbase = 0.35;  // Distance between front and rear wheels
    
    return {
        vertices: [
            // Main body - rear corners (back of car, closer to camera)
            {x: -width/2, y: 0, z: -length/2},        // 0: rear left bottom
            {x: width/2, y: 0, z: -length/2},         // 1: rear right bottom
            {x: -width/2, y: height, z: -length/2},   // 2: rear left top
            {x: width/2, y: height, z: -length/2},    // 3: rear right top
            
            // Main body - front corners (front of car, further from camera)
            {x: -width/2 + 0.05, y: 0, z: length/2},      // 4: front left bottom
            {x: width/2 - 0.05, y: 0, z: length/2},       // 5: front right bottom
            {x: -width/2 + 0.08, y: height, z: length/2}, // 6: front left top
            {x: width/2 - 0.08, y: height, z: length/2},  // 7: front right top
            
            // Windshield (angled forward)
            {x: -width/2 + 0.1, y: height + 0.08, z: length/2 - 0.1},  // 8: front windshield left
            {x: width/2 - 0.1, y: height + 0.08, z: length/2 - 0.1},   // 9: front windshield right
            
            // Gull-wing doors (middle of car, signature Delorean feature)
            {x: -width/2 - 0.12, y: height + 0.2, z: -length/6},  // 10: left door outer
            {x: width/2 + 0.12, y: height + 0.2, z: -length/6},   // 11: right door outer
            {x: -width/2, y: height, z: -length/6},                // 12: left door base
            {x: width/2, y: height, z: -length/6},                 // 13: right door base
            
            // Front grille/bumper (at front of car)
            {x: -width/3, y: 0.05, z: length/2 + 0.08},  // 14: front bumper left
            {x: width/3, y: 0.05, z: length/2 + 0.08},   // 15: front bumper right
            {x: 0, y: 0.05, z: length/2 + 0.1},          // 16: front center
            
            // Wheels (positioned correctly for tail view)
            {x: -width/2 - 0.08, y: -0.05, z: -wheelbase/2},   // 17: rear left wheel
            {x: width/2 + 0.08, y: -0.05, z: -wheelbase/2},    // 18: rear right wheel
            {x: -width/2 - 0.08, y: -0.05, z: wheelbase/2},    // 19: front left wheel
            {x: width/2 + 0.08, y: -0.05, z: wheelbase/2},     // 20: front right wheel
            
            // Side character lines
            {x: -width/2, y: height * 0.6, z: 0},   // 21: left side detail
            {x: width/2, y: height * 0.6, z: 0},    // 22: right side detail
        ],
        edges: [
            // Main body - rear face (visible from tail view)
            [0, 1], [2, 3], [0, 2], [1, 3],
            // Main body - front face
            [4, 5], [6, 7], [4, 6], [5, 7],
            // Main body - connecting edges (along length)
            [0, 4], [1, 5], [2, 6], [3, 7],
            // Main body - top and bottom edges
            [0, 1], [4, 5],  // Bottom edges
            [2, 3], [6, 7],  // Top edges
            
            // Windshield frame
            [6, 8], [7, 9], [8, 9],
            
            // Gull-wing doors (iconic!)
            [2, 10], [3, 11], [10, 11],  // Door top
            [12, 10], [13, 11],          // Door sides
            [2, 12], [3, 13],            // Door to body base
            
            // Front grille/bumper
            [4, 14], [5, 15], [14, 16], [15, 16],
            [6, 16], [7, 16],  // Grille to windshield
            
            // Wheels (visible from tail view)
            [17, 18], [19, 20],  // Rear and front axles
            [0, 17], [1, 18], [4, 19], [5, 20],  // Wheels to body
            
            // Side character lines
            [2, 21], [21, 6], [3, 22], [22, 7],
        ]
    };
}

const delorean = createDelorean();

// Input handling
const keys = {};
window.addEventListener('keydown', (e) => {
    keys[e.key] = true;
});
window.addEventListener('keyup', (e) => {
    keys[e.key] = false;
});

// Road with motion lines
function drawRoad(offset) {
    const roadWidth = 1.5;
    const numSegments = 100;
    const segmentLength = 0.15;
    
    // Draw road boundaries that converge at horizon
    for (let i = 0; i < numSegments; i++) {
        const z = offset + i * segmentLength;
        if (z <= gameState.cameraZ) continue;
        
        // Perspective-correct road width
        const perspective = 1 / (z - gameState.cameraZ + 1);
        const currentRoadWidth = roadWidth * perspective;
        
        const frontL = project3D({x: -currentRoadWidth, y: 0, z: z}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
        const frontR = project3D({x: currentRoadWidth, y: 0, z: z}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
        const backL = project3D({x: -currentRoadWidth, y: 0, z: z + segmentLength}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
        const backR = project3D({x: currentRoadWidth, y: 0, z: z + segmentLength}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
        
        if (frontL && frontR && backL && backR && frontL.y < game.height && frontL.y > 0) {
            // Road boundaries (vertical lines going forward)
            line(frontL, backL, ROAD_LINE_COLOR, 2);
            line(frontR, backR, ROAD_LINE_COLOR, 2);
            
            // Vertical motion lines - dashed pattern for speed effect
            const dashPattern = Math.floor((z - offset) / segmentLength) % 4 < 2;
            if (dashPattern) {
                // Center line (vertical, forward direction)
                const centerFront = project3D({x: 0, y: 0, z: z}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                const centerBack = project3D({x: 0, y: 0, z: z + segmentLength}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                if (centerFront && centerBack) {
                    line(centerFront, centerBack, ROAD_LINE_COLOR, 2);
                }
                
                // Lane divider lines (vertical)
                const leftLineX = -currentRoadWidth * 0.5;
                const rightLineX = currentRoadWidth * 0.5;
                
                const leftLineFront = project3D({x: leftLineX, y: 0, z: z}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                const leftLineBack = project3D({x: leftLineX, y: 0, z: z + segmentLength}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                const rightLineFront = project3D({x: rightLineX, y: 0, z: z}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                const rightLineBack = project3D({x: rightLineX, y: 0, z: z + segmentLength}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                
                if (leftLineFront && leftLineBack) {
                    line(leftLineFront, leftLineBack, ROAD_LINE_COLOR, 1);
                }
                if (rightLineFront && rightLineBack) {
                    line(rightLineFront, rightLineBack, ROAD_LINE_COLOR, 1);
                }
            }
        }
    }
}

// Buildings in the background
function createBuildings() {
    const buildings = [];
    const numBuildings = 100;  // More buildings for better cityscape
    
    for (let i = 0; i < numBuildings; i++) {
        const side = Math.random() > 0.5 ? 1 : -1;
        const x = side * (2.5 + Math.random() * 5);  // Spread buildings further
        const z = -20 + i * 0.4 + Math.random() * 0.2;  // Denser city
        const width = 0.5 + Math.random() * 0.8;
        const height = 1.0 + Math.random() * 5.0;
        const depth = 0.4 + Math.random() * 0.7;
        
        buildings.push({
            x: x,
            z: z,
            width: width,
            height: height,
            depth: depth,
            vertices: [
                {x: x - width/2, y: 0, z: z},
                {x: x + width/2, y: 0, z: z},
                {x: x - width/2, y: height, z: z},
                {x: x + width/2, y: height, z: z},
                {x: x - width/2, y: 0, z: z + depth},
                {x: x + width/2, y: 0, z: z + depth},
                {x: x - width/2, y: height, z: z + depth},
                {x: x + width/2, y: height, z: z + depth},
            ],
            edges: [
                [0, 1], [2, 3], [4, 5], [6, 7],  // Front/back bottom/top
                [0, 2], [1, 3], [4, 6], [5, 7],  // Vertical sides
                [0, 4], [1, 5], [2, 6], [3, 7],  // Connecting edges
            ],
            windows: Math.random() > 0.4  // More buildings with windows
        });
    }
    
    return buildings;
}

const buildings = createBuildings();

function drawBuildings(offset) {
    // Smooth building movement with offset
    // Sort buildings by depth for proper rendering
    const sortedBuildings = buildings.map(b => ({
        ...b,
        adjustedZ: b.z + offset
    })).filter(b => {
        // Only show buildings in front of camera and not too far
        const adjustedZ = b.z + offset;
        return adjustedZ > gameState.cameraZ && adjustedZ < gameState.cameraZ + 40;
    }).sort((a, b) => b.adjustedZ - a.adjustedZ);
    
    sortedBuildings.forEach(building => {
        const adjustedZ = building.z + offset;
        building.edges.forEach(([i1, i2]) => {
            const v1 = building.vertices[i1];
            const v2 = building.vertices[i2];
            const p1 = project3D({x: v1.x, y: v1.y, z: adjustedZ}, gameState.cameraZ, gameState.horizonY, 800);
            const p2 = project3D({x: v2.x, y: v2.y, z: adjustedZ}, gameState.cameraZ, gameState.horizonY, 800);
            
            if (p1 && p2 && p1.depth > 0 && p2.depth > 0) {
                // Only draw if on screen
                if (p1.y > 0 && p1.y < game.height && p2.y > 0 && p2.y < game.height) {
                    line(p1, p2, BUILDING_COLOR, 1);
                }
            }
        });
        
        // Add window details for some buildings
        if (building.windows && adjustedZ > gameState.cameraZ + 2 && adjustedZ < gameState.cameraZ + 25) {
            // Multiple window rows
            for (let w = 0; w < 3; w++) {
                const windowY = building.height * (0.2 + w * 0.3);
                const windowP1 = project3D({x: building.x - building.width * 0.35, y: windowY, z: adjustedZ}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                const windowP2 = project3D({x: building.x + building.width * 0.35, y: windowY, z: adjustedZ}, gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600);
                if (windowP1 && windowP2 && windowP1.y > 0 && windowP1.y < game.height) {
                    line(windowP1, windowP2, FOREGROUND, 1);
                }
            }
        }
    });
    
    // Reset buildings that have passed behind camera
    buildings.forEach(b => {
        if (b.z + offset < gameState.cameraZ - 5) {
            b.z += 40;  // Wrap around to create infinite city
        }
    });
}

function drawCar() {
    // Car position: further from camera for zoom out, on road surface
    const carZ = gameState.cameraZ + 1.8;  // Increased distance for zoom out
    const carY = 0;  // On road surface (road is at y=0)
    
    delorean.edges.forEach(([i1, i2]) => {
        const v1 = delorean.vertices[i1];
        const v2 = delorean.vertices[i2];
        // Car faces forward (+Z), positioned laterally with carX
        const p1 = project3D(
            {x: v1.x + gameState.carX, y: v1.y + carY, z: v1.z + carZ},
            gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600
        );
        const p2 = project3D(
            {x: v2.x + gameState.carX, y: v2.y + carY, z: v2.z + carZ},
            gameState.cameraZ, gameState.cameraY, gameState.horizonY, 600
        );
        
        if (p1 && p2) {
            line(p1, p2, FOREGROUND, 2.5);
        }
    });
}

function update(dt) {
    // Handle input
    const turnSpeed = 0.03;
    const maxTurn = 1.2;
    
    if (keys['ArrowLeft'] || keys['a'] || keys['A']) {
        gameState.carX = Math.max(-maxTurn, gameState.carX - turnSpeed);
    }
    if (keys['ArrowRight'] || keys['d'] || keys['D']) {
        gameState.carX = Math.min(maxTurn, gameState.carX + turnSpeed);
    }
    
    // Smooth return to center
    if (!keys['ArrowLeft'] && !keys['ArrowRight'] && !keys['a'] && !keys['A'] && !keys['d'] && !keys['D']) {
        gameState.carX *= 0.93;
    }
    
    // Move forward (faster for more arcade feel)
    gameState.roadOffset += gameState.speed * dt * 60;  // Normalize to 60fps
    
    // Smooth seamless loop - reset road offset
    if (gameState.roadOffset > 20) {
        gameState.roadOffset = 0;
    }
}

const FPS = 60;
let lastTime = Date.now();

function frame() {
    const currentTime = Date.now();
    const dt = (currentTime - lastTime) / 1000;
    lastTime = currentTime;
    
    update(dt);
    clear();
    
    // Draw horizon line (subtle)
    line(
        {x: 0, y: gameState.horizonY},
        {x: game.width, y: gameState.horizonY},
        BUILDING_COLOR,
        1
    );
    
    // Draw buildings (behind road)
    drawBuildings(gameState.roadOffset);
    
    // Draw road (with motion lines)
    drawRoad(gameState.roadOffset);
    
    // Draw car (on top)
    drawCar();
    
    setTimeout(frame, 1000/FPS);
}

setTimeout(frame, 1000/FPS);

// YouTube integration
function extractYouTubeVideoId(url) {
    if (!url) return null;
    
    // Remove whitespace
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

function loadYouTubeVideo() {
    const input = document.getElementById('youtube-url');
    const url = input.value;
    const videoId = extractYouTubeVideoId(url);
    
    if (!videoId) {
        alert('Please enter a valid YouTube URL or Video ID');
        return;
    }
    
    const playerDiv = document.getElementById('youtube-player');
    playerDiv.style.display = 'block';
    playerDiv.innerHTML = `
        <iframe 
            width="100%" 
            height="100%" 
            src="https://www.youtube.com/embed/${videoId}?autoplay=1&controls=1&modestbranding=1&rel=0" 
            frameborder="0" 
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
            allowfullscreen>
        </iframe>
    `;
    
    input.value = '';
}

// Allow Enter key to load video
document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('youtube-url');
    if (input) {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                loadYouTubeVideo();
            }
        });
    }
});