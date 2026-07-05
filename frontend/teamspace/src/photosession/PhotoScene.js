import * as THREE from 'three';
import { AgentCharacter } from '../characters/AgentCharacter.js';

export class PhotoScene {
    constructor() {
        this.container = document.getElementById('canvas-container');
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x1a1a2e);

        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
        // Low angle, close up "Hero Shot" perspective
        this.camera.position.set(0, 0.4, 3.5);
        this.camera.lookAt(0, 1.1, 0); // Look up towards their faces

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.container.appendChild(this.renderer.domElement);

        this.setupLighting();
        this.createFloor();
        this.createBackground();
        this.setupAgents();

        // Add UI for taking photo
        this.createUI();

        // Animation loop
        this.animate();

        window.addEventListener('resize', () => this.onWindowResize());
    }

    setupLighting() {
        // Simple studio lighting
        const ambient = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambient);

        const mainLight = new THREE.DirectionalLight(0xffffff, 1.0);
        mainLight.position.set(5, 5, 5);
        mainLight.castShadow = true;
        this.scene.add(mainLight);

        const fillLight = new THREE.DirectionalLight(0xaaccff, 0.5);
        fillLight.position.set(-5, 2, 5);
        this.scene.add(fillLight);

        const rimLight = new THREE.SpotLight(0xffaa00, 1.5);
        rimLight.position.set(0, 5, -5);
        rimLight.lookAt(0, 1, 0);
        this.scene.add(rimLight);

        // Neon accent lights
        const neonLight = new THREE.PointLight(0x00ffcc, 1, 10);
        neonLight.position.set(0, 2, -3);
        this.scene.add(neonLight);
    }

    createFloor() {
        const geometry = new THREE.PlaneGeometry(20, 20);
        const material = new THREE.MeshStandardMaterial({
            color: 0x333344,
            roughness: 0.2,
            metalness: 0.5
        });
        const floor = new THREE.Mesh(geometry, material);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        this.scene.add(floor);
    }

    createBackground() {
        // Abstract Tech Background
        const group = new THREE.Group();

        // floating columns
        const colGeo = new THREE.BoxGeometry(0.5, 4, 0.5);
        const colMat = new THREE.MeshStandardMaterial({
            color: 0x667eea,
            metalness: 0.8,
            roughness: 0.2,
            emissive: 0x2233aa,
            emissiveIntensity: 0.2
        });

        for (let i = 0; i < 6; i++) {
            const col = new THREE.Mesh(colGeo, colMat);
            col.position.set((i - 2.5) * 3, 2, -4);
            col.rotation.y = Math.PI / 4;
            col.castShadow = true;
            group.add(col);
        }

        // Floating geometric shapes
        const shapeGeo = new THREE.IcosahedronGeometry(0.4, 0);
        const shapeMat = new THREE.MeshStandardMaterial({
            color: 0xff00ff,
            metalness: 0.9,
            roughness: 0.1,
            wireframe: true
        });

        for (let i = 0; i < 10; i++) {
            const shape = new THREE.Mesh(shapeGeo, shapeMat);
            shape.position.set(
                (Math.random() - 0.5) * 15,
                1 + Math.random() * 4,
                -3 + Math.random() * -2
            );
            shape.rotation.set(Math.random(), Math.random(), Math.random());
            this.scene.userData.backgroundShapes = this.scene.userData.backgroundShapes || [];
            this.scene.userData.backgroundShapes.push(shape);
            group.add(shape);
        }

        this.scene.add(group);
    }

    setupAgents() {
        const roles = ['Researcher', 'Coder', 'Reviewer', 'Artist', 'Planner', 'Tester'];
        const spread = 0.8; // Move closer together

        roles.forEach((role, i) => {
            const x = (i - (roles.length - 1) / 2) * spread;
            const agent = new AgentCharacter(role, i);

            agent.mesh.position.set(x, 0, 0);
            agent.mesh.rotation.y = 0; // Face camera

            // Adjust poses slightly for variety - simple look direction changes
            if (i % 2 === 0) agent.head.rotation.y = 0.2;
            else agent.head.rotation.y = -0.2;

            agent.animationOffset = i;
            agent.animationParams = { speed: 1.5, intensity: 1.2 };

            // Hide progress bars and speech bubbles for the photo
            if (agent.speechBubble) agent.speechBubble.visible = false;
            agent.mesh.traverse(child => {
                if (child.geometry && child.geometry.type === 'BoxGeometry' && child.position.y > 1.0) {
                    child.visible = false;
                }
            });

            this.scene.add(agent.mesh);
            this.agents = this.agents || [];
            this.agents.push(agent);
        });
    }

    createUI() {
        const ui = document.createElement('div');
        ui.style.cssText = `
            position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
            text-align: center; color: white; font-family: monospace;
            background: rgba(0,0,0,0.5); padding: 20px; border-radius: 10px;
        `;
        ui.innerHTML = `
            <h2>📸 Photo Session Mode</h2>
            <p>Adjust window size to frame.</p>
            <button id="snapBtn" style="
                padding: 15px 30px; font-size: 18px; cursor: pointer;
                background: white; border: none; border-radius: 30px;
                font-weight: bold; color: #333;
            ">Save Photo</button>
        `;
        document.body.appendChild(ui);

        document.getElementById('snapBtn').onclick = () => {
            // Render one clean frame
            this.renderer.render(this.scene, this.camera);

            // Get data URL
            const url = this.renderer.domElement.toDataURL('image/png');

            // Trigger download
            const a = document.createElement('a');
            a.href = url;
            a.download = 'group_photo.png';
            a.click();

            alert('Photo saved! Please move "group_photo.png" to "frontend/teamspace/public/" (create if missing) or root to display on start screen.');
        };
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        const time = performance.now() * 0.001;
        if (this.agents) {
            this.agents.forEach(agent => agent.update(time));
        }

        // Animate background shapes
        if (this.scene.userData.backgroundShapes) {
            this.scene.userData.backgroundShapes.forEach((shape, i) => {
                shape.rotation.x += 0.01;
                shape.rotation.y += 0.015;
                shape.position.y += Math.sin(time + i) * 0.005;
            });
        }

        this.renderer.render(this.scene, this.camera);
    }
}

// Init
new PhotoScene();
