import * as THREE from 'three';
import { Desk } from '../objects/furniture/Desk.js';
import { GamingChair } from '../objects/furniture/GamingChair.js';
import { Floor } from '../objects/Floor.js';
import { Wall } from '../objects/Wall.js';
import { AgentCharacter } from '../characters/AgentCharacter.js';
import { AmbientLighting } from '../utils/Lighting.js';

export class OfficeScene {
    constructor(scene) {
        this.scene = scene;
        this.time = 0;

        // Create vibrant office environment
        this.setupLighting();
        this.createFloor();
        this.createWalls();
        this.createDesks();
        this.createAgents();
        this.createDecorations();
        this.createBreakRoom();
    }

    setupLighting() {
        // Ambient lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        // Main directional light (sunlight through windows)
        const mainLight = new THREE.DirectionalLight(0xffeedd, 0.8);
        mainLight.position.set(10, 15, 10);
        mainLight.castShadow = true;
        mainLight.shadow.mapSize.width = 2048;
        mainLight.shadow.mapSize.height = 2048;
        mainLight.shadow.camera.near = 0.5;
        mainLight.shadow.camera.far = 80;
        mainLight.shadow.camera.left = -30;
        mainLight.shadow.camera.right = 30;
        mainLight.shadow.camera.top = 30;
        mainLight.shadow.camera.bottom = -30;
        this.scene.add(mainLight);

        // Accent lights
        const accentLight1 = new THREE.PointLight(0x90ee90, 0.5, 10);
        accentLight1.position.set(-3, 3, -3);
        this.scene.add(accentLight1);

        const accentLight2 = new THREE.PointLight(0xffd700, 0.5, 10);
        accentLight2.position.set(3, 3, 3);
        this.scene.add(accentLight2);

        // Window lights (adjusted for bigger room)
        const windowLight1 = new THREE.SpotLight(0x87ceeb, 0.6);
        windowLight1.position.set(-18, 6, 0);
        windowLight1.target.position.set(-18, 0, 0);
        windowLight1.angle = Math.PI / 4;
        windowLight1.penumbra = 0.3;
        this.scene.add(windowLight1);
        this.scene.add(windowLight1.target);
    }

    createFloor() {
        // Make room bigger - 40x40 instead of 20x20
        this.floor = new Floor(40, 40);
        this.scene.add(this.floor.mesh);
    }

    createWalls() {
        const wallColor = 0xf5f5dc;
        const wallHeight = 10;
        const wallWidth = 40;
        const wallGeometry = new THREE.PlaneGeometry(wallWidth, wallHeight);
        const wallMaterial = new THREE.MeshStandardMaterial({
            color: wallColor,
            roughness: 0.8,
            metalness: 0.1
        });

        // Back wall
        const backWall = new THREE.Mesh(wallGeometry, wallMaterial);
        backWall.rotation.y = Math.PI;
        backWall.position.z = -20;
        backWall.position.y = wallHeight / 2;
        this.scene.add(backWall);

        // Left wall
        const leftWall = new THREE.Mesh(wallGeometry, wallMaterial);
        leftWall.rotation.y = Math.PI / 2;
        leftWall.position.x = -20;
        leftWall.position.y = wallHeight / 2;
        this.scene.add(leftWall);

        // Right wall (with windows)
        const rightWall = new THREE.Mesh(wallGeometry, wallMaterial);
        rightWall.rotation.y = -Math.PI / 2;
        rightWall.position.x = 20;
        rightWall.position.y = wallHeight / 2;
        this.scene.add(rightWall);
    }

    createDesks() {
        this.desks = [];
        this.chairs = [];
        // Spread desks out more in the bigger room
        const deskPositions = [
            { x: -3.5, z: -2.5, role: 'Researcher' },
            { x: 0, z: -2.5, role: 'Coder' },
            { x: 3.5, z: -2.5, role: 'Reviewer' },
            { x: -3.5, z: 2.5, role: 'Artist' },
            { x: 0, z: 2.5, role: 'Planner' },
            { x: 3.5, z: 2.5, role: 'Tester' }
        ];

        deskPositions.forEach((pos, index) => {
            const desk = new Desk(pos.role, index);
            desk.mesh.position.set(pos.x, 0, pos.z);
            this.scene.add(desk.mesh);
            this.desks.push(desk);

            // Create gaming chair for each desk
            const chair = new GamingChair();
            chair.mesh.position.set(pos.x, 0, pos.z + 0.4); // In front of desk
            chair.mesh.rotation.y = Math.PI; // Rotate to face the desk (same as agent)
            this.scene.add(chair.mesh);
            this.chairs.push(chair);
            desk.chair = chair;
        });
    }

    createAgents() {
        this.agents = [];
        this.desks.forEach((desk, index) => {
            const agent = new AgentCharacter(desk.role, index);
            // Position agent in chair, facing the desk/screen
            agent.mesh.position.set(
                desk.mesh.position.x,
                0.5, // Sitting height (chair seat + agent body)
                desk.mesh.position.z + 0.4 // In front of desk, in chair
            );
            agent.mesh.rotation.y = Math.PI; // Facing forward (toward desk/screen)

            // Store desk and chair references
            agent.desk = desk;
            agent.chair = desk.chair;
            agent.isAtDesk = true;
            agent.isOnBreak = false;

            // Make agent mesh and all children selectable for raycasting
            agent.mesh.userData = { isAgent: true, agentRole: desk.role, agentId: index };
            agent.mesh.traverse((child) => {
                if (child.isMesh) {
                    child.userData = { isAgent: true, agentRole: desk.role, agentId: index };
                }
            });

            this.scene.add(agent.mesh);
            this.agents.push(agent);
            desk.setAgent(agent);
        });
    }

