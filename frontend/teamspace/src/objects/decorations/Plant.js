import * as THREE from 'three';

export class Plant {
    constructor(position) {
        this.mesh = new THREE.Group();
        this.position = position;
        this.createPlant();
    }

    createPlant() {
        // Pot
        const potGeometry = new THREE.CylinderGeometry(0.15, 0.1, 0.2, 16);
        const potMaterial = new THREE.MeshStandardMaterial({
            color: 0x8b4513,
            roughness: 0.8
        });
        const pot = new THREE.Mesh(potGeometry, potMaterial);
        pot.position.y = 0.1;
        pot.castShadow = true;
        this.mesh.add(pot);

        // Leaves (cones with different sizes and rotations)
        const leafColors = [0x228b22, 0x32cd32, 0x00ff00];
        
        for (let i = 0; i < 5; i++) {
            const leafGeometry = new THREE.ConeGeometry(
                0.1 + Math.random() * 0.1,
                0.3 + Math.random() * 0.2,
                8
            );
            const leafMaterial = new THREE.MeshStandardMaterial({
                color: leafColors[Math.floor(Math.random() * leafColors.length)],
                roughness: 0.9
            });
            const leaf = new THREE.Mesh(leafGeometry, leafMaterial);
            leaf.position.set(
                (Math.random() - 0.5) * 0.2,
                0.2 + Math.random() * 0.3,
                (Math.random() - 0.5) * 0.2
            );
            leaf.rotation.set(
                Math.random() * Math.PI * 0.5,
                Math.random() * Math.PI * 2,
                0
            );
            leaf.castShadow = true;
            this.mesh.add(leaf);
        }

        this.mesh.position.copy(this.position);
    }

    update(time) {
        // Gentle swaying animation
        this.mesh.children.forEach((child, index) => {
            if (child.type === 'Mesh' && child.geometry.type === 'ConeGeometry') {
                child.rotation.y += Math.sin(time + index) * 0.01;
            }
        });
    }
}
