import * as THREE from 'three';

export class Wall {
    constructor(width, height, position, rotation) {
        this.width = width;
        this.height = height;
        this.createWall();
        this.mesh.position.copy(position);
        this.mesh.rotation.y = rotation;
    }

    createWall() {
        const wallGeometry = new THREE.PlaneGeometry(this.width, this.height);
        const wallMaterial = new THREE.MeshStandardMaterial({
            color: 0xf5f5dc,
            roughness: 0.8,
            metalness: 0.1
        });

        this.mesh = new THREE.Mesh(wallGeometry, wallMaterial);
        this.mesh.receiveShadow = true;
    }
}
