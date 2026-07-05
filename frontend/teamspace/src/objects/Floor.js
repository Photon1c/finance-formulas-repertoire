import * as THREE from 'three';

export class Floor {
    constructor(width = 20, depth = 20) {
        this.width = width;
        this.depth = depth;
        this.createFloor();
    }

    createFloor() {
        // Create checkered floor pattern
        const floorGeometry = new THREE.PlaneGeometry(this.width, this.depth);
        
        // Use a shader material for vibrant checkered pattern
        const floorMaterial = new THREE.MeshStandardMaterial({
            color: 0xd2b48c,
            roughness: 0.8,
            metalness: 0.1
        });

        this.mesh = new THREE.Mesh(floorGeometry, floorMaterial);
        this.mesh.rotation.x = -Math.PI / 2;
        this.mesh.receiveShadow = true;

        // Add pattern texture programmatically
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        const tileSize = 32;
        
        for (let x = 0; x < canvas.width; x += tileSize) {
            for (let y = 0; y < canvas.height; y += tileSize) {
                const isLight = ((x / tileSize) + (y / tileSize)) % 2 === 0;
                ctx.fillStyle = isLight ? '#d2b48c' : '#c4a484';
                ctx.fillRect(x, y, tileSize, tileSize);
            }
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(4, 4);
        floorMaterial.map = texture;
        floorMaterial.needsUpdate = true;
    }
}
