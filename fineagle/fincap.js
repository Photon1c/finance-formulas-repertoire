// --- Simulation Logic ---
let Policy = { max_hold_bars: 24, min_gamma: 0.05, min_delta: 0.20, max_delta: 0.55, min_delta_slope_to_hold: 0.00, take_profit_r: 2.0, stop_loss_r: 1.0, stall_bars: 3, entry_spread_bps: 8.0, exit_spread_bps: 8.0, fee_per_contract: 0.65, risk_per_trade_dollars: 100.0, contracts: 1 };

function sigmoid(x) { x = Math.max(Math.min(x, 60.0), -60.0); return 1.0 / (1.0 + Math.exp(-x)); }
function estimateGreeksProxy(close, closePrev, volProxy) { const dS = close - closePrev; const x = dS / Math.max(volProxy, 1e-4); const delta = sigmoid(x); return { delta, gamma: Math.abs(delta * (1 - delta)) * 4.0, iv: volProxy }; }
function generateData(periods = 400) { let price = 500; return Array.from({length: periods}, (_, i) => ({ close: price *= (1 + (Math.random() - 0.5) * 0.002) })); }

function simulate(df) {
    const windowSize = 20;
    for (let i = 0; i < df.length; i++) {
        if (i < 1) { df[i].vol = 0; df[i].delta = 0.5; df[i].gamma = 0; continue; }
        let sum = 0; for (let j = Math.max(0, i - windowSize); j <= i; j++) { const ret = (df[j].close - (df[j-1]?.close || df[j].close)) / (df[j-1]?.close || df[j].close); sum += ret * ret; }
        df[i].vol = Math.sqrt(sum / (i - Math.max(0, i - windowSize) + 1));
        const g = estimateGreeksProxy(df[i].close, df[i-1].close, df[i].vol);
        df[i].delta = g.delta; df[i].gamma = g.gamma; df[i].delta_slope = df[i].delta - (df[i-1].delta || 0.5);
    }
    const trades = []; let inTrade = false, entryIdx = -1, entryPrice = 0, stallCount = 0, equity = 0;
    for (let i = 20; i < df.length; i++) {
        const getPrice = (idx) => 1.0 + 50.0 * Math.abs((df[idx].close - (df[idx-1]?.close || df[idx].close)) / (df[idx-1]?.close || df[idx].close)) * df[idx].delta + 10.0 * df[idx].vol;
        if (!inTrade) {
            if (df[i].gamma >= Policy.min_gamma && df[i].delta >= Policy.min_delta && df[i].delta <= Policy.max_delta) {
                const base = getPrice(i); entryPrice = base + (base * (Policy.entry_spread_bps / 10000)); entryIdx = i; inTrade = true; stallCount = 0;
            }
        } else {
            const base = getPrice(i); const exitMark = Math.max(0.01, base - (base * (Policy.exit_spread_bps / 10000)));
            const pnl = (exitMark - entryPrice) * 100.0 * Policy.contracts - (Policy.fee_per_contract * Policy.contracts * 2);
            const r = pnl / Policy.risk_per_trade_dollars; const held = i - entryIdx; let reason = "";
            if (r >= Policy.take_profit_r) reason = "tp"; else if (r <= -Policy.stop_loss_r) reason = "sl"; else if (held >= Policy.max_hold_bars) reason = "time";
            else { if (df[i].delta_slope <= Policy.min_delta_slope_to_hold) stallCount++; else stallCount = 0; if (stallCount >= Policy.stall_bars) reason = "stall"; }
            if (reason) { equity += pnl; trades.push({ pnl, r, reason, equity }); inTrade = false; }
        }
        df[i].current_equity = equity;
    }
    return { df, trades };
}

// --- Graphics Engine ---
const BACKGROUND = "#050505", FOREGROUND = "#50FF50", GRID_COLOR = "#002200";
const game = document.getElementById("game"), ctx = game.getContext("2d");
const container = document.getElementById("game-container");

