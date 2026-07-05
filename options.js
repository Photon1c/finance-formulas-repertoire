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
            document.querySelector('.controls').style.borderColor = theme.foreground;
            const inputs = document.querySelectorAll('input, select');
            inputs.forEach(input => {
                input.style.color = theme.foreground;
                input.style.borderColor = theme.foreground;
            });
            const button = document.querySelector('button');
            button.style.background = theme.foreground;
            button.style.color = theme.background;
        }
    } catch (e) {
        console.log('Using default theme');
    }
}

const canvas = document.getElementById('chart');
const ctx = canvas.getContext('2d');

// Store current chart bounds for mouse interaction
let currentBounds = null;

// Make canvas fit container
function resizeCanvas() {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    drawChart(); // Redraw when resized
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

// Convert chart coordinates to screen coordinates
function chartToScreen(x, y, bounds) {
    const xScale = (canvas.width - bounds.padding * 2) / (bounds.maxX - bounds.minX);
    const yScale = (canvas.height - bounds.padding * 2) / (bounds.maxY - bounds.minY);
    
    return {
        x: bounds.padding + (x - bounds.minX) * xScale,
        y: canvas.height - bounds.padding - (y - bounds.minY) * yScale
    };
}

// Convert screen coordinates to chart coordinates
function screenToChart(screenX, screenY, bounds) {
    const xScale = (canvas.width - bounds.padding * 2) / (bounds.maxX - bounds.minX);
    const yScale = (canvas.height - bounds.padding * 2) / (bounds.maxY - bounds.minY);
    
    return {
        x: bounds.minX + (screenX - bounds.padding) / xScale,
        y: bounds.maxY - (screenY - bounds.padding) / yScale
    };
}

// Calculate option payoff
function calculatePayoff(contractType, spotPrice, strikePrice, premium, underlyingPrice) {
    let intrinsicValue;
    
    if (contractType === 'call') {
        intrinsicValue = Math.max(0, underlyingPrice - strikePrice);
    } else { // put
        intrinsicValue = Math.max(0, strikePrice - underlyingPrice);
    }
    
    // Payoff = intrinsic value - premium paid
    return intrinsicValue - premium;
}

// Draw grid
function drawGrid(bounds) {
    const gridSteps = 10;
    const xStep = (bounds.maxX - bounds.minX) / gridSteps;
    const yStep = (bounds.maxY - bounds.minY) / gridSteps;
    
    // Vertical grid lines
    for (let i = 0; i <= gridSteps; i++) {
        const x = bounds.minX + i * xStep;
        const screenX = chartToScreen(x, bounds.minY, bounds).x;
        line(
            {x: screenX, y: bounds.padding},
            {x: screenX, y: canvas.height - bounds.padding},
            theme.grid,
            1
        );
    }
    
    // Horizontal grid lines
    for (let i = 0; i <= gridSteps; i++) {
        const y = bounds.minY + i * yStep;
        const screenY = chartToScreen(bounds.minX, y, bounds).y;
        line(
            {x: bounds.padding, y: screenY},
            {x: canvas.width - bounds.padding, y: screenY},
            theme.grid,
            1
        );
    }
}

// Draw axes
function drawAxes(bounds) {
    // X-axis (zero line)
    const zeroY = chartToScreen(0, 0, bounds).y;
    line(
        {x: bounds.padding, y: zeroY},
        {x: canvas.width - bounds.padding, y: zeroY},
        theme.foreground,
        2
    );
    
    // Y-axis (zero line)
    const zeroX = chartToScreen(0, 0, bounds).x;
    line(
        {x: zeroX, y: bounds.padding},
        {x: zeroX, y: canvas.height - bounds.padding},
        theme.foreground,
        2
    );
}

// Draw labels
function drawLabels(bounds, strikePrice) {
    ctx.fillStyle = theme.foreground;
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    
    // X-axis label
    const xLabelY = canvas.height - bounds.padding + 35;
    ctx.fillText('Underlying Price ($)', canvas.width / 2, xLabelY);
    
    // Y-axis label
    ctx.save();
    ctx.translate(15, canvas.height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Profit / Loss ($)', 0, 0);
    ctx.restore();
    
    // Strike price marker (only if not overlapping with spot)
    const spotPrice = parseFloat(document.getElementById('spot-price').value) || 100;
    if (strikePrice >= bounds.minX && strikePrice <= bounds.maxX) {
        const strikeX = chartToScreen(strikePrice, bounds.minY, bounds).x;
        const strikeY = canvas.height - bounds.padding;
        line(
            {x: strikeX, y: strikeY - 5},
            {x: strikeX, y: strikeY + 5},
            theme.accent,
            2
        );
        
        // Position label to avoid overlap
        const spotX = chartToScreen(spotPrice, bounds.minY, bounds).x;
        const distance = Math.abs(strikeX - spotX);
        let labelY = strikeY + 10;
        
        // If too close to spot marker, move label down
        if (distance < 80 && strikeX < spotX) {
            labelY = strikeY + 30;
        } else if (distance < 80 && strikeX > spotX) {
            labelY = strikeY + 30;
        }
        
        ctx.fillText(`Strike: $${strikePrice.toFixed(2)}`, strikeX, labelY);
    }
    
    // Current spot marker (only if visible on chart)
    if (spotPrice >= bounds.minX && spotPrice <= bounds.maxX) {
        const spotX = chartToScreen(spotPrice, bounds.minY, bounds).x;
        const strikeY = canvas.height - bounds.padding;
        line(
            {x: spotX, y: strikeY - 8},
            {x: spotX, y: strikeY + 8},
            theme.foreground,
            2
        );
        
        // Position label to avoid overlap with strike
        const strikeX = chartToScreen(strikePrice, bounds.minY, bounds).x;
        const distance = Math.abs(spotX - strikeX);
        let labelY = strikeY + 25;
        
        // If too close to strike marker, adjust position
        if (distance < 80 && spotX < strikeX) {
            labelY = strikeY + 45;
        } else if (distance < 80 && spotX > strikeX) {
            labelY = strikeY + 45;
        }
        
        ctx.fillText(`Spot: $${spotPrice.toFixed(2)}`, spotX, labelY);
    }
    
    // Draw price labels on X-axis (reduced to avoid clutter)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const numLabels = 6;
    const priceStep = (bounds.maxX - bounds.minX) / numLabels;
    const labelY = canvas.height - bounds.padding + 10;
    for (let i = 0; i <= numLabels; i++) {
        const price = bounds.minX + i * priceStep;
        const labelX = chartToScreen(price, bounds.minY, bounds).x;
        ctx.fillText(`$${price.toFixed(0)}`, labelX, labelY);
    }
    
    // Draw P/L labels on Y-axis (reduced to avoid clutter)
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const numPlLabels = 6;
    const plStep = (bounds.maxY - bounds.minY) / numPlLabels;
    const labelX = bounds.padding - 5;
    for (let i = 0; i <= numPlLabels; i++) {
        const pl = bounds.minY + i * plStep;
        const labelY = chartToScreen(bounds.minX, pl, bounds).y;
        ctx.fillText(`$${pl.toFixed(0)}`, labelX, labelY);
    }
}

// Draw current position marker (only if not hovering)
function drawCurrentPosition(contractType, spotPrice, strikePrice, premium, bounds) {
    // Don't draw static marker if mouse is hovering (crosshair is shown instead)
    if (canvas && canvas.dataset.mouseHovering === 'true') return;
    
    if (spotPrice < bounds.minX || spotPrice > bounds.maxX) return;
    
    const currentPL = calculatePayoff(contractType, spotPrice, strikePrice, premium, spotPrice);
    const posX = chartToScreen(spotPrice, bounds.minY, bounds).x;
    const posY = chartToScreen(spotPrice, currentPL, bounds).y;
    
    // Draw vertical line from axis to current position
    const axisY = chartToScreen(spotPrice, 0, bounds).y;
    line(
        {x: posX, y: axisY},
        {x: posX, y: posY},
        theme.accent,
        1
    );
    
    // Draw marker circle
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(posX, posY, 6, 0, Math.PI * 2);
    ctx.fill();
    
    // Draw P/L label (position to avoid overlap)
    ctx.fillStyle = theme.foreground;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = currentPL >= 0 ? 'bottom' : 'top';
    const labelOffset = currentPL >= 0 ? -20 : 20;
    
    // Check if label would overlap with axis labels
    const strikeX = chartToScreen(strikePrice, bounds.minY, bounds).x;
    const distanceFromStrike = Math.abs(posX - strikeX);
    const adjustedOffset = distanceFromStrike < 60 ? (currentPL >= 0 ? -35 : 35) : labelOffset;
    
    ctx.fillText(`P/L: $${currentPL.toFixed(2)}`, posX, posY + adjustedOffset);
}

// Draw payoff curve
function drawPayoffCurve(contractType, strikePrice, premium, bounds) {
    const numPoints = 200;
    const priceRange = bounds.maxX - bounds.minX;
    const priceStep = priceRange / numPoints;
    
    const points = [];
    for (let i = 0; i <= numPoints; i++) {
        const underlyingPrice = bounds.minX + i * priceStep;
        const payoff = calculatePayoff(contractType, 0, strikePrice, premium, underlyingPrice);
        points.push({x: underlyingPrice, y: payoff});
    }
    
    // Draw the curve
    for (let i = 0; i < points.length - 1; i++) {
        const p1 = chartToScreen(points[i].x, points[i].y, bounds);
        const p2 = chartToScreen(points[i + 1].x, points[i + 1].y, bounds);
        line(p1, p2, theme.foreground, 3);
    }
    
    // Highlight break-even point
    let breakEven;
    if (contractType === 'call') {
        breakEven = strikePrice + premium;
    } else {
        breakEven = strikePrice - premium;
    }
    
    if (breakEven >= bounds.minX && breakEven <= bounds.maxX) {
        const beY = chartToScreen(breakEven, 0, bounds).y;
        const beX = chartToScreen(breakEven, bounds.minY, bounds).x;
        
        // Draw break-even marker
        ctx.fillStyle = theme.accent;
        ctx.beginPath();
        ctx.arc(beX, beY, 5, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.fillStyle = theme.foreground;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`BE: $${breakEven.toFixed(2)}`, beX, beY + 10);
    }
}

// Draw chart
function drawChart() {
    clear();
    
    const contractType = document.getElementById('contract-type').value;
    const spotPrice = parseFloat(document.getElementById('spot-price').value) || 100;
    const strikePrice = parseFloat(document.getElementById('strike-price').value) || 100;
    const premium = parseFloat(document.getElementById('entry-price').value) || 5;
    
    // Calculate bounds for chart
    const centerPrice = Math.max(spotPrice, strikePrice);
    const rangeMultiplier = 1.5;
    const priceRange = Math.max(
        Math.abs(strikePrice - spotPrice) * 2,
        strikePrice * 0.5,
        50
    );
    const minPrice = Math.max(0, centerPrice - priceRange * rangeMultiplier);
    const maxPrice = centerPrice + priceRange * rangeMultiplier;
    
    // Calculate payoff range
    let maxPayoff = -premium;
    let minPayoff = -premium;
    
    // Test at strike price
    const payoffAtStrike = calculatePayoff(contractType, spotPrice, strikePrice, premium, strikePrice);
    
    // Test extremes
    const payoffAtMax = calculatePayoff(contractType, spotPrice, strikePrice, premium, maxPrice);
    const payoffAtMin = calculatePayoff(contractType, spotPrice, strikePrice, premium, minPrice);
    
    maxPayoff = Math.max(maxPayoff, payoffAtMax, payoffAtMin, payoffAtStrike);
    minPayoff = Math.min(minPayoff, payoffAtMax, payoffAtMin, payoffAtStrike);
    
    // For calls/puts, adjust bounds
    if (contractType === 'call') {
        maxPayoff = Math.max(maxPayoff, maxPrice - strikePrice - premium);
    } else {
        maxPayoff = Math.max(maxPayoff, strikePrice - premium);
    }
    
    // Add padding
    const payoffRange = maxPayoff - minPayoff || 1;
    maxPayoff += payoffRange * 0.15;
    minPayoff -= payoffRange * 0.15;
    
    const bounds = {
        minX: minPrice,
        maxX: maxPrice,
        minY: minPayoff,
        maxY: maxPayoff,
        padding: 70  // Increased padding for better text spacing
    };
    
    // Store bounds for mouse interaction
    currentBounds = bounds;
    
    // Draw components
    drawGrid(bounds);
    drawAxes(bounds);
    drawPayoffCurve(contractType, strikePrice, premium, bounds);
    drawCurrentPosition(contractType, spotPrice, strikePrice, premium, bounds);
    drawLabels(bounds, strikePrice);
    
    // Update info panel (will be updated by mouse if hovering)
    if (!canvas.dataset.mouseHovering) {
        updateInfoPanel(contractType, spotPrice, strikePrice, premium);
    }
}

// Update information panel
function updateInfoPanel(contractType, spotPrice, strikePrice, premium, hoverPrice = null) {
    // Use hover price if provided, otherwise use spot price
    const priceToUse = hoverPrice !== null ? hoverPrice : spotPrice;
    const currentPL = calculatePayoff(contractType, spotPrice, strikePrice, premium, priceToUse);
    
    let breakEven;
    if (contractType === 'call') {
        breakEven = strikePrice + premium;
    } else {
        breakEven = strikePrice - premium;
    }
    
    // Max profit/loss (static values)
    let maxProfit, maxLoss;
    if (contractType === 'call') {
        maxProfit = 'Unlimited'; // Unlimited upside (theoretically)
        maxLoss = -premium;
    } else {
        // Put: max profit occurs when underlying price = 0
        maxProfit = strikePrice - premium;
        maxLoss = -premium;
    }
    
    // Update current P/L (dynamic based on hover or spot)
    if (hoverPrice !== null) {
        document.getElementById('current-pl').textContent = `$${currentPL.toFixed(2)} @ $${hoverPrice.toFixed(2)}`;
    } else {
        document.getElementById('current-pl').textContent = `$${currentPL.toFixed(2)}`;
    }
    document.getElementById('current-pl').style.color = currentPL >= 0 ? theme.foreground : '#FF0088';
    
    document.getElementById('break-even').textContent = `$${breakEven.toFixed(2)}`;
    
    // Max profit is now dynamic based on mouse position
    if (hoverPrice !== null && contractType === 'call') {
        // For calls, show theoretical max profit at hover price
        const hoverPL = calculatePayoff(contractType, spotPrice, strikePrice, premium, hoverPrice);
        document.getElementById('max-profit').textContent = `$${Math.max(hoverPL, maxLoss).toFixed(2)} @ $${hoverPrice.toFixed(2)}`;
    } else if (hoverPrice !== null && contractType === 'put') {
        // For puts, show profit at hover price
        const hoverPL = calculatePayoff(contractType, spotPrice, strikePrice, premium, hoverPrice);
        document.getElementById('max-profit').textContent = `$${hoverPL.toFixed(2)} @ $${hoverPrice.toFixed(2)}`;
    } else {
        // Static max profit
        if (typeof maxProfit === 'string') {
            document.getElementById('max-profit').textContent = maxProfit;
        } else {
            document.getElementById('max-profit').textContent = `$${maxProfit.toFixed(2)}`;
        }
    }
    
    document.getElementById('max-loss').textContent = `$${maxLoss.toFixed(2)}`;
    document.getElementById('info-panel').style.display = 'block';
}

// Make applyOptions globally accessible
window.applyOptions = function() {
    // Set default expiration date to today if not set
    const expirationInput = document.getElementById('expiration-date');
    if (!expirationInput.value) {
        const today = new Date();
        const nextMonth = new Date(today);
        nextMonth.setMonth(today.getMonth() + 1);
        expirationInput.value = nextMonth.toISOString().split('T')[0];
    }
    
    // Clear mouse hover state
    if (canvas) {
        canvas.dataset.mouseHovering = 'false';
    }
    
    drawChart();
};

// Mouse interaction for dynamic P/L
function setupMouseInteraction() {
    canvas.addEventListener('mousemove', (e) => {
        if (!currentBounds) return;
        
        const rect = canvas.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        
        // Check if mouse is within chart area
        if (mouseX >= currentBounds.padding && mouseX <= canvas.width - currentBounds.padding &&
            mouseY >= currentBounds.padding && mouseY <= canvas.height - currentBounds.padding) {
            
            // Convert mouse position to chart coordinates
            const chartCoords = screenToChart(mouseX, mouseY, currentBounds);
            const hoverPrice = chartCoords.x;
            
            // Clamp to valid price range
            if (hoverPrice >= currentBounds.minX && hoverPrice <= currentBounds.maxX) {
                canvas.dataset.mouseHovering = 'true';
                
                // Get current option parameters
                const contractType = document.getElementById('contract-type').value;
                const spotPrice = parseFloat(document.getElementById('spot-price').value) || 100;
                const strikePrice = parseFloat(document.getElementById('strike-price').value) || 100;
                const premium = parseFloat(document.getElementById('entry-price').value) || 5;
                
                // Update info panel with hover price
                updateInfoPanel(contractType, spotPrice, strikePrice, premium, hoverPrice);
                
                // Draw crosshair and update chart
                drawChart();
                drawCrosshair(mouseX, mouseY, hoverPrice, contractType, spotPrice, strikePrice, premium);
            }
        } else {
            canvas.dataset.mouseHovering = 'false';
            // Redraw without crosshair
            drawChart();
        }
    });
    
    canvas.addEventListener('mouseleave', () => {
        canvas.dataset.mouseHovering = 'false';
        drawChart(); // Redraw without crosshair
    });
}

// Draw crosshair at mouse position
function drawCrosshair(mouseX, mouseY, hoverPrice, contractType, spotPrice, strikePrice, premium) {
    if (!currentBounds) return;
    
    const hoverPL = calculatePayoff(contractType, spotPrice, strikePrice, premium, hoverPrice);
    const hoverScreenPos = chartToScreen(hoverPrice, hoverPL, currentBounds);
    
    // Draw crosshair lines
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    
    // Vertical line
    ctx.beginPath();
    ctx.moveTo(hoverScreenPos.x, currentBounds.padding);
    ctx.lineTo(hoverScreenPos.x, canvas.height - currentBounds.padding);
    ctx.stroke();
    
    // Horizontal line
    ctx.beginPath();
    ctx.moveTo(currentBounds.padding, hoverScreenPos.y);
    ctx.lineTo(canvas.width - currentBounds.padding, hoverScreenPos.y);
    ctx.stroke();
    
    ctx.setLineDash([]);
    
    // Draw marker at intersection
    ctx.fillStyle = theme.foreground;
    ctx.beginPath();
    ctx.arc(hoverScreenPos.x, hoverScreenPos.y, 8, 0, Math.PI * 2);
    ctx.fill();
    
    // Draw tooltip
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(hoverScreenPos.x + 15, hoverScreenPos.y - 25, 120, 40);
    
    ctx.fillStyle = theme.foreground;
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`Price: $${hoverPrice.toFixed(2)}`, hoverScreenPos.x + 20, hoverScreenPos.y - 10);
    ctx.fillText(`P/L: $${hoverPL.toFixed(2)}`, hoverScreenPos.x + 20, hoverScreenPos.y + 5);
}

// Initialize
loadTheme().then(() => {
    // Set default expiration date
    const expirationInput = document.getElementById('expiration-date');
    const today = new Date();
    const nextMonth = new Date(today);
    nextMonth.setMonth(today.getMonth() + 1);
    expirationInput.value = nextMonth.toISOString().split('T')[0];
    
    // Add input listeners for real-time updates
    const inputs = ['contract-type', 'spot-price', 'strike-price', 'entry-price'];
    inputs.forEach(id => {
        const element = document.getElementById(id);
        if (element) {
            element.addEventListener('input', () => {
                if (element.type === 'number' && element.value) {
                    canvas.dataset.mouseHovering = 'false';
                    drawChart();
                }
            });
            element.addEventListener('change', () => {
                canvas.dataset.mouseHovering = 'false';
                drawChart();
            });
        }
    });
    
    // Setup mouse interaction
    setupMouseInteraction();
    
    // Draw initial chart
    applyOptions();
});
