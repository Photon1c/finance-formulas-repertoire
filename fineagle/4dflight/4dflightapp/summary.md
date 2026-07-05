# 4D Option Flight Simulator - Technical Summary

## Project Overview

The **4D Option Flight Simulator** is a TypeScript/Three.js web application that visualizes financial market telemetry in a 3D kinematic state space. It treats option market dynamics as a "flight envelope" where market states are mapped to 3D coordinates, with time as the playback dimension.

**Purpose**: Enable traders and developers to visualize, replay, and interact with option structural envelopes and market telemetry data in an immersive 3D environment.

**Tech Stack**: Vite + TypeScript + Three.js (ESM)

## Architecture

### Core Concept

The application maps financial metrics to 3D coordinates:

- **X-axis**: Structural Airspeed = `|spot - flip| / ATR` (distance from flip point normalized by ATR)
- **Y-axis**: Load Factor = `IV / HV` (implied volatility vs. historical volatility ratio)
- **Z-axis**: Wall Proximity (normalized distance to Put/Call option walls)
- **4th Dimension (time)**: Represented through animation, color-coding, and temporal playback

### Application Flow

1. **Initialization**: App creates Three.js scene, camera, renderer, and OrbitControls
2. **Data Loading**: Loads `.jsonl` telemetry files (either from `/public` or via file upload)
3. **Scene Construction**: Builds flight envelope geometry, places jet model, initializes HUD
4. **Animation Loop**: Updates jet position, camera follow logic, HUD display based on current frame index
5. **User Interaction**: Supports replay controls (play/pause, scrub, speed), pilot mode (manual control), camera manipulation

### Key Components

#### 1. Main Application (`src/main.ts`)

**Class**: `App`

**Responsibilities**:

- Three.js scene/camera/renderer setup
- Animation loop orchestration
- Frame playback control (play/pause, speed, scrubbing)
- Camera follow logic (smooth lerp behind jet in replay mode)
- Event handling (keyboard, UI controls, file upload)
- Pilot mode state management and path tracking
- Custom scenario generation and synthetic path generation
- Pilot path export to JSONL

**Key State**:

- `frames: TelemetryFrame[]` - Current telemetry dataset
- `currentIndex: number` - Playback position
- `isPlaying: boolean` - Playback state
- `playbackSpeed: number` - Time multiplier
- `isPilotMode: boolean` - Manual control mode
- `pilotPos: { x, y, z }` - Pilot mode position
- `pilotPath: TelemetryFrame[]` - Tracked pilot path for export

**Methods**:

- `setFrames()` - Load new telemetry, rebuild envelope, reset jet
- `animate()` - Main render loop with delta time calculations
- `setupEvents()` - Bind all UI and keyboard event handlers
- `initDefault()` - Load default telemetry file or show intro cue

#### 2. Scene Components (`src/scene/`)

##### `envelope.ts` - FlightEnvelope

**Purpose**: 3D visualization of the flight envelope (structural boundaries)

**Implementation**:

- Creates translucent `BoxGeometry` based on telemetry bounds
- Adds threshold planes at X=1 and X=3 positions
- Renders 3D axis labels using `THREE.Sprite` with `CanvasTexture`
- Uses `MeshStandardMaterial` with emissive properties for neon green aesthetic

**Key Methods**:

- `addThresholdPlane()` - Creates plane meshes for structural thresholds
- `addLabel()` - Generates sprite-based 3D text labels

##### `jet.ts` - MarketJet

**Purpose**: Visual representation of the market state as a "jet" aircraft

**Implementation**:

- Cone-shaped mesh (using `ConeGeometry`) for jet body
- `LineBasicMaterial` trail showing path history
- Position updates based on current telemetry frame (x, y, z coordinates)
- Trail color coded by regime (CRUISE/MANEUVER/RUPTURE)
- Emissive material for visibility

**Key Methods**:

- `updatePosition()` - Sets jet mesh position from frame coordinates
- `addTrailPoint()` - Appends point to trail geometry
- `resetTrail()` - Clears trail for new dataset

##### `hud.ts` - HUD

**Purpose**: HTML overlay displaying telemetry data and controls

**Implementation**:

- Dynamically creates DOM elements (no template files)
- Updates in real-time based on current frame
- Displays: timestamp, spot, IV/HV, X/Y/Z coordinates, regime, flags
- Includes playback controls (play/pause, timeline scrubber, speed selector)
- Strategy selector dropdown (predefined telemetry files + "Custom Scenario" option)
- Custom scenario parameter panel (visible when "Custom Scenario" is selected)
  - Inputs: spot, flip, putWall, callWall, IV (%), HV (%), ATR, frameCount, durationMinutes, scenarioType
  - Load button to generate and load custom scenario
