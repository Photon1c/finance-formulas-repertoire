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
        }
    } catch (e) {
        console.log('Using default theme');
    }
}

const canvas = document.getElementById('chart');
const ctx = canvas.getContext('2d');

// Data storage
let optionData = [];
let surfacePoints = [];
let viewState = {
    rotationX: 60,  // View from above to see IV as vertical Y axis
    rotationY: 30,  // Slight rotation to see the surface better
    zoom: 60,       // Default zoom to see full chart
    centerX: 0,
    centerY: 0
};

let mouseDown = false;
let mouseButton = 0; // 0 = none, 1 = left, 2 = right
let lastMouseX = 0;
let lastMouseY = 0;

// Make canvas fit container
function resizeCanvas() {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    drawChart();
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function clear() {
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function line(p1, p2, color = theme.foreground, width = 1) {
    if (!p1 || !p2 || !isFinite(p1.x) || !isFinite(p1.y) || !isFinite(p2.x) || !isFinite(p2.y)) {
        return;
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
}

// Parse CSV data (skip first 3 rows)
function parseCSV(text) {
    const lines = text.trim().split('\n');
    if (lines.length < 4) {
        throw new Error('CSV file too short');
    }
    
    // Skip first 3 rows, get header from row 4 (index 3)
    const headerLine = lines[3].split(',');
    const headers = headerLine.map(h => h.trim().replace(/"/g, ''));
    
    // Find column indices - based on actual CSV structure
    // Headers: Expiration Date, Calls, Last Sale, Net, Bid, Ask, Volume, IV, Delta, Gamma, Open Interest, Strike, Puts, Last Sale, Net, Bid, Ask, Volume, IV, Delta, Gamma, Open Interest
    const expIdx = 0;
    const strikeIdx = 11; // Strike is at index 11
    
    // Call columns (indices 2-10)
    const callIVIdx = 7; // IV
    const callVolIdx = 6; // Volume
    const callOIIdx = 10; // Open Interest
    const callDeltaIdx = 8; // Delta
    const callGammaIdx = 9; // Gamma
    
    // Put columns (indices 13-21, after "Puts" at 12)
    // Put structure: Puts(12), Last Sale(13), Net(14), Bid(15), Ask(16), Volume(17), IV(18), Delta(19), Gamma(20), Open Interest(21)
    const putIVIdx = 18; // IV
    const putVolIdx = 17; // Volume
    const putOIIdx = 21; // Open Interest
    const putDeltaIdx = 19; // Delta
    const putGammaIdx = 20; // Gamma
    
    const data = [];
    const today = new Date();
    
    // Parse data rows (starting from row 5, index 4)
    for (let i = 4; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        
        // Handle CSV parsing with quoted fields
        const fields = [];
        let current = '';
        let inQuotes = false;
        
        for (let j = 0; j < line.length; j++) {
            const char = line[j];
            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                fields.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        fields.push(current.trim());
        
        if (fields.length < strikeIdx) continue;
        
        try {
            // Parse expiration date
            const expDateStr = fields[expIdx] || '';
            const expDate = parseDate(expDateStr);
            if (!expDate) continue;
            
            const daysToExp = Math.ceil((expDate - today) / (1000 * 60 * 60 * 24));
            if (daysToExp < 0) continue; // Skip expired options
            
            const strike = parseFloat(fields[strikeIdx]);
            if (isNaN(strike)) continue;
            
            // Parse call data
            const callIV = parseFloat(fields[callIVIdx]) || 0;
            const callVol = parseInt(fields[callVolIdx]) || 0;
            const callOI = parseInt(fields[callOIIdx]) || 0;
            const callDelta = parseFloat(fields[callDeltaIdx]) || 0;
            const callGamma = parseFloat(fields[callGammaIdx]) || 0;
            
            // Parse put data - adjust indices if needed
            let putIV = 0, putVol = 0, putOI = 0, putDelta = 0, putGamma = 0;
            
            if (fields.length > putIVIdx) {
                putIV = parseFloat(fields[putIVIdx]) || 0;
            }
            if (fields.length > putVolIdx) {
                putVol = parseInt(fields[putVolIdx]) || 0;
            }
            if (fields.length > putOIIdx) {
                putOI = parseInt(fields[putOIIdx]) || 0;
            }
            if (fields.length > putDeltaIdx) {
                putDelta = parseFloat(fields[putDeltaIdx]) || 0;
            }
            if (fields.length > putGammaIdx) {
                putGamma = parseFloat(fields[putGammaIdx]) || 0;
            }
            
            // Add call data
            if (callIV > 0 || callVol > 0 || callOI > 0) {
                data.push({
                    expiration: expDate,
                    daysToExp: daysToExp,
                    strike: strike,
                    type: 'call',
                    iv: callIV / 100, // Convert percentage to decimal
                    volume: callVol,
                    openInterest: callOI,
                    delta: callDelta,
                    gamma: callGamma
                });
            }
            
            // Add put data (use absolute delta since puts have negative delta)
            if (putIV > 0 || putVol > 0 || putOI > 0) {
                data.push({
                    expiration: expDate,
                    daysToExp: daysToExp,
                    strike: strike,
                    type: 'put',
                    iv: putIV / 100, // Convert percentage to decimal
                    volume: putVol,
                    openInterest: putOI,
                    delta: Math.abs(putDelta), // Put delta is negative, use absolute
                    gamma: putGamma
                });
            }
        } catch (e) {
            console.warn('Error parsing line', i, e);
        }
    }
    
    return data;
}

// Parse date string like "Fri Jan 02 2026"
function parseDate(dateStr) {
    if (!dateStr || !dateStr.trim()) return null;
    
    try {
        // Format: "Fri Jan 02 2026"
        const months = {
            'Jan': 0, 'Feb': 1, 'Mar': 2, 'Apr': 3, 'May': 4, 'Jun': 5,
            'Jul': 6, 'Aug': 7, 'Sep': 8, 'Oct': 9, 'Nov': 10, 'Dec': 11
        };
        
        const parts = dateStr.trim().split(/\s+/);
        if (parts.length >= 4) {
            const monthName = parts[1];
            const day = parseInt(parts[2]);
            const year = parseInt(parts[3]);
            
            if (months.hasOwnProperty(monthName) && !isNaN(day) && !isNaN(year)) {
                const date = new Date(year, months[monthName], day);
                if (!isNaN(date.getTime())) {
                    return date;
                }
            }
        }
        
        // Fallback: try native Date parsing
        const date = new Date(dateStr);
        if (!isNaN(date.getTime())) return date;
        
        return null;
    } catch (e) {
        console.warn('Date parse error:', dateStr, e);
        return null;
    }
}

// Build surface points from data
function buildSurface() {
    const optionType = document.getElementById('option-type').value;
    
    // Get selected expirations from checkboxes
    const selectedExpirations = getSelectedExpirations();
    
    // Filter data
    let filtered = optionData.filter(d => d.type === optionType);
    
    if (selectedExpirations.length > 0 && !selectedExpirations.includes('all')) {
        filtered = filtered.filter(d => {
            const expStr = formatDate(d.expiration);
            return selectedExpirations.includes(expStr);
        });
    }
    
    if (filtered.length === 0) {
        surfacePoints = [];
        return;
    }
    
    // Group by expiration date and strike
    const byExpiration = {};
    filtered.forEach(d => {
        const expStr = formatDate(d.expiration);
        if (!byExpiration[expStr]) {
            byExpiration[expStr] = [];
        }
        byExpiration[expStr].push(d);
    });
    
    // Create grid structure
    const expirations = Object.keys(byExpiration).sort((a, b) => {
        return byExpiration[a][0].daysToExp - byExpiration[b][0].daysToExp;
    });
    
    const allStrikes = [...new Set(filtered.map(d => d.strike))].sort((a, b) => a - b);
    
    surfacePoints = [];
    
    expirations.forEach((exp, expIdx) => {
        const expData = byExpiration[exp];
        const row = [];
        
        allStrikes.forEach(strike => {
            // Find closest match for this strike
            let best = null;
            let bestDist = Infinity;
            
            expData.forEach(d => {
                const dist = Math.abs(d.strike - strike);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = d;
                }
            });
            
            if (best && bestDist < 10) { // Within $10 (more lenient for better coverage)
                row.push({
                    x: strike,        // X axis = Strike Price
                    y: best.iv,       // Y axis = Implied Volatility
                    z: best.daysToExp, // Z axis = Days to Expiration
                    iv: best.iv,
                    volume: best.volume,
                    openInterest: best.openInterest,
                    delta: best.delta,
                    gamma: best.gamma,
                    strike: best.strike
                });
            } else {
                // Leave empty for gaps
                row.push(null);
            }
        });
        
        if (row.some(p => p !== null)) {
            surfacePoints.push(row);
        }
    });
    
    updateInfo();
}

// Format date for display
function formatDate(date) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const d = date.getDay();
    const m = date.getMonth();
    const day = date.getDate();
    const year = date.getFullYear();
    return `${days[d]} ${months[m]} ${day.toString().padStart(2, '0')} ${year}`;
}

// 3D projection
function project3D(x, y, z, bounds) {
    const zoom = viewState.zoom / 100;
    
    // Apply rotations
    const rx = viewState.rotationX * Math.PI / 180;
    const ry = viewState.rotationY * Math.PI / 180;
    
    // Rotate around Y axis (horizontal rotation)
    let x1 = x * Math.cos(ry) - z * Math.sin(ry);
    let z1 = x * Math.sin(ry) + z * Math.cos(ry);
    
    // Rotate around X axis (vertical rotation)
    let y1 = y * Math.cos(rx) - z1 * Math.sin(rx);
    z1 = y * Math.sin(rx) + z1 * Math.cos(rx);
    
    // Project to 2D with perspective
    // Increased perspective distance to handle larger coordinate ranges
    const perspective = 3000; // Increased for better depth perception with amplified Z
    const distance = perspective + z1;
    const scaleFactor = distance > 0 ? perspective / distance : 1;
    
    // Center of canvas
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    
    // Project with zoom and center offset (panning in screen space)
    return {
        x: centerX + viewState.centerX + x1 * scaleFactor * zoom,
        y: centerY + viewState.centerY + y1 * scaleFactor * zoom,
        z: z1,
        scale: scaleFactor
    };
}

// Get color for 4th dimension
function getColor4D(point, colorDimension) {
    if (!point) return theme.grid;
    
    let value = 0;
    let max = 1;
    let min = 0;
    
    switch (colorDimension) {
        case 'iv':
            value = point.iv || 0;
            max = 1.0; // 100% IV max
            break;
        case 'volume':
            value = Math.log10(point.volume + 1) || 0;
            max = 6; // log10 scale (up to 1M volume)
            break;
        case 'openInterest':
            value = Math.log10(point.openInterest + 1) || 0;
            max = 6; // log10 scale
            break;
        case 'delta':
            value = Math.abs(point.delta) || 0;
            max = 1;
            break;
        case 'gamma':
            value = Math.abs(point.gamma) || 0;
            max = 0.1;
            break;
    }
    
    const normalized = Math.max(0, Math.min(1, (value - min) / (max - min)));
    
    // Color gradient: dark green -> bright green -> yellow -> orange -> red
    if (normalized < 0.25) {
        const t = normalized * 4;
        const r = Math.floor(0);
        const g = Math.floor(136 + t * 119); // 136 -> 255
        const b = Math.floor(136 - t * 136); // 136 -> 0
        return `rgb(${r}, ${g}, ${b})`;
    } else if (normalized < 0.5) {
        const t = (normalized - 0.25) * 4;
        const r = Math.floor(0 + t * 255);
        const g = 255;
        const b = 0;
        return `rgb(${r}, ${g}, ${b})`;
    } else if (normalized < 0.75) {
        const t = (normalized - 0.5) * 4;
        const r = 255;
        const g = Math.floor(255 - t * 128); // 255 -> 127
        const b = 0;
        return `rgb(${r}, ${g}, ${b})`;
    } else {
        const t = (normalized - 0.75) * 4;
        const r = 255;
        const g = Math.floor(127 - t * 127); // 127 -> 0
        const b = 0;
        return `rgb(${r}, ${g}, ${b})`;
    }
}

// Blend multiple colors
function blendColors(...colors) {
    if (colors.length === 0) return theme.foreground;
    if (colors.length === 1) return colors[0];
    
    const rgbValues = colors.map(color => {
        const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
        if (match) {
            return [parseInt(match[1]), parseInt(match[2]), parseInt(match[3])];
        }
        return [0, 255, 136]; // Default green
    });
    
    const avg = rgbValues.reduce((acc, rgb) => {
        return [acc[0] + rgb[0], acc[1] + rgb[1], acc[2] + rgb[2]];
    }, [0, 0, 0]);
    
    const count = rgbValues.length;
    return `rgb(${Math.floor(avg[0] / count)}, ${Math.floor(avg[1] / count)}, ${Math.floor(avg[2] / count)})`;
}

// Draw surface
function drawSurface() {
    if (surfacePoints.length === 0) return;
    
    const showWireframe = document.getElementById('show-wireframe').checked;
    const showSurface = document.getElementById('show-surface').checked;
    const showPoints = document.getElementById('show-points').checked;
    const colorDimension = document.getElementById('color-dimension').value;
    
    // Calculate bounds
    const allX = [];
    const allY = [];
    const allZ = [];
    
    surfacePoints.forEach(row => {
        row.forEach(point => {
            if (point) {
                allX.push(point.x);
                allY.push(point.y);
                allZ.push(point.z);
            }
        });
    });
    
    if (allX.length === 0) return;
    
    const minX = Math.min(...allX);
    const maxX = Math.max(...allX);
    // For Y (IV), find actual min/max but ensure we have a reasonable range
    const minY = Math.min(...allY, 0);
    let maxY = Math.max(...allY);
    // If maxY is very small, expand the range to make variations visible
    if (maxY < 0.1) {
        maxY = Math.max(maxY * 1.5, 0.1); // At least 10% max
    }
    // Ensure we have some range
    const yRangeEffective = Math.max(maxY - minY, 0.01);
    maxY = minY + yRangeEffective;
    
    const minZ = Math.min(...allZ);
    const maxZ = Math.max(...allZ);
    
    // Calculate ranges
    const xRange = maxX - minX || 1;
    const yRange = Math.max(maxY - minY, 0.01); // Ensure minimum range for IV
    const zRange = maxZ - minZ || 1;
    
    // Calculate scaling factors for each axis
    // We want axes to start at (0,0,0) with data positioned relative to minimums
    const canvasSize = Math.min(canvas.width, canvas.height) * 0.5; // 50% for better visibility
    const baseScale = canvasSize; // Base scale for X and Z axes
    
    // Calculate scale factors for each axis dimension
    // X axis (Strike): scale to fit within baseScale
    const xScaleFactor = baseScale / (xRange || 1);
    
    // Y axis (IV): amplify significantly to make variations visible
    const yAmplification = 8.0;
    const yScaleFactor = (baseScale / (yRange || 0.01)) * yAmplification;
    
    // Z axis (Days to Exp): scale to fit within baseScale
    const zScaleFactor = baseScale / (zRange || 1);
    
    // Position offsets: we position data so minimum values are at origin
    // Then axes extend from origin in positive directions
    const offsetX = 0; // Origin at X=0, data starts from here
    const offsetY = 0; // Origin at Y=0, data starts from here (will be flipped for IV)
    const offsetZ = 0; // Origin at Z=0, data starts from here
    
    // Store bounds for axes drawing and projection
    const bounds = {
        minX, maxX, minY, maxY, minZ, maxZ,
        xRange, yRange, zRange,
        xScaleFactor, yScaleFactor, zScaleFactor,
        yAmplification, // IV amplification (Y axis)
        baseScale,
        // Store offsets (all 0, axes start at origin)
        offsetX, offsetY, offsetZ
    };
    
    // Project and draw
    const projected = [];
    
    surfacePoints.forEach((row, rowIdx) => {
        const projRow = [];
        row.forEach((point, colIdx) => {
            if (point) {
                // Position data relative to minimum values
                // X: Strike price, scaled from origin
                const x = (point.x - minX) * xScaleFactor + offsetX;
                
                // Y: IV, scaled and flipped so higher values appear "up" (negative Y)
                // Higher IV should be at negative Y to appear higher on screen after projection
                const y = -((point.y - minY) * yScaleFactor) + offsetY; // Negative for flip
                
                // Z: Days to expiration, scaled from origin
                const z = (point.z - minZ) * zScaleFactor + offsetZ;
                
                const proj = project3D(x, y, z, bounds);
                if (proj && isFinite(proj.x) && isFinite(proj.y)) {
                    proj.original = point;
                    projRow.push(proj);
                } else {
                    projRow.push(null);
                }
            } else {
                projRow.push(null);
            }
        });
        projected.push(projRow);
    });
    
    // Draw surface (triangles/polygons) with glow effect
    if (showSurface) {
        // First pass: draw with glow/shadow effect
        ctx.shadowBlur = 8;
        ctx.shadowColor = theme.foreground;
        
        for (let i = 0; i < projected.length - 1; i++) {
            for (let j = 0; j < projected[i].length - 1; j++) {
                const p1 = projected[i][j];
                const p2 = projected[i][j + 1];
                const p3 = projected[i + 1][j];
                const p4 = projected[i + 1][j + 1];
                
                // First triangle
                if (p1 && p2 && p3) {
                    const avgColor = blendColors(
                        getColor4D(p1.original, colorDimension),
                        getColor4D(p2.original, colorDimension),
                        getColor4D(p3.original, colorDimension)
                    );
                    
                    // Draw glow outline
                    ctx.strokeStyle = avgColor;
                    ctx.lineWidth = 1;
                    ctx.shadowBlur = 6;
                    ctx.shadowColor = avgColor;
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.lineTo(p3.x, p3.y);
                    ctx.closePath();
                    ctx.stroke();
                    
                    // Draw filled surface
                    ctx.shadowBlur = 4;
                    ctx.fillStyle = avgColor + 'DD'; // 87% opacity for better visibility
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.lineTo(p3.x, p3.y);
                    ctx.closePath();
                    ctx.fill();
                }
                
                // Second triangle
                if (p2 && p3 && p4) {
                    const avgColor = blendColors(
                        getColor4D(p2.original, colorDimension),
                        getColor4D(p3.original, colorDimension),
                        getColor4D(p4.original, colorDimension)
                    );
                    
                    // Draw glow outline
                    ctx.strokeStyle = avgColor;
                    ctx.lineWidth = 1;
                    ctx.shadowBlur = 6;
                    ctx.shadowColor = avgColor;
                    ctx.beginPath();
                    ctx.moveTo(p2.x, p2.y);
                    ctx.lineTo(p4.x, p4.y);
                    ctx.lineTo(p3.x, p3.y);
                    ctx.closePath();
                    ctx.stroke();
                    
                    // Draw filled surface
                    ctx.shadowBlur = 4;
                    ctx.fillStyle = avgColor + 'DD';
                    ctx.beginPath();
                    ctx.moveTo(p2.x, p2.y);
                    ctx.lineTo(p4.x, p4.y);
                    ctx.lineTo(p3.x, p3.y);
                    ctx.closePath();
                    ctx.fill();
                }
            }
        }
        
        // Reset shadow
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
    }
    
    // Draw wireframe with glow
    if (showWireframe) {
        ctx.strokeStyle = theme.foreground;
        ctx.lineWidth = 1.5;
        ctx.shadowBlur = 3;
        ctx.shadowColor = theme.foreground;
        
        // Draw grid lines along strike (X direction)
        for (let i = 0; i < projected.length; i++) {
            let lastPoint = null;
            for (let j = 0; j < projected[i].length; j++) {
                const point = projected[i][j];
                if (point && lastPoint) {
                    // Only draw if both points are visible
                    line(lastPoint, point, theme.grid, 1.5);
                }
                if (point) lastPoint = point;
            }
        }
        
        // Draw grid lines along expiration (Y direction)
        for (let j = 0; j < (projected[0]?.length || 0); j++) {
            let lastPoint = null;
            for (let i = 0; i < projected.length; i++) {
                const point = projected[i]?.[j];
                if (point && lastPoint) {
                    line(lastPoint, point, theme.grid, 1.5);
                }
                if (point) lastPoint = point;
            }
        }
        
        ctx.shadowBlur = 0;
    }
    
    // Draw points with glow
    if (showPoints) {
        projected.forEach(row => {
            row.forEach(proj => {
                if (proj) {
                    const color = getColor4D(proj.original, colorDimension);
                    
                    // Draw glow
                    ctx.shadowBlur = 6;
                    ctx.shadowColor = color;
                    
                    ctx.fillStyle = color;
                    ctx.strokeStyle = theme.foreground;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.arc(proj.x, proj.y, 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
            });
        });
        
        ctx.shadowBlur = 0;
    }
    
    // Draw axes - axes start at origin (0,0,0) in scaled space
    drawAxes(bounds, 0, 0, 0);
}

// Draw axes with proper scaling and labels
function drawAxes(bounds, offsetXScaled, offsetYScaled, offsetZScaled) {
    // Axes should start at the origin (center of data in scaled space)
    // Origin is where offsetX/Y/Z are in scaled coordinates
    const origin = project3D(offsetXScaled, offsetYScaled, offsetZScaled, bounds);
    if (!origin || !isFinite(origin.x) || !isFinite(origin.y)) return;
    
    // Axes extend from origin (0,0,0) in scaled space
    // X axis extends in +X direction (positive X, Strike increases)
    // Y axis extends in -Y direction (negative Y, IV increases upward)
    // Z axis extends in +Z direction (positive Z, Days to Exp increases)
    
    // Calculate actual axis lengths from data ranges
    const xAxisLength = bounds.xRange * bounds.xScaleFactor;
    const yAxisLength = bounds.yRange * bounds.yScaleFactor; // Already includes amplification
    const zAxisLength = bounds.zRange * bounds.zScaleFactor;
    
    // Add glow to axes
    ctx.shadowBlur = 4;
    ctx.shadowColor = theme.foreground;
    
    // X axis (Strike) - pointing right from origin
    // Axis extends from origin (0,0,0) to (xAxisLength, 0, 0)
    const xEndScaled = xAxisLength;
    const xEnd = project3D(xEndScaled, 0, 0, bounds);
    if (xEnd) {
        line(origin, xEnd, theme.foreground, 2);
        // Draw tick marks and labels
        for (let i = 0; i <= 4; i++) {
            const t = i / 4; // 0 (min) to 1 (max)
            const tickXScaled = xAxisLength * t;
            const tickProj = project3D(tickXScaled, 0, 0, bounds);
            if (tickProj && isFinite(tickProj.x) && isFinite(tickProj.y)) {
                line(
                    {x: tickProj.x, y: tickProj.y - 5},
                    {x: tickProj.x, y: tickProj.y + 5},
                    theme.foreground,
                    1
                );
                // Label with actual strike price value
                const value = bounds.minX + (bounds.maxX - bounds.minX) * t;
                ctx.shadowBlur = 3;
                ctx.shadowColor = theme.background;
                ctx.fillStyle = theme.foreground;
                ctx.font = '13px monospace';
                ctx.textAlign = 'center';
                ctx.fillText('$' + Math.round(value), tickProj.x, tickProj.y + 22);
            }
        }
        ctx.shadowBlur = 3;
        ctx.shadowColor = theme.background;
        ctx.fillStyle = theme.foreground;
        ctx.font = '15px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('Strike Price', xEnd.x + 12, xEnd.y);
    }
    
    // Y axis (IV) - pointing upward (negative Y in 3D space, appears up on screen)
    // Axis extends from origin (0,0,0) to (0, -yAxisLength, 0)
    // Negative Y because higher IV values are mapped to negative Y (appears "up")
    const yEndScaled = -yAxisLength;
    const yEnd = project3D(0, yEndScaled, 0, bounds);
    if (yEnd) {
        line(origin, yEnd, theme.foreground, 2);
        // Draw tick marks and labels
        for (let i = 0; i <= 4; i++) {
            const t = i / 4; // 0 (min) to 1 (max)
            const tickYScaled = -yAxisLength * t; // Negative Y
            const tickProj = project3D(0, tickYScaled, 0, bounds);
            if (tickProj && isFinite(tickProj.x) && isFinite(tickProj.y)) {
                line(
                    {x: tickProj.x - 5, y: tickProj.y},
                    {x: tickProj.x + 5, y: tickProj.y},
                    theme.foreground,
                    1
                );
                // Label with actual IV value (t=0 is min, t=1 is max)
                const value = bounds.minY + (bounds.maxY - bounds.minY) * t;
                ctx.shadowBlur = 3;
                ctx.shadowColor = theme.background;
                ctx.fillStyle = theme.foreground;
                ctx.font = '13px monospace';
                ctx.textAlign = 'right';
                ctx.fillText((value * 100).toFixed(2) + '%', tickProj.x - 12, tickProj.y + 4);
            }
        }
        ctx.shadowBlur = 3;
        ctx.shadowColor = theme.background;
        ctx.fillStyle = theme.foreground;
        ctx.font = '15px monospace';
        ctx.textAlign = 'center';
        ctx.save();
        ctx.translate(yEnd.x - 18, yEnd.y);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('Implied Volatility', 0, 0);
        ctx.restore();
    }
    
    // Z axis (Days to Expiration) - pointing forward (positive Z)
    // Axis extends from origin (0,0,0) to (0, 0, zAxisLength)
    const zEndScaled = zAxisLength;
    const zEnd = project3D(0, 0, zEndScaled, bounds);
    if (zEnd) {
        line(origin, zEnd, theme.foreground, 2);
        // Draw tick marks and labels
        for (let i = 0; i <= 4; i++) {
            const t = i / 4; // 0 (min) to 1 (max)
            const tickZScaled = zAxisLength * t;
            const tickProj = project3D(0, 0, tickZScaled, bounds);
            if (tickProj && isFinite(tickProj.x) && isFinite(tickProj.y)) {
                // Small tick mark perpendicular to Z axis
                const perp = project3D(5, 0, tickZScaled, bounds);
                if (perp && isFinite(perp.x) && isFinite(perp.y)) {
                    line(tickProj, perp, theme.foreground, 1);
                }
                // Label with actual days value
                const value = bounds.minZ + (bounds.maxZ - bounds.minZ) * t;
                ctx.shadowBlur = 3;
                ctx.shadowColor = theme.background;
                ctx.fillStyle = theme.foreground;
                ctx.font = '13px monospace';
                ctx.textAlign = 'left';
                ctx.fillText(Math.round(value) + 'd', tickProj.x + 12, tickProj.y + 4);
            }
        }
        ctx.shadowBlur = 3;
        ctx.shadowColor = theme.background;
        ctx.fillStyle = theme.foreground;
        ctx.font = '15px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('Days to Expiration', zEnd.x + 12, zEnd.y - 10);
    }
    
    // Reset shadow
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
}

// Draw chart
function drawChart() {
    clear();
    
    if (surfacePoints.length > 0) {
        drawSurface();
    } else {
        // Show message
        ctx.fillStyle = theme.foreground;
        ctx.font = '20px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Load CSV data to view volatility surface', canvas.width / 2, canvas.height / 2);
    }
}

// Update info panel
function updateInfo() {
    if (optionData.length === 0) {
        document.getElementById('data-count').textContent = '0';
        document.getElementById('exp-count').textContent = '0';
        document.getElementById('strike-range').textContent = '-';
        document.getElementById('iv-range').textContent = '-';
        return;
    }
    
    document.getElementById('data-count').textContent = optionData.length.toLocaleString();
    
    const expirations = [...new Set(optionData.map(d => formatDate(d.expiration)))];
    document.getElementById('exp-count').textContent = expirations.length;
    
    const strikes = optionData.map(d => d.strike);
    const minStrike = Math.min(...strikes);
    const maxStrike = Math.max(...strikes);
    document.getElementById('strike-range').textContent = `$${minStrike.toFixed(0)} - $${maxStrike.toFixed(0)}`;
    
    const ivs = optionData.filter(d => d.iv > 0).map(d => d.iv * 100);
    if (ivs.length > 0) {
        const minIV = Math.min(...ivs);
        const maxIV = Math.max(...ivs);
        document.getElementById('iv-range').textContent = `${minIV.toFixed(2)}% - ${maxIV.toFixed(2)}%`;
    } else {
        document.getElementById('iv-range').textContent = '-';
    }
}

// Get selected expirations from checkboxes
function getSelectedExpirations() {
    const checkboxes = document.querySelectorAll('#expiration-checkboxes input[type="checkbox"]:checked');
    return Array.from(checkboxes).map(cb => cb.value);
}

// Toggle all expirations
function toggleAllExpirations() {
    const selectAll = document.getElementById('select-all-exp');
    const checkboxes = document.querySelectorAll('#expiration-checkboxes input[type="checkbox"]');
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    
    checkboxes.forEach(cb => {
        cb.checked = !allChecked;
    });
    selectAll.checked = !allChecked;
    
    buildSurface();
    drawChart();
}

// Update expiration checkboxes
function updateExpirationCheckboxes() {
    const expirations = [...new Set(optionData.map(d => formatDate(d.expiration)))].sort((a, b) => {
        // Sort by days to expiration
        const dateA = optionData.find(d => formatDate(d.expiration) === a)?.expiration || new Date();
        const dateB = optionData.find(d => formatDate(d.expiration) === b)?.expiration || new Date();
        return dateA - dateB;
    });
    
    const container = document.getElementById('expiration-checkboxes');
    container.innerHTML = '';
    
    expirations.forEach(exp => {
        const div = document.createElement('div');
        div.className = 'checkbox-group';
        div.style.marginBottom = '4px';
        
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = `exp-${exp.replace(/\s+/g, '-')}`;
        checkbox.value = exp;
        checkbox.checked = true;
        checkbox.addEventListener('change', () => {
            updateSelectAllState();
            buildSurface();
            drawChart();
        });
        
        const label = document.createElement('label');
        label.htmlFor = checkbox.id;
        label.textContent = exp;
        label.style.cursor = 'pointer';
        label.style.fontSize = '11px';
        
        div.appendChild(checkbox);
        div.appendChild(label);
        container.appendChild(div);
    });
    
    // Update select all checkbox state
    updateSelectAllState();
}

// Update select all checkbox state
function updateSelectAllState() {
    const checkboxes = document.querySelectorAll('#expiration-checkboxes input[type="checkbox"]');
    const selectAll = document.getElementById('select-all-exp');
    
    if (checkboxes.length === 0) {
        selectAll.checked = false;
        return;
    }
    
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    selectAll.checked = allChecked;
}

// Load CSV file
async function loadCSV(file) {
    try {
        const text = await file.text();
        optionData = parseCSV(text);
        
        // Update expiration checkboxes
        updateExpirationCheckboxes();
        
        buildSurface();
        drawChart();
        
        showStatus('Data loaded successfully', 'success');
    } catch (e) {
        showStatus('Error loading CSV: ' + e.message, 'error');
        console.error(e);
    }
}

// Load default CSV
async function loadDefaultCSV() {
    try {
        showStatus('Loading default data...', 'success');
        const response = await fetch('reference/spy_quotedata.csv');
        if (!response.ok) {
            throw new Error('Failed to load default CSV');
        }
        const text = await response.text();
        const blob = new Blob([text], { type: 'text/csv' });
        const file = new File([blob], 'spy_quotedata.csv', { type: 'text/csv' });
        await loadCSV(file);
    } catch (e) {
        showStatus('Error loading default CSV: ' + e.message, 'error');
    }
}

// Show status message
function showStatus(message, type = 'success') {
    const status = document.getElementById('status');
    status.textContent = message;
    status.className = 'status ' + type;
    status.style.display = 'block';
    setTimeout(() => {
        status.style.display = 'none';
    }, 3000);
}

// Initialize
loadTheme().then(() => {
    // File input handler
    document.getElementById('csv-file').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            loadCSV(file);
        }
    });
    
    // Control handlers
    document.getElementById('option-type').addEventListener('change', () => {
        buildSurface();
        drawChart();
    });
    
    document.getElementById('color-dimension').addEventListener('change', () => {
        drawChart();
    });
    
    // Select all checkbox handler
    document.getElementById('select-all-exp').addEventListener('change', (e) => {
        const checkboxes = document.querySelectorAll('#expiration-checkboxes input[type="checkbox"]');
        checkboxes.forEach(cb => {
            cb.checked = e.target.checked;
        });
        buildSurface();
        drawChart();
    });
    
    // Make toggleAllExpirations globally available
    window.toggleAllExpirations = toggleAllExpirations;
    
    document.getElementById('rot-x').addEventListener('input', (e) => {
        viewState.rotationX = parseInt(e.target.value);
        document.getElementById('rot-x-value').textContent = viewState.rotationX + '°';
        drawChart();
    });
    
    document.getElementById('rot-y').addEventListener('input', (e) => {
        viewState.rotationY = parseInt(e.target.value);
        document.getElementById('rot-y-value').textContent = viewState.rotationY + '°';
        drawChart();
    });
    
    document.getElementById('zoom').addEventListener('input', (e) => {
        viewState.zoom = parseInt(e.target.value);
        document.getElementById('zoom-value').textContent = viewState.zoom + '%';
        drawChart();
    });
    
    document.getElementById('show-wireframe').addEventListener('change', drawChart);
    document.getElementById('show-surface').addEventListener('change', drawChart);
    document.getElementById('show-points').addEventListener('change', drawChart);
    
    // Mouse controls for rotation
    canvas.addEventListener('mousedown', (e) => {
        mouseDown = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        canvas.style.cursor = 'grabbing';
    });
    
    canvas.addEventListener('mousemove', (e) => {
        if (mouseDown) {
            const deltaX = e.clientX - lastMouseX;
            const deltaY = e.clientY - lastMouseY;
            
            // Increased sensitivity for better control
            viewState.rotationY += deltaX * 1.2; // Increased from 0.5
            viewState.rotationX += deltaY * 1.2; // Increased from 0.5
            
            viewState.rotationX = Math.max(0, Math.min(360, viewState.rotationX));
            viewState.rotationY = Math.max(0, Math.min(360, viewState.rotationY));
            
            document.getElementById('rot-x').value = viewState.rotationX;
            document.getElementById('rot-y').value = viewState.rotationY;
            document.getElementById('rot-x-value').textContent = Math.round(viewState.rotationX) + '°';
            document.getElementById('rot-y-value').textContent = Math.round(viewState.rotationY) + '°';
            
            lastMouseX = e.clientX;
            lastMouseY = e.clientY;
            
            drawChart();
        }
    });
    
    // Wheel zoom with better sensitivity
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -3 : 3; // Reduced step for smoother zoom
        viewState.zoom = Math.max(50, Math.min(200, viewState.zoom + delta));
        document.getElementById('zoom').value = viewState.zoom;
        document.getElementById('zoom-value').textContent = viewState.zoom + '%';
        drawChart();
    });
    
    canvas.addEventListener('mouseup', (e) => {
        mouseDown = false;
        mouseButton = 0;
        canvas.style.cursor = 'move';
    });
    
    canvas.addEventListener('mouseleave', () => {
        mouseDown = false;
        mouseButton = 0;
        canvas.style.cursor = 'move';
    });
    
    // Prevent context menu on right click
    canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });
    
    // Track pressed keys for smooth navigation
    const keys = {};
    
    // Keyboard controls (zoom, WASD navigation, arrow keys for rotation)
    document.addEventListener('keydown', (e) => {
        // Check if we're not typing in an input field
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
            return;
        }
        
        keys[e.key.toLowerCase()] = true;
        
        // Zoom controls
        if (e.key === ',' || e.key === '<') {
            // < key zooms out
            e.preventDefault();
            viewState.zoom = Math.max(30, viewState.zoom - 5);
            document.getElementById('zoom').value = viewState.zoom;
            document.getElementById('zoom-value').textContent = viewState.zoom + '%';
            drawChart();
        } else if (e.key === '.' || e.key === '>') {
            // > key zooms in
            e.preventDefault();
            viewState.zoom = Math.min(200, viewState.zoom + 5);
            document.getElementById('zoom').value = viewState.zoom;
            document.getElementById('zoom-value').textContent = viewState.zoom + '%';
            drawChart();
        }
        
        // Arrow keys for rotation
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            viewState.rotationX = Math.max(0, viewState.rotationX - 5);
            document.getElementById('rot-x').value = viewState.rotationX;
            document.getElementById('rot-x-value').textContent = Math.round(viewState.rotationX) + '°';
            drawChart();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            viewState.rotationX = Math.min(360, viewState.rotationX + 5);
            document.getElementById('rot-x').value = viewState.rotationX;
            document.getElementById('rot-x-value').textContent = Math.round(viewState.rotationX) + '°';
            drawChart();
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            viewState.rotationY = Math.max(0, viewState.rotationY - 5);
            document.getElementById('rot-y').value = viewState.rotationY;
            document.getElementById('rot-y-value').textContent = Math.round(viewState.rotationY) + '°';
            drawChart();
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            viewState.rotationY = Math.min(360, viewState.rotationY + 5);
            document.getElementById('rot-y').value = viewState.rotationY;
            document.getElementById('rot-y-value').textContent = Math.round(viewState.rotationY) + '°';
            drawChart();
        }
        
        // WASD navigation for panning (handled in continuousNavigation)
    });
    
    document.addEventListener('keyup', (e) => {
        keys[e.key.toLowerCase()] = false;
    });
    
    // Continuous navigation (for smooth WASD movement)
    let lastFrameTime = Date.now();
    function continuousNavigation() {
        const now = Date.now();
        const deltaTime = Math.min((now - lastFrameTime) / 16, 2); // Cap at 2x normal speed
        lastFrameTime = now;
        
        const panSpeed = 2 * deltaTime; // Increased pan speed for better responsiveness
        let needsUpdate = false;
        
        if (keys['w']) {
            viewState.centerY -= panSpeed;
            needsUpdate = true;
        }
        if (keys['s']) {
            viewState.centerY += panSpeed;
            needsUpdate = true;
        }
        if (keys['a']) {
            viewState.centerX -= panSpeed;
            needsUpdate = true;
        }
        if (keys['d']) {
            viewState.centerX += panSpeed;
            needsUpdate = true;
        }
        
        if (needsUpdate) {
            drawChart();
        }
        
        requestAnimationFrame(continuousNavigation);
    }
    continuousNavigation();
    
    // Reset view function
    window.resetView = function() {
        viewState.rotationX = 60;
        viewState.rotationY = 30;
        viewState.zoom = 60;
        viewState.centerX = 0;
        viewState.centerY = 0;
        
        document.getElementById('rot-x').value = viewState.rotationX;
        document.getElementById('rot-y').value = viewState.rotationY;
        document.getElementById('zoom').value = viewState.zoom;
        document.getElementById('rot-x-value').textContent = Math.round(viewState.rotationX) + '°';
        document.getElementById('rot-y-value').textContent = Math.round(viewState.rotationY) + '°';
        document.getElementById('zoom-value').textContent = viewState.zoom + '%';
        drawChart();
    };
    
    // Make loadDefaultCSV globally available
    window.loadDefaultCSV = loadDefaultCSV;
    
    // Load default data on startup
    loadDefaultCSV();
});