let currentVs = [], currentFs = [], currentDynamicLabels = [], currentPathData = [];
let mousePos = { x: -1000, y: -1000 };
let hoverIdx = -1;

// Navigation State
let targetPos = { x: 0, y: 0, z: 0 };
let cameraRot = { x: 0, y: 0 }; 
let zoom = 20; 
let mouseButton = -1;
let lastMouse = { x: 0, y: 0 };

function resizeCanvas() { 
    game.width = container.clientWidth; 
    game.height = container.clientHeight; 
}
window.addEventListener('resize', resizeCanvas); 
resizeCanvas();

const uiPanel = document.getElementById("ui-panel");
const toggleBtn = document.getElementById("toggle-ui");
toggleBtn.addEventListener('click', () => {
    uiPanel.classList.toggle('collapsed');
    toggleBtn.textContent = uiPanel.classList.contains('collapsed') ? '▶' : '◀';
    setTimeout(resizeCanvas, 310);
});

game.addEventListener('contextmenu', e => e.preventDefault());
game.addEventListener('mousedown', e => { 
    mouseButton = e.button; 
    lastMouse = { x: e.clientX, y: e.clientY }; 
});
window.addEventListener('mouseup', () => mouseButton = -1);
game.addEventListener('mousemove', e => {
    const rect = game.getBoundingClientRect();
    mousePos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    
    if (mouseButton === -1) return;
    const dx = e.clientX - lastMouse.x, dy = e.clientY - lastMouse.y;
    if (mouseButton === 0) { // Rotate
        cameraRot.y -= dx * 0.01; 
        cameraRot.x += dy * 0.01; 
    } else if (mouseButton === 2) { // Pan
        const s = 0.001 * zoom;
        const cosY = Math.cos(cameraRot.y), sinY = Math.sin(cameraRot.y);
        targetPos.x -= (dx * cosY - dy * sinY) * s;
        targetPos.z -= (dx * sinY + dy * cosY) * s;
    }
    lastMouse = { x: e.clientX, y: e.clientY };
});
window.addEventListener('wheel', e => { 
    const rect = game.getBoundingClientRect();
    if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        zoom = Math.max(0.1, Math.min(150, zoom + e.deltaY * 0.005)); 
        e.preventDefault();
    }
}, { passive: false });

const keys = {};
window.addEventListener('keydown', e => { 
    if (document.activeElement.tagName === 'INPUT') return; 
    keys[e.code] = true; 
    if(e.code==='KeyR') { targetPos = {x:0,y:0,z:0}; cameraRot = {x:0,y:0}; zoom=20; } 
});
window.addEventListener('keyup', e => keys[e.code] = false);

function project(p, scale) { 
    const s = (scale * game.height * 2.0) / Math.max(p.z, 0.1); 
    return { x: p.x * s, y: -p.y * s }; 
}
function rotate_xz({x, y, z}, a) { const c = Math.cos(a), s = Math.sin(a); return { x: x*c - z*s, y, z: x*s + z*c }; }
function rotate_yz({x, y, z}, a) { const c = Math.cos(a), s = Math.sin(a); return { x: x, y: y*c - z*s, z: y*s + z*c }; }

const staticLabels = [
    { text: "STRIKE (X)", pos: { x: 9.2, y: -9.0, z: -5.5 }, color: "#FF5050" },
    { text: "STRIKE (Y)", pos: { x: -9.2, y: 9.2, z: -5.5 }, color: "#FFFF50" },
    { text: "DELTA (Z)", pos: { x: -9.2, y: -9.0, z: 6.2 }, color: "#5050FF" }
];