- Pilot mode checkbox with "EXPORT PILOT" button (visible when pilot mode enabled)
- Flag navigation buttons (`<< FLAG`, `FLAG >>`)
- Instructions pane (toggleable with `[i]` key)
- Error message display for validation feedback

**Key Methods**:

- `update()` - Refreshes all HUD display values
- `createControls()` - Builds control UI elements
- `showInstructions()` - Toggles instructions pane visibility

#### 3. I/O Layer (`src/io/`)

##### `loadJsonl.ts`

**Purpose**: Load and parse JSONL telemetry files

**Exports**:

- `TelemetryFrame` interface (TypeScript type definition)
- `loadJsonl(url: string)` - Fetches and parses JSONL from URL
- `parseJsonlFile(file: File)` - Parses JSONL from File object (file upload)

**Data Format**: Each line is a JSON object with:

```typescript
{
  timestamp: number;
  spot: number;
  iv: number;
  hv: number;
  x: number;
  y: number;
  z: number;
  regime: 'TAXI' | 'CRUISE' | 'MANEUVER' | 'RUPTURE';
  flags: string[];
}
```

#### 4. Simulation Layer (`src/sim/`)

##### `telemetry.ts`

**Purpose**: Helper functions for telemetry processing

**Exports**:

- `getRegimeColor()` - Maps regime strings to RGB hex colors
- `getIVHV()` - Formats IV/HV ratio for display
- `findNextFlag()` / `findPrevFlag()` - Navigate to frames with flags

##### `generator.ts`

**Purpose**: Synthetic path generation for testing and custom scenarios

**Exports**:

- `generateSyntheticPath(params)` - Creates artificial telemetry frames (legacy generator)
- `generateCustomScenario(params)` - Creates custom telemetry frames with full parameter control
  - **Parameters**: spot, flip, putWall, callWall, iv (%), hv (%), atr, frameCount, durationMinutes, scenarioType
  - **Scenario Types**: `hold`, `false_breakdown`, `breakout`, `mean_revert`
  - **Regime Logic**: TAXI (x < 0.5), CRUISE (0.5 <= x < 1.5), MANEUVER (1.5 <= x < 3), RUPTURE (x >= 3)
  - **Flags**: FLIP_TEST, WALL_TEST, BREACH based on position relative to walls and flip
- Supports strategies: mean reversion, breakout, false breakout, hold

## File Structure

```
4dflightapp/
├── src/
│   ├── io/
│   │   └── loadJsonl.ts          # JSONL file loading
│   ├── scene/
│   │   ├── envelope.ts           # Flight envelope 3D geometry
│   │   ├── hud.ts                # HTML overlay HUD
│   │   └── jet.ts                # Market jet 3D model
│   ├── sim/
│   │   ├── generator.ts          # Synthetic path generator
│   │   └── telemetry.ts          # Telemetry helpers
│   └── main.ts                   # Application entry point
├── public/
│   ├── telemetry.jsonl           # Default telemetry (breakout scenario)
│   ├── mean_revert_test.jsonl    # Mean reversion scenario
│   └── false_breakout_test.jsonl # False breakout scenario
├── dist/                         # Build output (gitignored)
├── index.html                    # HTML entry point
├── package.json                  # Dependencies and scripts
├── tsconfig.json                 # TypeScript configuration
├── vite.config.ts                # Vite build configuration
├── netlify.toml                  # Netlify deployment config
└── README.md                     # User-facing documentation
```

## Dependencies

### Runtime Dependencies

- `three@^0.182.0` - 3D graphics library

### Dev Dependencies

- `typescript@^5.9.3` - TypeScript compiler
- `vite@^6.4.1` - Build tool and dev server
- `@types/three@^0.182.0` - TypeScript types for Three.js

## Build Configuration

### TypeScript (`tsconfig.json`)

- **Target**: ESNext
- **Module**: ESNext
- **Module Resolution**: bundler (Vite-compatible)
- **Strict Mode**: Enabled
- **No Emit**: true (Vite handles compilation)

### Vite (`vite.config.ts`)

- **Root**: `.`
- **Dev Server**: Port 3000, auto-open browser
- **Build Output**: `dist/`
- **Module System**: ESM (enforced by `package.json` `"type": "module"`)

