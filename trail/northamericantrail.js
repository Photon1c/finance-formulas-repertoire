// Oil Transport Simulator - Three.js Globe with Caribbean Focus
// Neon wireframe theme matching project aesthetics
// THREE and OrbitControls are loaded globally via script tags

const EARTH_RADIUS = 100;
const VENEZUELA_POS = { lat: 8.0, lon: -66.0 }; // Approximate coordinates
const DESTINATIONS = {
    china: { lat: 35.0, lon: 105.0, name: 'China', color: 0xFF0088 },
    russia: { lat: 61.0, lon: 105.0, name: 'Russia', color: 0xFF8800 },
    uk: { lat: 54.0, lon: -2.0, name: 'UK', color: 0x8800FF }
};

// Theme colors matching project style
const COLORS = {
    background: 0x000000,
    wireframe: 0x00FF88,
    accent1: 0xFF0088,
    accent2: 0xFF8800,
    accent3: 0x8800FF,
    grid: 0x005522
};

// Simulation state
const simState = {
    isPaused: false,
    simTime: 0, // seconds
    day: 0,
    venezuelaReserves: 300000000000, // 300 billion barrels
    venezuelaExtracted: 0,
    productionRate: 100000, // barrels per day
    tankers: [],
    totalTransported: 0,
    destinations: {
        china: { received: 0 },
        russia: { received: 0 },
        uk: { received: 0 }
    },
    lastSpawnTime: 0,
    tankerCapacity: 10000, // barrels
    tankerSpeed: 25, // km/h
    spawnRate: 5 // tankers per day
};

// Convert lat/lon to 3D position on sphere
function latLonToVector3(lat, lon, radius) {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    
    const x = -(radius * Math.sin(phi) * Math.cos(theta));
    const z = radius * Math.sin(phi) * Math.sin(theta);
    const y = radius * Math.cos(phi);
    
    return new THREE.Vector3(x, y, z);
}

// Calculate distance between two lat/lon points (great circle distance)
function calculateDistance(lat1, lon1, lat2, lon2, radius) {
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return radius * c;
}

// Initialize Three.js scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(COLORS.background);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(0, 0, 300);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.getElementById('canvas-container').appendChild(renderer.domElement);

// Orbit controls for camera
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 200;
controls.maxDistance = 600;
controls.autoRotate = false;

// Focus on Caribbean (Venezuela)
const venezuelaVector = latLonToVector3(VENEZUELA_POS.lat, VENEZUELA_POS.lon, EARTH_RADIUS);
controls.target.copy(venezuelaVector);
camera.position.set(
    venezuelaVector.x * 2,
    venezuelaVector.y * 2 + 50,
    venezuelaVector.z * 2 + 100
);

// Create wireframe Earth
function createWireframeGlobe() {
    const geometry = new THREE.SphereGeometry(EARTH_RADIUS, 32, 32);
    const material = new THREE.MeshBasicMaterial({
        color: COLORS.wireframe,
        wireframe: true,
        transparent: true,
        opacity: 0.3
    });
    const earth = new THREE.Mesh(geometry, material);
    scene.add(earth);
    
    // Add lat/lon grid lines for more wireframe detail
    const gridHelper = new THREE.GridHelper(EARTH_RADIUS * 2.1, 20, COLORS.grid, COLORS.grid);
    gridHelper.rotation.x = Math.PI / 2;
    scene.add(gridHelper);
    
    return earth;
}

// Create country markers
function createCountryMarker(lat, lon, color, name) {
    const pos = latLonToVector3(lat, lon, EARTH_RADIUS + 5);
    
    // Marker sphere
    const geometry = new THREE.SphereGeometry(3, 16, 16);
    const material = new THREE.MeshBasicMaterial({
        color: color,
        wireframe: true
    });
    const marker = new THREE.Mesh(geometry, material);
    marker.position.copy(pos);
    scene.add(marker);
    
    // Glowing effect
    const glowGeometry = new THREE.SphereGeometry(5, 16, 16);
    const glowMaterial = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.2,
        wireframe: true
    });
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.copy(pos);
    scene.add(glow);
    
    // Pulsing animation
    let pulse = 0;
    function animatePulse() {
        pulse += 0.05;
        const scale = 1 + Math.sin(pulse) * 0.2;
        marker.scale.set(scale, scale, scale);
        glow.scale.set(scale, scale, scale);
    }
    
    marker.userData.animate = animatePulse;
    glow.userData.animate = animatePulse;
    
    return { marker, glow, position: pos, name };
}

