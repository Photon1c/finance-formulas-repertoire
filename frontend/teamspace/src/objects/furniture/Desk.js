import * as THREE from 'three';

export class Desk {
    constructor(role, id) {
        this.role = role;
        this.id = id;
        this.agent = null;
        this.mesh = new THREE.Group();
        this.createDesk();
        this.createLabel();
        // Progress bars moved to agents (above their heads)
    }

    createDesk() {
        // Desk top
        const topGeometry = new THREE.BoxGeometry(1.2, 0.1, 0.6);
        const topMaterial = new THREE.MeshStandardMaterial({
            color: 0x8b4513,
            roughness: 0.7,
            metalness: 0.2
        });
        const top = new THREE.Mesh(topGeometry, topMaterial);
        top.position.y = 0.5;
        top.castShadow = true;
        top.receiveShadow = true;
        this.mesh.add(top);

        // Desk legs
        const legGeometry = new THREE.BoxGeometry(0.05, 0.5, 0.05);
        const legMaterial = new THREE.MeshStandardMaterial({
            color: 0x5d2e0a,
            roughness: 0.8
        });

        const legPositions = [
            [-0.55, 0.25, -0.25],
            [0.55, 0.25, -0.25],
            [-0.55, 0.25, 0.25],
            [0.55, 0.25, 0.25]
        ];

        legPositions.forEach(pos => {
            const leg = new THREE.Mesh(legGeometry, legMaterial);
            leg.position.set(...pos);
            leg.castShadow = true;
            this.mesh.add(leg);
        });

        // Add computer monitor (upgraded)
        this.createMonitor();

        // Add keyboard placeholder
        const keyboardGeometry = new THREE.BoxGeometry(0.5, 0.02, 0.2);
        const keyboardMaterial = new THREE.MeshStandardMaterial({
            color: 0x1a1a1a,
            roughness: 0.8,
            metalness: 0.1
        });
        const keyboard = new THREE.Mesh(keyboardGeometry, keyboardMaterial);
        keyboard.position.set(0, 0.52, 0.1);
        this.mesh.add(keyboard);
    }

    createMonitor() {
        const monitorGroup = new THREE.Group();

        // Monitor screen (front)
        const screenGeometry = new THREE.BoxGeometry(0.45, 0.35, 0.02);
        const screenMaterial = new THREE.MeshStandardMaterial({
            color: 0x000000,
            emissive: 0x001133, // Blue glow
            emissiveIntensity: 0.4,
            roughness: 0.1,
            metalness: 0.1
        });
        const screen = new THREE.Mesh(screenGeometry, screenMaterial);
        screen.position.set(0, 0, 0.01);
        monitorGroup.add(screen);

        // Monitor bezel/frame
        const bezelGeometry = new THREE.BoxGeometry(0.48, 0.38, 0.04);
        const bezelMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.6,
            metalness: 0.3
        });
        const bezel = new THREE.Mesh(bezelGeometry, bezelMaterial);
        monitorGroup.add(bezel);

        // Monitor stand/neck
        const standGeometry = new THREE.CylinderGeometry(0.04, 0.05, 0.15, 8);
        const standMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.7,
            metalness: 0.2
        });
        const stand = new THREE.Mesh(standGeometry, standMaterial);
        stand.position.set(0, -0.22, 0);
        monitorGroup.add(stand);

        // Monitor base
        const baseGeometry = new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16);
        const base = new THREE.Mesh(baseGeometry, standMaterial);
        base.position.set(0, -0.3, 0);
        monitorGroup.add(base);

        // Screen content texture (simulate code/display)
        this.createScreenContent(screen);

        monitorGroup.position.set(0, 0.75, -0.2);
        monitorGroup.castShadow = true;
        this.mesh.add(monitorGroup);
        this.monitorGroup = monitorGroup;
        this.screenMesh = screen;
    }

    createScreenContent(screenMesh) {
        // Create a dynamic screen content texture
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 192;
        const context = canvas.getContext('2d');

        // Draw a simple code-like pattern
        context.fillStyle = '#001122';
        context.fillRect(0, 0, canvas.width, canvas.height);

        // Add some text lines to simulate code
        context.fillStyle = '#00ff00';
        context.font = '10px Courier New';
        context.textAlign = 'left';

        const codeLines = [
            'function work() {',
            '  // Processing...',
            '  return result;',
            '}'
        ];

        codeLines.forEach((line, i) => {
            context.fillText(line, 10, 20 + i * 20);
        });

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        screenMesh.material.map = texture;
        screenMesh.material.needsUpdate = true;
    }

    createLabel() {
        // High-res 3D text label
        const labelCanvas = document.createElement('canvas');
        const context = labelCanvas.getContext('2d');
        // Double resolution for sharpness
        labelCanvas.width = 512;
        labelCanvas.height = 128;

        // Pure black background
        context.fillStyle = '#000000';
        context.fillRect(0, 0, 512, 128);

        // White bold text
        context.fillStyle = '#ffffff';
        context.font = 'bold 48px Courier New';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(this.role, 256, 64);

        const labelTexture = new THREE.CanvasTexture(labelCanvas);
        labelTexture.anisotropy = 16;

        const labelMaterial = new THREE.MeshBasicMaterial({
            map: labelTexture,
            transparent: false
        });
        const labelGeometry = new THREE.PlaneGeometry(1, 0.25);
        const label = new THREE.Mesh(labelGeometry, labelMaterial);
        // Position on the front face of the desk (visitor side)
        // Desk depth is 0.6 (from -0.3 to +0.3). Front is -0.3.
        label.position.set(0, 0.4, -0.31);
        label.rotation.y = Math.PI; // Face outward (towards -Z, assuming desk front is -Z)
        this.mesh.add(label);
        this.label = label;
        // this.label.userData.isLabel = true; // No longer needed for billboarding
    }

    setAgent(agent) {
        this.agent = agent;
    }

    update(time, camera = null) {
        // Progress bar animation moved to AgentCharacter.js
        // Label is now fixed to the desk as a nameplate, no billboarding needed
    }
}
