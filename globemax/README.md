# GlobeMax - Language Globe Explorer

An interactive 3D globe visualization built with React and Three.js, displaying country borders and language data points.

## Features

- 🌍 Interactive 3D globe with country borders
- 🎯 Language markers with hover and click interactions
- 🖱️ Drag to rotate, scroll to zoom
- 📊 Language information panel
- ✨ Smooth animations and transitions

## Getting Started

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Installation

1. Install dependencies:
```bash
npm install
```

2. Start the development server:
```bash
npm run dev
```

The app will open at `http://localhost:3000`

### Build for Production

```bash
npm run build
```

The production build will be in the `dist` folder.

### Preview Production Build

```bash
npm run preview
```

## Project Structure

```
globemax/
├── src/
│   ├── App.jsx          # Main React component
│   ├── main.jsx        # React entry point
│   └── index.css       # Global styles
├── index.html          # HTML entry point
├── package.json        # Dependencies and scripts
├── vite.config.js      # Vite configuration
└── README.md           # This file
```

## Technologies

- **React** - UI framework
- **Three.js** - 3D graphics library
- **Vite** - Build tool and dev server

## Controls

- **Drag** - Rotate the globe
- **Scroll** - Zoom in/out
- **Hover** - Highlight language markers
- **Click** - View language details