function parseCSV(text) {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length < 2) return [];
    let headerIdx = lines.findIndex(l => l.toLowerCase().includes("strike") || l.toLowerCase().includes("last sale") || l.toLowerCase().includes("close"));
    if (headerIdx === -1) headerIdx = 0;
    const headers = lines[headerIdx].split(',').map(h => h.trim().toLowerCase());
    const strikeIdx = headers.indexOf("strike");
    const lastIdx = headers.indexOf("last sale") !== -1 ? headers.indexOf("last sale") : headers.indexOf("close");
    const targetIdx = strikeIdx !== -1 ? strikeIdx : (lastIdx !== -1 ? lastIdx : 0);
    return lines.slice(headerIdx + 1).map(l => {
        const cols = l.split(',');
        const val = parseFloat(cols[targetIdx]);
        return isNaN(val) ? null : val;
    }).filter(v => v !== null);
}

let simCount = 0;
async function runSimulation(manualData = null) {
    const params = {
        max_hold_bars: parseInt(document.getElementById("max_hold_bars").value),
        stall_bars: parseInt(document.getElementById("stall_bars").value),
        min_gamma: parseFloat(document.getElementById("min_gamma").value),
        min_delta_slope_to_hold: parseFloat(document.getElementById("min_delta_slope_to_hold").value),
        min_delta: parseFloat(document.getElementById("min_delta").value),
        max_delta: parseFloat(document.getElementById("max_delta").value),
        take_profit_r: parseFloat(document.getElementById("take_profit_r").value),
        stop_loss_r: parseFloat(document.getElementById("stop_loss_r").value),
        entry_spread_bps: parseFloat(document.getElementById("entry_spread_bps").value),
        risk_per_trade_dollars: parseFloat(document.getElementById("risk_per_trade_dollars").value)
    };
    const expiry = document.getElementById("expiry_select").value;
    const optionType = document.getElementById("option_type").value;
    Object.assign(Policy, params);

    let data;
    if (manualData) {
        data = simulate(manualData.map(p => ({ close: p })));
    } else {
        try {
            const query = new URLSearchParams({ 
                use_real_data: "true", 
                expiry: expiry,
                option_type: optionType,
                ...Policy 
            }).toString();
            const backendUrl = 'http://localhost:8008/api/simulate?' + query;
            const res = await fetch(backendUrl);
            if (!res.ok) throw new Error("API Error: " + res.status);
            const json = await res.json();
            data = { df: json.prices.map((p, i) => ({ close: p, delta: json.deltas[i], current_equity: json.equity[i] })), trades: json.trades };
        } catch (e) {
            console.warn("Using Local Fallback:", e.message);
            data = simulate(generateData(400));
        }
    }

    let nextVs = [], nextFs = [], nextLabels = [], nextPathData = [];
    const minP = Math.min(...data.df.map(d => d.close)), maxP = Math.max(...data.df.map(d => d.close)), rangeP = maxP - minP || 1;
    
    data.df.forEach((d, i) => {
        const x = (i / data.df.length) * 18 - 9;
        const y = ((d.close - minP) / rangeP) * 18 - 9;
        const z = (d.delta || 0.5) * 10 - 5;
        nextVs.push({ x, y, z });
        nextPathData.push({ price: d.close, delta: d.delta, index: i });
        if (i > 0) nextFs.push({ a: i - 1, b: i, color: FOREGROUND, w: 2 });
        if (i % 8 === 0) { 
            nextVs.push({ x, y: -9, z }); 
            nextFs.push({ a: i, b: nextVs.length - 1, color: "#004411", w: 1 }); 
        }
    });

    for (let i = 0; i <= 5; i++) {
        const vy = (i / 5) * 18 - 9;
        const vz = (i / 5) * 10 - 5;
        nextVs.push({x: -9, y: -9, z: vz}, {x: 9, y: -9, z: vz});
        nextFs.push({a: nextVs.length-2, b: nextVs.length-1, color: GRID_COLOR, w: 1});
        nextVs.push({x: vy, y: -9, z: -5}, {x: vy, y: -9, z: 5});
        nextFs.push({a: nextVs.length-2, b: nextVs.length-1, color: GRID_COLOR, w: 1});

        const priceAtTick = minP + (i / 5) * rangeP;
        nextLabels.push({ text: `$${priceAtTick.toFixed(2)}`, pos: { x: -10.5, y: vy, z: -5 }, color: "#FFFF50" });
    }

    nextVs.push({x: -9.1, y: -9, z: -5}, {x: 9.1, y: -9, z: -5}); // X
    nextFs.push({a: nextVs.length-2, b: nextVs.length-1, color: "#FF5050", w: 3});
    nextVs.push({x: -9, y: -9.1, z: -5}, {x: -9, y: 9.1, z: -5}); // Y
    nextFs.push({a: nextVs.length-2, b: nextVs.length-1, color: "#FFFF50", w: 3});
    nextVs.push({x: -9, y: -9, z: -5.1}, {x: -9, y: -9, z: 5.1}); // Z
    nextFs.push({a: nextVs.length-2, b: nextVs.length-1, color: "#5050FF", w: 3});

    currentVs = nextVs; currentFs = nextFs; currentDynamicLabels = nextLabels; currentPathData = nextPathData;

    simCount++;
    const totalPnl = data.trades.reduce((a, b) => a + (b.pnl || 0), 0);
    const statsEl = document.getElementById("stats");
    if (statsEl) {
        statsEl.innerHTML = `
            <div class="stat"><span>Sim Count:</span> <span>#${simCount}</span></div>
            <div class="stat"><span>Trades:</span> <span>${data.trades.length}</span></div>
            <div class="stat"><span>Total P/L:</span> <span style="color: ${totalPnl >= 0 ? '#80FF80' : '#FF8080'}">$${totalPnl.toFixed(2)}</span></div>
            <div class="stat"><span>Avg R:</span> <span>${(totalPnl / (Policy.risk_per_trade_dollars || 1) / (data.trades.length || 1)).toFixed(2)}</span></div>
        `;
    }
}

