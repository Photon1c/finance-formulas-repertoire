# 4D Option Flight Simulator

A high-fidelity 3D market kinematics visualization built with **Three.js** and **Vite**. This application allows traders and developers to visualize option structural envelopes and "fly" through market telemetry in a 4D state space.

## Features

- **4D State Space**: Maps market data to (X, Y, Z) coordinates:
  - **X**: Structural Airspeed (`|spot - flip| / ATR`)
  - **Y**: Load Factor (`IV / HV`)
  - **Z**: Wall Proximity (Normalized distance to Put/Call walls)
- **Interactive Replay**: Load `.jsonl` telemetry files and scrub through market history with a cinematic follow-cam.
- **Pilot Mode**: Take manual control of the "Market Jet" using WASD/QE to test "what-if" scenarios against the recorded market path.
- **Export Pilot Path**: Export your pilot mode flight path as a JSONL file for later analysis or replay.
- **Dynamic Envelopes**: Visualize structural boundaries, threshold planes (X=1, X=3), and interactive 3D axis labels.
- **Custom Scenario Generator**: Generate custom telemetry scenarios with configurable parameters (spot, flip, walls, IV/HV, ATR, scenario type).
- **Prebuilt Scenarios**: Built-in synthetic path generator to simulate Mean Reversion, Breakouts, and False Breakouts.

## Getting Started

### Installation

```bash
# Navigate to the app directory
cd fineagle/4dflight/4dflightapp

# Install dependencies
npm install
```

### Development

```bash
# Start the Vite dev server
npm run dev
```

### Build

```bash
# Build for production
npm run build

# Preview production build locally
npm run preview
```

### Deployment

The app is configured for deployment on Netlify. The build process compiles TypeScript and bundles the app using Vite, outputting to the `dist` directory.

See `netlify.toml` for deployment configuration.

## Controls

### Replay Mode
- **Mouse**: Drag to rotate, scroll to zoom, right-click to pan
- **Arrow Keys**: Rotate camera view
- **Timeline Scrubber**: Jump to any frame
- **Play/Pause Button**: Toggle playback
- **Speed Selector**: Adjust playback speed (0.5x, 1x, 2x, 5x)
- **Strategy Selector**: Switch between predefined telemetry files or select "Custom Scenario"

### Pilot Mode
- **WASD**: Move Forward/Backward/Left/Right
- **Q / E**: Raise/Lower Elevation
- **Space**: Reset Pilot Position
- **EXPORT PILOT Button**: Download your flight path as JSONL file (visible when Pilot Mode is enabled)

### General
- **[i]**: Toggle Flight Manual
- **File Upload**: Drop `.jsonl` files anywhere to load custom telemetry

## Architecture

- **Frontend Framework**: Vite + TypeScript
- **3D Rendering**: Three.js (r182)
- **Module System**: ES Modules (ESM)
- **Build Tool**: Vite 6.4
- **Language**: TypeScript 5.9

### Project Structure

```
src/
  io/          # JSONL file loading utilities
  scene/       # Three.js scene objects (envelope, jet, HUD)
  sim/         # Simulation logic (telemetry, generators)
  main.ts      # Application entry point and orchestration
```

For a detailed architectural overview, see [`summary.md`](./summary.md).

## Data Format

The app consumes and generates `.jsonl` files where each line is a JSON object with the following structure:

```json
{
  "timestamp": 0,
  "spot": 694.0,
  "iv": 0.15,
  "hv": 0.12,
  "x": 0.536,
  "y": 1.25,
  "z": 0.8,
  "regime": "CRUISE",
  "flags": []
}
```

### Custom Scenario Parameters

When using the "Custom Scenario" option, you can configure:

- **Market Parameters**: Spot, Flip, Put Wall, Call Wall
- **Volatility**: IV (%), HV (%), ATR
- **Simulation**: Frame Count, Duration (minutes)
- **Scenario Type**: Hold, False Breakdown, Breakout, Mean Revert

The generator creates telemetry frames with the specified scenario behavior and computes X, Y, Z coordinates based on the flight envelope mapping.

### Export Pilot Path

In Pilot Mode, use the "EXPORT PILOT" button to download your flight path as a JSONL file. The exported file contains all the positions you've flown and can be loaded back into the simulator for replay or analysis.
