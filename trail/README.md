# Oil Transport Simulator

A Three.js-based simulation of oil transportation from Venezuela to destinations worldwide (China, Russia, UK).

## Features

- **3D Wireframe Globe**: Neon-themed wireframe Earth focused on the Caribbean
- **Real-time Simulation**: Track oil extraction, tanker movements, and deliveries
- **Interactive Controls**:
  - Play/Pause simulation
  - Reset simulation
  - Adjustable parameters (production rate, tanker capacity, speed, spawn rate)
- **Stats Panels**: Collapsible/hideable panels showing:
  - Global statistics (time, active tankers, total transported)
  - Venezuela stats (reserves, extracted, production rate)
  - Destination stats (received barrels per country)

## Usage

Open `northamericantrail.html` in a modern web browser with JavaScript enabled.

## Controls

- **Mouse**: Drag to rotate the globe
- **Scroll**: Zoom in/out
- **Right-click drag**: Pan camera

## Parameters

- **Production Rate**: Barrels extracted per day (10,000 - 1,000,000)
- **Tanker Capacity**: Oil capacity per tanker (5,000 - 20,000 barrels)
- **Tanker Speed**: Travel speed (10 - 50 km/h)
- **Tanker Spawn Rate**: Number of tankers spawned per day (1 - 20)

## Technical Details

- Uses Three.js for 3D rendering
- OrbitControls for camera interaction
- Realistic great-circle distance calculations for tanker routes
- Animated country markers with pulsing effects
- Color-coded tanker trails matching destination colors