async function fetchExpiries() {
    const select = document.getElementById("expiry_select");
    try {
        const res = await fetch('http://localhost:8008/api/expiries');
        if (!res.ok) throw new Error("Backend not reached on port 8008");
        const json = await res.json();
        if (json.expiries.length === 0) {
            select.innerHTML = '<option value="">No Expiries Found</option>';
            return;
        }
        select.innerHTML = '<option value="">All Expiries</option>';
        json.expiries.forEach(e => {
            const opt = document.createElement("option");
            opt.value = e; opt.textContent = e;
            select.appendChild(opt);
        });
    } catch (e) {
        select.innerHTML = '<option value="">Offline (8008)</option>';
        console.warn("Expiry Fetch Error:", e.message);
    }
}

document.getElementById("run_sim").addEventListener("click", () => runSimulation());
document.getElementById("upload_btn").addEventListener("click", () => document.getElementById("csv_upload").click());
document.getElementById("csv_upload").addEventListener("change", e => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = ev => { const prices = parseCSV(ev.target.result); if (prices.length > 10) runSimulation(prices); };
        reader.readAsText(file);
    }
});

function frame() {
    const moveSpeed = 0.1, rotSpeed = 0.04;
    const cosY = Math.cos(cameraRot.y), sinY = Math.sin(cameraRot.y);
    
    if (keys['KeyW']) { targetPos.x += moveSpeed * sinY; targetPos.z += moveSpeed * cosY; }
    if (keys['KeyS']) { targetPos.x -= moveSpeed * sinY; targetPos.z -= moveSpeed * cosY; }
    if (keys['KeyA']) { targetPos.x -= moveSpeed * cosY; targetPos.z += moveSpeed * sinY; }
    if (keys['KeyD']) { targetPos.x += moveSpeed * cosY; targetPos.z -= moveSpeed * sinY; }
    if (keys['KeyQ']) targetPos.y += moveSpeed; if (keys['KeyE']) targetPos.y -= moveSpeed;
    if (keys['ArrowUp']) cameraRot.x += rotSpeed;
    if (keys['ArrowDown']) cameraRot.x -= rotSpeed;
    if (keys['ArrowLeft']) cameraRot.y += rotSpeed;
    if (keys['ArrowRight']) cameraRot.y -= rotSpeed;

    ctx.fillStyle = BACKGROUND; ctx.fillRect(0, 0, game.width, game.height);
    const cx = game.width / 2, cy = game.height / 2;

    hoverIdx = -1;
    let minHoverDist = 20;

    if (currentVs.length > 0) {
        currentFs.forEach(edge => {
            let a = {...currentVs[edge.a]}, b = {...currentVs[edge.b]};
            [a, b].forEach(p => {
                p.x -= targetPos.x; p.y -= targetPos.y; p.z -= targetPos.z;
                let r1 = rotate_xz(p, cameraRot.y);
                let r2 = rotate_yz(r1, cameraRot.x);
                Object.assign(p, r2); p.z += zoom * 2;
            });
            if (a.z > 0 && b.z > 0) {
                const p1 = project(a, 0.5), p2 = project(b, 0.5);
                ctx.lineWidth = edge.w; ctx.strokeStyle = edge.color; 
                ctx.beginPath(); ctx.moveTo(cx + p1.x, cy + p1.y); ctx.lineTo(cx + p2.x, cy + p2.y); ctx.stroke();
            }
        });

        for(let i=0; i<currentPathData.length; i++) {
            let p = {...currentVs[i]};
            p.x -= targetPos.x; p.y -= targetPos.y; p.z -= targetPos.z;
            let r1 = rotate_xz(p, cameraRot.y);
            let r2 = rotate_yz(r1, cameraRot.x);
            Object.assign(p, r2); p.z += zoom * 2;
            if (p.z > 0) {
                const proj = project(p, 0.5);
                const dx = (cx + proj.x) - mousePos.x;
                const dy = (cy + proj.y) - mousePos.y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < minHoverDist) { minHoverDist = dist; hoverIdx = i; }
            }
        }

        if (hoverIdx !== -1) {
            let p = {...currentVs[hoverIdx]};
            p.x -= targetPos.x; p.y -= targetPos.y; p.z -= targetPos.z;
            let r1 = rotate_xz(p, cameraRot.y);
            let r2 = rotate_yz(r1, cameraRot.x);
            Object.assign(p, r2); p.z += zoom * 2;
            const proj = project(p, 0.5);
            const d = currentPathData[hoverIdx];
            
            ctx.fillStyle = "#FFFFFF";
            ctx.beginPath(); ctx.arc(cx + proj.x, cy + proj.y, 5, 0, Math.PI*2); ctx.fill();
            
            ctx.font = "12px Courier New";
            const label = `Strike: $${d.price.toFixed(2)} | Delta: ${d.delta.toFixed(3)}`;
            const tw = ctx.measureText(label).width;
            ctx.fillStyle = "rgba(0,0,0,0.8)";
            ctx.fillRect(cx + proj.x + 10, cy + proj.y - 25, tw + 10, 20);
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(label, cx + proj.x + 15, cy + proj.y - 11);
        }

        ctx.font = "bold 14px Courier New";
        [...staticLabels, ...currentDynamicLabels].forEach(l => {
            let p = { ...l.pos };
            p.x -= targetPos.x; p.y -= targetPos.y; p.z -= targetPos.z;
            let r1 = rotate_xz(p, cameraRot.y);
            let r2 = rotate_yz(r1, cameraRot.x);
            Object.assign(p, r2);
            p.z += zoom * 2;
            if (p.z > 0) {
                const proj = project(p, 0.5);
                ctx.fillStyle = l.color;
                ctx.fillText(l.text, cx + proj.x, cy + proj.y);
            }
        });
    }
    requestAnimationFrame(frame);
}

fetchExpiries();
runSimulation();
requestAnimationFrame(frame);
