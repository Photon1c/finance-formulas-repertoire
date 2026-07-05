import * as THREE from 'three';
import { OfficeScene } from './scenes/OfficeScene.js';
import { UIManager } from './ui/UIManager.js';
import { CameraController } from './utils/CameraController.js';

import { StartScreen } from './ui/StartScreen.js';

class App {
    constructor() {
        try {
            this.container = document.getElementById('canvas-container');
            if (!this.container) {
                console.error('Canvas container not found!');
                return;
            }

            // Flag for start screen
            this.isStarted = false;

            this.scene = new THREE.Scene();
            this.scene.background = new THREE.Color(0x1a1a2e); // Dark blue background

            this.camera = new THREE.PerspectiveCamera(
                75,
                window.innerWidth / window.innerHeight,
                0.1,
                1000
            );

            this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.setPixelRatio(window.devicePixelRatio);
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            this.container.appendChild(this.renderer.domElement);

            // Initialize office scene first
            console.log('Creating office scene...');
            this.officeScene = new OfficeScene(this.scene);
            // Store camera reference in scene for label billboarding
            this.scene.userData.camera = this.camera;
            console.log('Office scene created. Agents:', this.officeScene.agents?.length || 0);

            // Initialize camera controller with "professor POV" starting position
            this.cameraController = new CameraController(this.camera, this.renderer);
            this.cameraController.setInitialPosition();
            console.log('Camera initialized at:', this.camera.position);

            // Initialize UI manager (pass references for agent viewer)
            this.uiManager = new UIManager(
                document.getElementById('ui-overlay'),
                this.officeScene,
                this.cameraController
            );

            // Make app accessible globally for task manager access
            window.app = this;

            // Set up click handling for agents
            this.setupClickHandling();

            // Handle window resize
            window.addEventListener('resize', () => this.onWindowResize());

            // Initialize Start Screen
            this.startScreen = new StartScreen(document.body, () => {
                this.isStarted = true;
                // Maybe play a startup sound or transition effect here
            });

            // Start animation loop
            this.animate();
        } catch (error) {
            console.error('Error initializing app:', error);
        }
    }

    setupClickHandling() {
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();

        this.renderer.domElement.addEventListener('click', (event) => {
            // Don't trigger if clicking on UI elements
            if (event.target !== this.renderer.domElement) {
                return;
            }

            // Convert mouse coordinates to normalized device coordinates
            const rect = this.renderer.domElement.getBoundingClientRect();
            mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

            // Update raycaster with camera and mouse position
            raycaster.setFromCamera(mouse, this.camera);

            // Get all agent meshes
            const agentMeshes = this.officeScene.agents.map(agent => agent.mesh);

            // Check for intersections with agent meshes (including children)
            const intersects = raycaster.intersectObjects(agentMeshes, true);

            if (intersects.length > 0) {
                // Find the agent from the clicked mesh
                let clickedAgent = null;
                let clickedMesh = intersects[0].object;

                // Traverse up the parent chain to find the agent mesh
                while (clickedMesh) {
                    if (clickedMesh.userData && clickedMesh.userData.isAgent) {
                        // Find the agent in our list
                        clickedAgent = this.officeScene.agents.find(
                            agent => agent.id === clickedMesh.userData.agentId
                        );
                        if (clickedAgent) break;
                    }
                    clickedMesh = clickedMesh.parent;
                }

                if (clickedAgent) {
                    // Turn agent to face screen when clicked
                    clickedAgent.turnToFaceScreen();
                    // Show agent using the same action card as agent viewer
                    // This will also trigger the camera jump
                    this.uiManager.agentViewer.showAgentByClick(clickedAgent);
                }
            }
        });
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        try {
            // Update camera reference for label billboarding
            if (this.scene && this.camera) {
                this.scene.userData.camera = this.camera;
            }

            // Render background (optional, or just wait)
            if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
            }

            if (!this.isStarted) return;

            // Update camera controller (handles WASD, QE, arrow keys)
            if (this.cameraController) {
                this.cameraController.update(this.officeScene);
            }

            // Update scene
            if (this.officeScene) {
                this.officeScene.update();
            }

        } catch (error) {
            console.error('Error in animation loop:', error);
        }
    }
}

// Initialize app when DOM is ready
new App();