### Netlify (`netlify.toml`)

- **Build Command**: `npm run build`
- **Publish Directory**: `dist`
- **Redirects**: All routes → `index.html` (SPA routing)

## Development Workflow

1. **Install**: `npm install`
2. **Dev Server**: `npm run dev` (starts Vite dev server on port 3000)
3. **Build**: `npm run build` (TypeScript compilation + Vite bundling)
4. **Preview**: `npm run preview` (serves `dist/` locally)

## User Controls

### Replay Mode

- **Mouse**: OrbitControls (drag to rotate, scroll to zoom, right-click to pan)
- **Arrow Keys**: Rotate camera view (spherical coordinate manipulation)
- **Timeline Scrubber**: Jump to any frame
- **Play/Pause Button**: Toggle playback
- **Speed Selector**: 0.5x, 1x, 2x, 5x playback speed
- **Flag Navigation**: `<< FLAG` / `FLAG >>` buttons jump to previous/next flagged frame
- **Strategy Selector**: Switch between predefined telemetry files or select "Custom Scenario"
- **Custom Scenario Panel**: When "Custom Scenario" is selected, shows parameter inputs (spot, flip, walls, IV/HV, ATR, scenario type, frame count, duration) with Load button

### Pilot Mode (Checkbox enabled)

- **W/S**: Move forward/backward (Z-axis)
- **A/D**: Move left/right (X-axis)
- **Q/E**: Move up/down (Y-axis)
- **Space**: Reset pilot position to origin
- HUD shows deviation from recorded market path

### General

- **[i] Key**: Toggle instructions pane
- **File Upload**: Hidden file input (accessible via strategy selector or direct file selection)

## Key Design Decisions

1. **Modular Architecture**: Clear separation between I/O, simulation logic, scene rendering, and main app orchestration
2. **ESM Throughout**: All code uses ES modules for modern JavaScript compatibility
3. **TypeScript Type Safety**: Strict typing with type-only imports where appropriate (`import type`)
4. **Deterministic Playback**: Frame-based animation ensures reproducible replay
5. **Visual Aesthetic**: Neon green wireframe theme (0x00ff88) inspired by 1980s Tron aesthetic
6. **Camera System**: Smooth lerp-based follow camera in replay mode; free OrbitControls in manual mode
7. **HUD as DOM Overlay**: HTML-based HUD for easier text rendering and CSS styling (vs. 3D text)

## Known Limitations & Notes

1. **Chunk Size**: Build produces ~543KB bundle (Three.js is large); warning is expected, not an error
2. **Arrow Key Rotation**: Custom implementation using spherical coordinates (OrbitControls doesn't have native arrow key rotation)
3. **File Format**: Only supports JSONL format (one JSON object per line)
4. **Browser Compatibility**: Requires WebGL support (modern browsers)
5. **Performance**: Large telemetry files (>1000 frames) may impact performance; trail length is capped
6. **Pilot Mode**: Manual position control is independent of envelope validation (no collision detection)
7. **Custom Scenario**: Generated scenarios use simplified dynamics; not a full market simulator
8. **Pilot Path Export**: Path is tracked per frame; rapid movements may result in fewer recorded points

## Testing & Validation

- **Local Build**: `npm run build` succeeds with TypeScript compilation
- **Dev Server**: `npm run dev` serves app with hot reload
- **Netlify Build**: Configured for automated deployment
- **Data Validation**: JSONL parser handles malformed lines gracefully (logs warnings, continues)

## Extension Points

Potential areas for enhancement:

1. **Envelope Validation**: Add real-time envelope breach detection in pilot mode
2. **Multiple Trails**: Support visualizing multiple scenarios simultaneously (ghost paths)
3. **Export Functionality**: ✅ **COMPLETED** - Pilot path export to JSONL is implemented
4. **Monte Carlo Visualization**: Batch visualization of multiple generated paths
5. **Performance Optimization**: LOD (Level of Detail) for large datasets, trail simplification
6. **Custom Envelopes**: User-defined envelope geometry beyond simple boxes
7. **Event Markers**: Visual markers for flag events (currently only in HUD)
8. **Custom Scenario Parameters**: ✅ **COMPLETED** - Full custom scenario generation with parameter control

## Related Documentation

- **User Documentation**: See `README.md` for end-user guide
- **Python Backend**: The telemetry files are generated by Python scripts in `fineagle/4dflight/` (outside this app directory)

