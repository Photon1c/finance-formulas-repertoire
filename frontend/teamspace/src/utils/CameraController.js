import * as THREE from 'three';

export class CameraController {
    constructor(camera, renderer) {
        this.camera = camera;
        this.renderer = renderer;

        // Camera state
        this.position = new THREE.Vector3();
        this.position.copy(camera.position);
        this.pitch = 0; // Vertical rotation (up/down)
        this.yaw = 0;   // Horizontal rotation (left/right)

        // Movement speed
        this.moveSpeed = 0.15;
        this.rotationSpeed = 0.02;
        this.heightSpeed = 0.1;

        // Key states
        this.keys = {};
        this.mouseDown = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        // Target for smooth camera transitions
        this.targetPosition = null;
        this.targetLookAt = null;
        this.targetYaw = null;
        this.targetPitch = null;
        this.transitionSpeed = 0.05;
        this.isTransitioning = false;

        this.setupEventListeners();
    }

    setupEventListeners() {
        // Keyboard events
        window.addEventListener('keydown', (e) => {
            const key = e.key.toLowerCase();
            this.keys[key] = true;

            // Print camera position when "/" is pressed
            if (key === '/') {
                this.printCameraInfo();
            }
        });

        window.addEventListener('keyup', (e) => {
            this.keys[e.key.toLowerCase()] = false;
        });

        // Mouse events for clicking
        this.renderer.domElement.addEventListener('click', (e) => {
            this.handleClick(e);
        });

        // Prevent context menu on right click
        this.renderer.domElement.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });

        // Mouse Drag look and Pan
        this.renderer.domElement.addEventListener('mousedown', (e) => {
            this.mouseDown = true;
            this.mouseButton = e.button; // 0: Left, 1: Middle, 2: Right
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        });

        window.addEventListener('mouseup', () => {
            this.mouseDown = false;
            this.mouseButton = -1;
        });

        window.addEventListener('mousemove', (e) => {
            if (!this.mouseDown) return;
            this.handleLookMovement(e.clientX, e.clientY);
        });

        // Scroll to Zoom (Dolly)
        this.renderer.domElement.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomSpeed = 0.5; // Increased speed for better feel
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
            // Scroll down (positive) -> Move Back (Zoom Out)
            // Scroll up (negative) -> Move Forward (Zoom In)
            const direction = e.deltaY > 0 ? -1 : 1;
            this.position.addScaledVector(forward, direction * zoomSpeed);
        }, { passive: false });

        // Touch support (treat as Left Click Drag)
        this.renderer.domElement.addEventListener('touchstart', (e) => {
            if (e.touches.length === 1) {
                this.mouseDown = true;
                this.mouseButton = 0; // Simulate Left Click
                this.lastMouseX = e.touches[0].clientX;
                this.lastMouseY = e.touches[0].clientY;
            }
        }, { passive: false });

        window.addEventListener('touchend', () => {
            this.mouseDown = false;
        });

        window.addEventListener('touchmove', (e) => {
            if (!this.mouseDown || e.touches.length !== 1) return;
            if (e.cancelable) e.preventDefault();
            this.handleLookMovement(e.touches[0].clientX, e.touches[0].clientY);
        }, { passive: false });
    }

    handleLookMovement(clientX, clientY) {
        const sensitivity = 0.002;
        const panSensitivity = 0.05;

        const deltaX = clientX - this.lastMouseX;
        const deltaY = clientY - this.lastMouseY;

        this.lastMouseX = clientX;
        this.lastMouseY = clientY;

        if (this.mouseButton === 0) {
            // Left Click: Rotate / Look (Yaw/Pitch)
            this.yaw += deltaX * sensitivity;
            this.pitch -= deltaY * sensitivity;
            this.pitch = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, this.pitch));
        } else if (this.mouseButton === 2) {
            // Right Click: Pan (Strafe) 
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);

            // Drag Left -> Move Right (Grab world feeling)
            this.position.addScaledVector(right, -deltaX * panSensitivity * 0.2);
            this.position.addScaledVector(up, deltaY * panSensitivity * 0.2);
        }
    }

    handleClick(event) {
        // Convert mouse coordinates to normalized device coordinates (-1 to +1)
        const rect = this.renderer.domElement.getBoundingClientRect();
        const mouse = new THREE.Vector2();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        // Raycaster for object selection
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(mouse, this.camera);

        return raycaster;
    }

    update(officeScene) {
        // Handle camera transitions (smooth movement to target)
        if (this.isTransitioning && this.targetPosition) {
            this.position.lerp(this.targetPosition, this.transitionSpeed);
            this.camera.position.copy(this.position);

            // Smoothly transition yaw and pitch to maintain front-facing view
            if (this.targetYaw !== null && this.targetPitch !== null) {
                this.yaw += (this.targetYaw - this.yaw) * this.transitionSpeed * 2;
                this.pitch += (this.targetPitch - this.pitch) * this.transitionSpeed * 2;
            }

            if (this.targetLookAt) {
                this.camera.lookAt(this.targetLookAt);
            }

            // Check if transition is complete
            const distance = this.position.distanceTo(this.targetPosition);
            if (distance < 0.1) {
                this.isTransitioning = false;
                this.targetPosition = null;
                this.targetLookAt = null;
                // Keep the yaw and pitch values so camera stays in front
                if (this.targetYaw !== null) this.yaw = this.targetYaw;
                if (this.targetPitch !== null) this.pitch = this.targetPitch;
                this.targetYaw = null;
                this.targetPitch = null;
            }
            return; // Skip normal controls during transition
        }

        // Handle rotation with arrow keys
        if (this.keys['arrowleft']) {
            this.yaw += this.rotationSpeed; // Inverted: Left arrow rotates right
        }
        if (this.keys['arrowright']) {
            this.yaw -= this.rotationSpeed; // Inverted: Right arrow rotates left
        }
        if (this.keys['arrowup']) {
            this.pitch += this.rotationSpeed;
            this.pitch = Math.min(this.pitch, Math.PI / 2 - 0.1); // Limit upward look
        }
        if (this.keys['arrowdown']) {
            this.pitch -= this.rotationSpeed;
            this.pitch = Math.max(this.pitch, -Math.PI / 2 + 0.1); // Limit downward look
        }

        // Calculate forward/right vectors based on yaw
        const forward = new THREE.Vector3(
            Math.sin(this.yaw),
            0,
            Math.cos(this.yaw)
        );
        const right = new THREE.Vector3(
            Math.cos(this.yaw),
            0,
            -Math.sin(this.yaw)
        );

        // Handle WASD movement
        const moveDirection = new THREE.Vector3();

        if (this.keys['w']) {
            moveDirection.add(forward);
        }
        if (this.keys['s']) {
            moveDirection.sub(forward);
        }
        if (this.keys['a']) {
            moveDirection.add(right); // Inverted: A moves right
        }
        if (this.keys['d']) {
            moveDirection.sub(right); // Inverted: D moves left
        }

        // Normalize and scale movement
        if (moveDirection.length() > 0) {
            moveDirection.normalize();
            moveDirection.multiplyScalar(this.moveSpeed);
            this.position.add(moveDirection);
        }

        // Handle Q/E for height control
        if (this.keys['q']) {
            this.position.y += this.heightSpeed;
        }
        if (this.keys['e']) {
            this.position.y -= this.heightSpeed;
            this.position.y = Math.max(this.position.y, 0.5); // Prevent going below floor
        }

        // Update camera position
        this.camera.position.copy(this.position);

        // Calculate camera rotation based on pitch and yaw
        const lookDirection = new THREE.Vector3(
            Math.sin(this.yaw) * Math.cos(this.pitch),
            Math.sin(this.pitch),
            Math.cos(this.yaw) * Math.cos(this.pitch)
        );

        const targetLookAt = this.position.clone().add(lookDirection);
        this.camera.lookAt(targetLookAt);
    }

    jumpToAgent(agentMesh, agentRole) {
        // Calculate a position in front of the agent (facing them forward)
        const agentPosition = agentMesh.position.clone();

        // Agents face the desk (rotation.y = Math.PI, which is -Z direction)
        // So "in front" of the agent is in the -Z direction (towards desk, where they're looking)
        // Position camera in front of agent so we see their face
        const frontDistance = 2.5; // Distance in front of agent
        const heightOffset = 1.2; // Height above agent
        const sideOffset = 0.5; // Slight side offset for better angle

        // Position camera in front of agent (in -Z direction) and slightly elevated
        this.targetPosition = new THREE.Vector3(
            agentPosition.x + sideOffset,
            agentPosition.y + heightOffset,
            agentPosition.z - frontDistance // In front = -Z (towards desk, where agent faces)
        );

        // Look at agent's head/upper body area
        this.targetLookAt = agentPosition.clone().add(new THREE.Vector3(0, 0.3, 0));

        // Calculate yaw and pitch to maintain front-facing view
        const direction = new THREE.Vector3().subVectors(this.targetLookAt, this.targetPosition).normalize();
        this.targetYaw = Math.atan2(direction.x, direction.z);
        this.targetPitch = Math.asin(direction.y);

        this.isTransitioning = true;

        // Update position immediately for smoother transition
        this.position.copy(this.camera.position);
    }

    setInitialPosition() {
        // Set camera to the specified starting position
        this.position.set(-5.83, 1.20, -6.70);
        this.camera.position.set(-5.83, 1.20, -6.70);

        // Set rotation angles
        this.pitch = -0.144;
        this.yaw = -5.734;

        // Update camera rotation immediately
        const lookDirection = new THREE.Vector3(
            Math.sin(this.yaw) * Math.cos(this.pitch),
            Math.sin(this.pitch),
            Math.cos(this.yaw) * Math.cos(this.pitch)
        );
        const targetLookAt = this.position.clone().add(lookDirection);
        this.camera.lookAt(targetLookAt);

        // Make sure position vector is synced
        this.position.copy(this.camera.position);
    }

    getRaycaster() {
        // Helper to get raycaster for external use
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2(0, 0); // Center of screen
        raycaster.setFromCamera(mouse, this.camera);
        return raycaster;
    }

    printCameraInfo() {
        const pos = this.camera.position;
        const forward = new THREE.Vector3(0, 0, -1);
        forward.applyQuaternion(this.camera.quaternion);

        console.log('=== Camera Information ===');
        console.log('Position:', `{ x: ${pos.x.toFixed(2)}, y: ${pos.y.toFixed(2)}, z: ${pos.z.toFixed(2)} }`);
        console.log('Rotation (pitch/yaw):', `{ pitch: ${this.pitch.toFixed(3)}, yaw: ${this.yaw.toFixed(3)} }`);
        console.log('Forward direction:', `{ x: ${forward.x.toFixed(2)}, y: ${forward.y.toFixed(2)}, z: ${forward.z.toFixed(2)} }`);
        console.log('Camera quaternion:', this.camera.quaternion);
        console.log('========================');
    }
}