// Create tanker (represented as a moving point/line)
function createTanker(destination) {
    const startPos = latLonToVector3(VENEZUELA_POS.lat, VENEZUELA_POS.lon, EARTH_RADIUS + 2);
    const endPos = latLonToVector3(destination.lat, destination.lon, EARTH_RADIUS + 2);
    
    // Tanker visual (small sphere with trail) - use destination color
    const geometry = new THREE.SphereGeometry(1.5, 8, 8);
    const material = new THREE.MeshBasicMaterial({
        color: destination.color || COLORS.wireframe,
        wireframe: true
    });
    const tanker = new THREE.Mesh(geometry, material);
    tanker.position.copy(startPos);
    scene.add(tanker);
    
    // Trail line (glowing path)
    const lineMaterial = new THREE.LineBasicMaterial({
        color: destination.color || COLORS.wireframe,
        transparent: true,
        opacity: 0.6,
        linewidth: 2
    });
    const trailPoints = [];
    const trailGeometry = new THREE.BufferGeometry();
    const trail = new THREE.Line(trailGeometry, lineMaterial);
    scene.add(trail);
    
    // Store initial position in trail
    trailPoints.push(startPos.clone());
    
    // Calculate distance and travel time
    const distance = calculateDistance(
        VENEZUELA_POS.lat, VENEZUELA_POS.lon,
        destination.lat, destination.lon,
        EARTH_RADIUS + 2
    );
    const speedKmh = simState.tankerSpeed;
    const speedMs = speedKmh / 3.6; // Convert to m/s (approximate scale)
    const travelTime = distance / speedMs;
    
    const tankerObj = {
        mesh: tanker,
        trail: trail,
        trailPoints: trailPoints,
        startPos: startPos,
        endPos: endPos,
        destination: destination.name.toLowerCase(),
        destinationColor: destination.color || COLORS.wireframe,
        progress: 0,
        totalDistance: distance,
        travelTime: travelTime,
        capacity: simState.tankerCapacity,
        startTime: simState.simTime
    };
    
    return tankerObj;
}

// Update tanker position
function updateTanker(tanker, dt) {
    tanker.progress += dt / tanker.travelTime;
    
    if (tanker.progress >= 1.0) {
        // Tanker arrived
        simState.destinations[tanker.destination].received += tanker.capacity;
        simState.totalTransported += tanker.capacity;
        
        // Remove from scene
        scene.remove(tanker.mesh);
        scene.remove(tanker.trail);
        
        return false; // Remove from array
    }
    
    // Interpolate position
    const currentPos = new THREE.Vector3().lerpVectors(
        tanker.startPos,
        tanker.endPos,
        tanker.progress
    );
    tanker.mesh.position.copy(currentPos);
    
    // Update trail - add point periodically
    const lastPoint = tanker.trailPoints[tanker.trailPoints.length - 1];
    if (!lastPoint || currentPos.distanceTo(lastPoint) > 8) {
        tanker.trailPoints.push(currentPos.clone());
        
        // Update geometry
        if (tanker.trailPoints.length > 1) {
            tanker.trail.geometry.setFromPoints(tanker.trailPoints);
        }
    } else {
        // Update last point
        tanker.trailPoints[tanker.trailPoints.length - 1].copy(currentPos);
        if (tanker.trailPoints.length > 1) {
            tanker.trail.geometry.setFromPoints(tanker.trailPoints);
        }
    }
    
    // Rotate tanker toward destination
    tanker.mesh.lookAt(tanker.endPos);
    
    return true; // Keep in array
}

// Spawn new tankers
function spawnTankers(dt) {
    const dayInSeconds = 86400;
    const spawnInterval = dayInSeconds / simState.spawnRate;
    
    if (simState.simTime - simState.lastSpawnTime >= spawnInterval && 
        simState.venezuelaExtracted >= simState.tankerCapacity) {
        
        // Choose destination (weighted or random)
        const destKeys = Object.keys(DESTINATIONS);
        const randomDest = DESTINATIONS[destKeys[Math.floor(Math.random() * destKeys.length)]];
        
        const tanker = createTanker(randomDest);
        simState.tankers.push(tanker);
        
        // Deduct from reserves/extracted
        simState.venezuelaExtracted -= simState.tankerCapacity;
        
        simState.lastSpawnTime = simState.simTime;
    }
}