    createDecorations() {
        // Removed floating orbs (spheres) and plants (cones) as requested
        // Room decorations can be added here in the future if needed
    }

    createBreakRoom() {
        // Break room area - create a separate area with coffee and snacks
        const breakRoomGroup = new THREE.Group();

        // Break room table
        const tableGeometry = new THREE.BoxGeometry(3, 0.05, 1.5);
        const tableMaterial = new THREE.MeshStandardMaterial({
            color: 0x8b4513,
            roughness: 0.7
        });
        const table = new THREE.Mesh(tableGeometry, tableMaterial);
        table.position.set(12, 0.4, 0);
        table.castShadow = true;
        table.receiveShadow = true;
        breakRoomGroup.add(table);

        // Coffee machine
        const coffeeMachineGeometry = new THREE.BoxGeometry(0.4, 0.5, 0.3);
        const coffeeMachineMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            metalness: 0.8,
            roughness: 0.3
        });
        const coffeeMachine = new THREE.Mesh(coffeeMachineGeometry, coffeeMachineMaterial);
        coffeeMachine.position.set(12, 0.7, -0.4);
        breakRoomGroup.add(coffeeMachine);

        // Snack bowl
        const bowlGeometry = new THREE.CylinderGeometry(0.2, 0.15, 0.1, 16);
        const bowlMaterial = new THREE.MeshStandardMaterial({
            color: 0xf5f5dc,
            roughness: 0.8
        });
        const bowl = new THREE.Mesh(bowlGeometry, bowlMaterial);
        bowl.position.set(12, 0.7, 0.4);
        breakRoomGroup.add(bowl);

        // Snacks in bowl
        for (let i = 0; i < 5; i++) {
            const snackGeometry = new THREE.BoxGeometry(0.08, 0.05, 0.08);
            const snackMaterial = new THREE.MeshStandardMaterial({
                color: new THREE.Color().setHSL(0.1 + i * 0.1, 0.7, 0.5)
            });
            const snack = new THREE.Mesh(snackGeometry, snackMaterial);
            const angle = (i / 5) * Math.PI * 2;
            snack.position.set(
                12 + Math.cos(angle) * 0.12,
                0.75,
                0.4 + Math.sin(angle) * 0.12
            );
            breakRoomGroup.add(snack);
        }

        // Chairs around break room table
        for (let i = 0; i < 4; i++) {
            const chair = new GamingChair();
            const angle = (i / 4) * Math.PI * 2;
            chair.mesh.position.set(
                12 + Math.cos(angle) * 0.9,
                0,
                Math.sin(angle) * 0.7
            );
            chair.mesh.rotation.y = angle + Math.PI;
            breakRoomGroup.add(chair.mesh);
        }

        this.scene.add(breakRoomGroup);
        this.breakRoom = breakRoomGroup;
        this.breakRoomPosition = new THREE.Vector3(12, 0.5, 0);
    }

    update() {
        this.time += 0.01;

        // Update agents
        this.agents.forEach(agent => {
            agent.update(this.time);

            // Handle break room movement
            let isMoving = false;
            if (agent.isOnBreak && agent.breakTargetPosition) {
                const moveSpeed = 0.08; // Increased from 0.02
                const currentPos = agent.mesh.position;
                const target = agent.breakTargetPosition;

                const direction = new THREE.Vector3().subVectors(target, currentPos);
                const distance = direction.length();

                if (distance > 0.1) {
                    isMoving = true;
                    direction.normalize().multiplyScalar(moveSpeed);
                    currentPos.add(direction);
                    // Rotate to face movement direction
                    agent.mesh.rotation.y = Math.atan2(direction.x, direction.z);
                    agent.walk(this.time);
                }
            } else if (!agent.isAtDesk && !agent.isOnBreak && agent.originalPosition) {
                // Returning from break
                const moveSpeed = 0.08;
                const currentPos = agent.mesh.position;
                const target = agent.originalPosition;

                const direction = new THREE.Vector3().subVectors(target, currentPos);
                const distance = direction.length();

                if (distance > 0.1) {
                    isMoving = true;
                    direction.normalize().multiplyScalar(moveSpeed);
                    currentPos.add(direction);
                    agent.mesh.rotation.y = Math.atan2(direction.x, direction.z);
                    agent.walk(this.time);
                } else {
                    // Back at desk
                    agent.resetPose();
                    agent.isAtDesk = true;
                }
            }

            if (!isMoving && !agent.isAtDesk) {
                agent.resetPose();
            }
        });

        // Update desks (pass camera reference for label billboarding)
        const camera = this.scene.userData.camera;
        this.desks.forEach(desk => desk.update(this.time, camera));
    }

    sendAllAgentsOnBreak() {
        if (!this.breakRoomPosition) return;

        this.agents.forEach(agent => {
            agent.goToBreakRoom(this.breakRoomPosition);
        });
    }

    returnAllAgentsFromBreak() {
        this.agents.forEach(agent => {
            agent.returnFromBreak();
        });
    }
}
