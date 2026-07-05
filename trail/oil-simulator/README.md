# Oil Transport Simulator - React + Three.js

A React + Vite application with Three.js for visualizing oil transportation from Venezuela to destinations worldwide.

## Setup

1. Navigate to the project directory:
```bash
cd trail/oil-simulator
```

2. Install dependencies:
```bash
npm install
```

3. Start the development server:
```bash
npm run dev
```

4. Access the application:
   - **Local access**: Open the URL shown in the terminal (usually `http://localhost:5173`)
   - **Network access**: The server is configured to be accessible on your local network. Look for the "Network" URL in the terminal output (e.g., `http://192.168.1.xxx:5173`)
   - On other devices on the same WiFi network, open the Network URL shown in the terminal

**Note**: Make sure both devices are on the same WiFi network for network access to work.

## Configuration

### Adding/Modifying Countries and Agreements

Edit `public/countries.json` to customize source countries, destination countries, and trading agreements:

```json
{
  "sources": [
    {
      "name": "Venezuela",
      "lat": 8.0,
      "lon": -66.0,
      "color": "#00FF88",
      "reserves": 300000000000,
      "description": "Venezuela"
    }
  ],
  "destinations": [
    {
      "name": "China",
      "lat": 35.0,
      "lon": 105.0,
      "color": "#FF0088",
      "description": "China"
    }
  ],
  "agreements": [
    {
      "source": "Venezuela",
      "destination": "China"
    }
  ]
}
```

**Source Fields:**
- `name`: Display name for the source country
- `lat`: Latitude coordinate
- `lon`: Longitude coordinate
- `color`: Hex color code for markers (e.g., "#00FF88")
- `reserves`: Total oil reserves in barrels
- `description`: Optional description

**Destination Fields:**
- `name`: Display name for the destination
- `lat`: Latitude coordinate
- `lon`: Longitude coordinate
- `color`: Hex color code for markers and trails (e.g., "#FF0088")
- `description`: Optional description

**Agreement Fields:**
- `source`: Name of the source country (must match a source name exactly)
- `destination`: Name of the destination country (must match a destination name exactly)

**Note:** Tankers will only spawn along routes defined in the `agreements` array. If a source and destination don't have an agreement, no tankers will travel between them.

The simulator will automatically load and display all sources, destinations, and routes from this file.

## Build for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## Features

- **3D Wireframe Globe**: Neon-themed Earth focused on the Caribbean
- **Real-time Simulation**: Track oil extraction, tanker movements, and deliveries
- **Interactive Controls**: Play/pause, reset, and parameter adjustment
- **Stats Panels**: Collapsible panels showing simulation statistics
- **Focus Mode**: Press `F` to minimize UI clutter
- **Help System**: Press `I` for interactive help overlay
- **Panel Highlighting**: Hover over panels to highlight corresponding 3D elements
- **Scenario Presets**: Quick preset configurations for different simulation scenarios

## Keyboard Shortcuts

- **I**: Toggle help overlay
- **F**: Toggle focus mode (minimal UI)
- **Esc**: Close help overlay

## Technologies

- React 18
- Vite
- Three.js (ES Modules)
- OrbitControls
