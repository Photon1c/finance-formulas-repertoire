import * as THREE from 'three';

export class GamingChair {
    constructor() {
        this.mesh = new THREE.Group();
        this.createChair();
    }

    createChair() {
        // Chair base
        const baseGeometry = new THREE.CylinderGeometry(0.25, 0.25, 0.03, 16);
        const baseMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.7,
            metalness: 0.3
        });
        const base = new THREE.Mesh(baseGeometry, baseMaterial);
        base.position.y = 0.015;
        base.castShadow = true;
        this.mesh.add(base);

        // Chair seat
        const seatGeometry = new THREE.BoxGeometry(0.5, 0.1, 0.5);
        const seatMaterial = new THREE.MeshStandardMaterial({
            color: 0x4169e1, // Blue gaming chair
            roughness: 0.6,
            metalness: 0.2
        });
        const seat = new THREE.Mesh(seatGeometry, seatMaterial);
        seat.position.y = 0.25;
        seat.castShadow = true;
        this.mesh.add(seat);

        // Chair back
        const backGeometry = new THREE.BoxGeometry(0.5, 0.5, 0.08);
        const backMaterial = new THREE.MeshStandardMaterial({
            color: 0x4169e1,
            roughness: 0.6,
            metalness: 0.2
        });
        const back = new THREE.Mesh(backGeometry, backMaterial);
        back.position.set(0, 0.5, -0.15);
        back.castShadow = true;
        this.mesh.add(back);

        // Chair wheels (5 star base)
        const wheelColor = 0x1a1a1a;
        const wheelMaterial = new THREE.MeshStandardMaterial({
            color: wheelColor,
            roughness: 0.8
        });
        
        const wheelPositions = [
            [0.25, 0, 0],
            [0.08, 0, 0.24],
            [-0.2, 0, 0.15],
            [-0.2, 0, -0.15],
            [0.08, 0, -0.24]
        ];

        wheelPositions.forEach(pos => {
            const wheelGeometry = new THREE.SphereGeometry(0.05, 8, 8);
            const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
            wheel.position.set(...pos);
            this.mesh.add(wheel);
        });

        // Chair arms
        const armGeometry = new THREE.BoxGeometry(0.05, 0.15, 0.4);
        const armMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.7,
            metalness: 0.3
        });

        const leftArm = new THREE.Mesh(armGeometry, armMaterial);
        leftArm.position.set(-0.225, 0.4, 0);
        this.mesh.add(leftArm);

        const rightArm = new THREE.Mesh(armGeometry, armMaterial);
        rightArm.position.set(0.225, 0.4, 0);
        this.mesh.add(rightArm);
    }
}
