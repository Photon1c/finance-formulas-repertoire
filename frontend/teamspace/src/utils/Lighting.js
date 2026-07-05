import * as THREE from 'three';

export class AmbientLighting {
    constructor(scene) {
        this.scene = scene;
        this.lights = [];
        this.setup();
    }

    setup() {
        // Ambient light for general illumination
        const ambient = new THREE.AmbientLight(0xffffff, 0.5);
        this.scene.add(ambient);
        this.lights.push(ambient);

        // Main directional light
        const directional = new THREE.DirectionalLight(0xffffff, 0.8);
        directional.position.set(5, 10, 5);
        directional.castShadow = true;
        this.scene.add(directional);
        this.lights.push(directional);

        // Point lights for accent
        const colors = [0x90ee90, 0xffd700, 0x87ceeb];
        colors.forEach((color, i) => {
            const pointLight = new THREE.PointLight(color, 0.5, 10);
            pointLight.position.set(
                (i - 1) * 5,
                3,
                (i - 1) * 5
            );
            this.scene.add(pointLight);
            this.lights.push(pointLight);
        });
    }

    update(time) {
        // Animate lights if needed
        this.lights.forEach((light, index) => {
            if (light.type === 'PointLight') {
                light.intensity = 0.5 + Math.sin(time + index) * 0.2;
            }
        });
    }
}