// Update simulation
function updateSimulation(dt) {
    if (simState.isPaused) return;
    
    simState.simTime += dt;
    simState.day = Math.floor(simState.simTime / 86400);
    
    // Update oil extraction
    const barrelsPerSecond = simState.productionRate / 86400;
    const newExtraction = barrelsPerSecond * dt;
    if (simState.venezuelaExtracted + newExtraction <= simState.venezuelaReserves) {
        simState.venezuelaExtracted += newExtraction;
    }
    
    // Spawn new tankers
    spawnTankers(dt);
    
    // Update tankers
    simState.tankers = simState.tankers.filter(tanker => updateTanker(tanker, dt));
}

// Update UI
function updateUI() {
    const minutes = Math.floor(simState.simTime / 60);
    const seconds = Math.floor(simState.simTime % 60);
    document.getElementById('sim-time').textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    
    document.getElementById('active-tankers').textContent = simState.tankers.length;
    document.getElementById('total-transported').textContent = simState.totalTransported.toLocaleString();
    
    const reservesB = simState.venezuelaReserves / 1e9;
    document.getElementById('ven-reserves').textContent = `${reservesB.toFixed(1)}B`;
    document.getElementById('ven-extracted').textContent = simState.venezuelaExtracted.toLocaleString();
    document.getElementById('ven-rate').textContent = simState.productionRate.toLocaleString();
    
    document.getElementById('china-received').textContent = 
        simState.destinations.china.received.toLocaleString();
    document.getElementById('russia-received').textContent = 
        simState.destinations.russia.received.toLocaleString();
    document.getElementById('uk-received').textContent = 
        simState.destinations.uk.received.toLocaleString();
}

// Animation loop
function animate() {
    requestAnimationFrame(animate);
    
    const dt = 0.016; // Approximate 60 FPS
    
    updateSimulation(dt);
    updateUI();
    
    // Animate country markers
    countryMarkers.forEach(marker => {
        if (marker.userData && marker.userData.animate) {
            marker.userData.animate();
        }
    });
    
    controls.update();
    renderer.render(scene, camera);
}

// Initialize scene
const earth = createWireframeGlobe();

// Create country markers
const countryMarkers = [];
const venezuelaMarker = createCountryMarker(VENEZUELA_POS.lat, VENEZUELA_POS.lon, COLORS.wireframe, 'Venezuela');
countryMarkers.push(venezuelaMarker.marker, venezuelaMarker.glow);

for (const key in DESTINATIONS) {
    const dest = DESTINATIONS[key];
    const marker = createCountryMarker(dest.lat, dest.lon, dest.color, dest.name);
    countryMarkers.push(marker.marker, marker.glow);
}

// Add ambient light
const ambientLight = new THREE.AmbientLight(COLORS.wireframe, 0.3);
scene.add(ambientLight);

// Controls
document.getElementById('play-pause-btn').addEventListener('click', function() {
    simState.isPaused = !simState.isPaused;
    this.textContent = simState.isPaused ? '▶ PLAY' : '⏸ PAUSE';
    this.classList.toggle('active', !simState.isPaused);
});

document.getElementById('reset-btn').addEventListener('click', function() {
    // Clear tankers
    simState.tankers.forEach(tanker => {
        scene.remove(tanker.mesh);
        scene.remove(tanker.trail);
    });
    
    // Reset state
    simState.isPaused = false;
    simState.simTime = 0;
    simState.day = 0;
    simState.venezuelaExtracted = 0;
    simState.tankers = [];
    simState.totalTransported = 0;
    simState.destinations = {
        china: { received: 0 },
        russia: { received: 0 },
        uk: { received: 0 }
    };
    simState.lastSpawnTime = 0;
    
    document.getElementById('play-pause-btn').textContent = '⏸ PAUSE';
    document.getElementById('play-pause-btn').classList.add('active');
});

// Parameter controls
document.getElementById('production-rate').addEventListener('input', function(e) {
    simState.productionRate = parseInt(e.target.value);
});

document.getElementById('tanker-capacity').addEventListener('input', function(e) {
    simState.tankerCapacity = parseInt(e.target.value);
});

document.getElementById('tanker-speed').addEventListener('input', function(e) {
    simState.tankerSpeed = parseInt(e.target.value);
});

document.getElementById('spawn-rate').addEventListener('input', function(e) {
    simState.spawnRate = parseInt(e.target.value);
});

// Handle window resize
window.addEventListener('resize', function() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Start animation
animate();
