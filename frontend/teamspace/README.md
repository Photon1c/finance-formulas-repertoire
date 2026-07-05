# Teamspace Office - 3D Task Management Hub

A vibrant Three.js office visualization with integrated task management system.

## Features

- **3D Office Environment**: Immersive Three.js scene with desks, agents, furniture, and decorations
- **Animated Agents**: Different agent types (Researcher, Coder, Reviewer, Artist, Planner, Tester) with unique colors and animations
- **Task Management System**: Full-featured task manager with status tracking, priority levels, and assignment
- **Modular Architecture**: Organized codebase with separate modules for objects, characters, tasks, and scenes

## Project Structure

```
teamspace/
├── src/
│   ├── main.js                    # Application entry point
│   ├── scenes/
│   │   └── OfficeScene.js        # Main 3D office scene
│   ├── objects/
│   │   ├── Floor.js              # Floor with checkered pattern
│   │   ├── Wall.js               # Wall components
│   │   ├── furniture/
│   │   │   └── Desk.js           # Desk with progress bars and labels
│   │   └── decorations/
│   │       └── Plant.js          # Decorative plants
│   ├── characters/
│   │   └── AgentCharacter.js     # Animated agent characters
│   ├── tasks/
│   │   ├── TaskManager.js        # Task data management
│   │   └── TaskUI.js             # Task management GUI
│   ├── ui/
│   │   └── UIManager.js          # UI overlay manager
│   └── utils/
│       └── Lighting.js           # Lighting utilities
├── index.html                     # HTML entry point
├── package.json                   # Dependencies and scripts
└── vite.config.js                # Vite configuration
```

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

The application will start on `http://localhost:3000`

### Network Access

The dev server is configured to be accessible from other devices on your WiFi network. After starting the server, you'll see the local network URL in the terminal (e.g., `http://192.168.1.100:3000`). Use this URL to access the app from phones, tablets, or other computers on the same network.

## Usage

### Controls

**Navigation:**
- **W/A/S/D**: Move camera forward/left/backward/right
- **Q/E**: Move camera up/down (height control)
- **Arrow Keys**: Rotate camera view (left/right/up/down)
- **/** (Slash): Print camera position and rotation to console
- **Click Agent**: Jump camera to agent and show namecard

**UI:**
- **T Key**: Toggle task management panel
- **A Key**: Toggle agent viewer (cycles through agents)
- **B Key**: Toggle break time (send agents to break room / return to desks)
- **W Key**: Toggle workflow diagram editor
- **Click Task Button**: Open/close task panel (bottom right)
- **Click Agent Button**: Open/close agent viewer (above Tasks button)
- **Click Break Button**: Send all agents to break room / return to desks (above Agents button)
- **Click Workflow Button**: Open/close workflow diagram editor (above Break button)
- **N/P Keys**: Navigate next/previous agent (when agent viewer is open)
- **Click Namecard**: Close agent namecard

**Task Management:**
- **Import JSON**: Load tasks from a JSON file
- **Export JSON**: Download tasks as JSON file
- **Workflow Editor**: Interactive visual editor to create and edit workflow diagrams
  - **Visual Editor**: Drag nodes, add/remove connections, double-click to connect nodes
  - **Text Editor**: Edit Mermaid code directly
  - **Sync to Tasks**: Update task assignments and status from the diagram
  - **Load from Tasks**: Generate diagram from current tasks
  - **Export Mermaid**: Convert visual diagram to Mermaid code

**Agent Behavior:**
- **Click Agent**: Agent turns to face their screen and shows action card
- **Break Button**: All agents move to break room for coffee and snacks

### Task Management

- Create new tasks with the "+ New Task" button
- Click tasks to edit status
- Delete tasks with the × button
- View statistics in the panel header
- Tasks can be assigned to different agents

### Agent Types

- **Researcher** (Green): Research and analysis
- **Coder** (Blue): Development work
- **Reviewer** (Red): Code review and QA
- **Artist** (Purple): Design and creative work
- **Planner** (Gold): Planning and coordination
- **Tester** (Orange): Testing and validation

## Architecture

### Modular Design

The project is organized into clear modules:

- **Scenes**: 3D scene management and orchestration
- **Objects**: Reusable 3D objects (furniture, decorations)
- **Characters**: Agent models and animations
- **Tasks**: Complete task management system (data + UI)
- **Utils**: Helper utilities (lighting, etc.)

### Task System

The task management system is designed to be backend-ready:

- `TaskManager`: Core data management with observer pattern
- `TaskUI`: React-style UI that can be extended with a real framework
- Event-driven updates for future backend integration

## Features Added

- ✅ WASD navigation (horizontal movement)
- ✅ Q/E height control
- ✅ Arrow keys for camera rotation
- ✅ Click agents to jump camera and view namecards
- ✅ "Professor POV" starting camera angle (closer, elevated view)

## Future Enhancements

- Real-time backend API integration
- Agent-task assignment visualization
- More furniture and decoration options
- Sound effects and ambient audio
- Dark/light theme toggle

## Technologies

- **Vite**: Fast build tool and dev server
- **Three.js**: 3D graphics library
- **Vanilla JavaScript**: No framework dependencies for core functionality

## License

ISC
