# Oil Transport Simulator - Project Handoff

## Overview

A React + Vite application featuring a Three.js-based 3D visualization of oil transportation logistics. Displays a neon wireframe Earth globe where oil is extracted from source countries and transported via animated, ship-shaped tankers to destination countries along great-circle routes. Real-time statistics track extraction, transportation, and delivery metrics.

## Technical Stack

- **Frontend**: React 18+ with Vite
- **3D Engine**: Three.js (ES Modules)
- **Controls**: OrbitControls for camera interaction
- **State Management**: React hooks with `useRef` for performance-optimized animation loop
- **Configuration**: JSON-based (`/public/countries.json`)
- **Materials**: `MeshStandardMaterial` for emissive glow effects

## Core Features

### 3D Visualization
- **Globe**: Yellow wireframe sphere (adjustable brightness 0-50%, default 0.1%)
- **Country Borders**: Lat/lon grid lines (every 5° lat, 10° lon) + GeoJSON support (optional)
- **Markers**: Fixed-size pulsing spheres with glow (no size scaling)
- **Tankers**: Rectangular ship shapes (20×4×3 units) with fixed size, proper orientation along paths
- **Paths**: White dashed trajectory lines (50px) with colored glow paths (60px) using `THREE.Line2`
- **Trails**: Color-coded trail lines showing tanker travel paths

### Simulation Mechanics
- Production rate → tanker spawn logic → great-circle travel
- Realistic calculations: distance, speed (knots), travel time
- Per-source import tracking for destinations
- Animation speed multiplier (1x, 5x, 10x, 50x)

### UI Components
- **Stats Panels**: Global, Source countries, Destinations (with per-source breakdowns)
- **Parameters Panel**: Source country selector, scenario presets, manual parameter sliders
- **Settings Panel**: Globe brightness, panel auto-hide options
- **Help Overlay**: Press `I` for instructions
- **Focus Mode**: Press `F` to minimize UI

### Controls
- **START/Play/Pause/Reset**: Simulation controls
- **Source Selector**: Dropdown to choose active source country
- **Scenario Presets**: Balanced, Surge Production, Slow Fleet, High-Capacity, Stress Test
- **Camera**: Mouse drag to orbit, scroll to zoom

## Configuration (`countries.json`)

```json
{
  "sources": [{"name": "Venezuela", "lat": 8.0, "lon": -66.0, "color": "#00FF88", "reserves": 300000000000}],
  "destinations": [{"name": "China", "lat": 35.0, "lon": 105.0, "color": "#FF0088"}],
  "agreements": [{"source": "Venezuela", "destination": "China"}]
}
```

## Key Improvements (Latest)

1. **Tanker Size**: Reduced from 60×12×8 to 20×4×3 units for better visual balance
2. **Fixed Scaling**: Tankers and country markers maintain fixed size (no pulsing size changes)
3. **Source Selector**: Added dropdown in Parameters panel to select active source country
4. **Path Traversal**: Tankers correctly traverse curved paths using `CatmullRomCurve3` and proper quaternion orientation
5. **Line2 Implementation**: All critical lines use `THREE.Line2` + `LineMaterial` for reliable thick rendering
6. **JSDoc Comments**: Added documentation to key functions

## Current State

### Working Features
- ✅ Globe rendering with adjustable brightness
- ✅ Country markers with fixed-size pulsing (opacity only)
- ✅ Tanker creation and path following
- ✅ Source country selection
- ✅ Scenario presets
- ✅ Real-time statistics panels
- ✅ Help overlay and focus mode
- ✅ Settings panel (brightness, auto-hide)

### Known Issues

1. **Tanker Visibility**: May not be visible - check console logs for spawn conditions
2. **Borders**: GeoJSON borders require `/public/data/world-borders.geojson` file (see README in that directory)
3. **Stats Updates**: Very aggressive update rate (0.01s) may cause performance issues with many tankers

## Code Structure

```
src/
  App.jsx              # Main component (Three.js scene, simulation, UI)
  App.css              # Neon styling
  components/
    HelpOverlay.jsx    # Instructions modal
    CountryLabel.jsx   # Hover labels
  hooks/
    useHotkeys.js      # Keyboard shortcuts
  utils/
    geoJsonLoader.js   # GeoJSON border parsing
    tankerPool.js      # Object pooling (not actively used)
public/
  countries.json       # Configuration
  data/
    world-borders.geojson  # Optional GeoJSON file
```

## Key Functions

- `createLine2()`: Creates thick lines using `THREE.Line2` + `LineMaterial`
- `createTanker()`: Creates ship-shaped tanker with path, trail, and visuals
- `createTankerPath()`: Generates curved path using `CatmullRomCurve3`
- `updateTankerLocal()`: Animation loop function for tanker movement and orientation
- `latLonToVector3()`: Converts geographic coordinates to 3D space

## Performance

- Animation loop uses `simStateRef` (useRef) to avoid React re-renders
- UI updates throttled to 0.01s (very aggressive for real-time stats)
- Line2 resolution updates every frame for proper rendering
- Object pooling available but not actively used

## Visual Design

- **Base**: Yellow wireframe globe (0.1% opacity default)
- **Borders**: Green (#00FF88) grid lines
- **Destinations**: Pink (China), Orange (Russia), Purple (UK), Blue (West)
- **Render Order**: Globe (-1) → Borders (8-9) → Paths (11-12) → Tankers (19-21)

## Next Steps

1. Debug tanker visibility (check spawn logic and console logs)
2. Add GeoJSON file for real country borders (optional enhancement)
3. Optimize UI update frequency for better performance
4. Test with multiple sources (multi-source support partially implemented)
5. Enhance tanker visuals (more detailed ship models)
