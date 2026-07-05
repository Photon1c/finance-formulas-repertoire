import * as THREE from 'three';

export class AgentCharacter {
    constructor(role, id) {
        this.role = role;
        this.id = id;
        this.mesh = new THREE.Group();
        this.animationOffset = Math.random() * Math.PI * 2;
        this.animationParams = { speed: 1.0, intensity: 1.0 }; // For parameter tuning
        this.targetRotation = 0;
        this.currentRotation = Math.PI;
        this.isRotating = false;
        this.desk = null;
        this.chair = null;
        this.isAtDesk = true;
        this.isOnBreak = false;
        this.breakTargetPosition = null;
        this.originalPosition = null;
        this.progress = 0;
        this.currentProgress = 0;
        this.targetProgress = 0;
        this.lastProgressTime = null;
        this.createAgent();
        this.createSpeechBubble();
        this.createProgressBar();
    }

    createAgent() {
        // Body
        const bodyGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.4, 8);
        const bodyMaterial = new THREE.MeshStandardMaterial({
            color: this.getColorForRole(),
            roughness: 0.7,
            metalness: 0.1
        });
        this.body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        this.body.position.y = 0.3;
        this.body.castShadow = true;
        this.mesh.add(this.body);

        // Head
        const headGeometry = new THREE.SphereGeometry(0.15, 16, 16);
        const headMaterial = new THREE.MeshStandardMaterial({
            color: 0xffd700,
            roughness: 0.6,
            metalness: 0.3,
            emissive: 0x332200,
            emissiveIntensity: 0.2
        });
        this.head = new THREE.Mesh(headGeometry, headMaterial);
        this.head.position.y = 0.7;
        this.head.castShadow = true;
        this.mesh.add(this.head);

        // Arms
        const armGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8);
        const armMaterial = new THREE.MeshStandardMaterial({
            color: this.getColorForRole(),
            roughness: 0.7
        });

        // Left arm
        this.leftArm = new THREE.Mesh(armGeometry, armMaterial);
        this.leftArm.position.set(-0.25, 0.3, 0);
        this.leftArm.rotation.z = -0.3;
        this.leftArm.castShadow = true;
        this.mesh.add(this.leftArm);

        // Right arm
        this.rightArm = new THREE.Mesh(armGeometry, armMaterial);
        this.rightArm.position.set(0.25, 0.3, 0);
        this.rightArm.rotation.z = 0.3;
        this.rightArm.castShadow = true;
        this.mesh.add(this.rightArm);

        // Eyes
        const eyeGeometry = new THREE.SphereGeometry(0.03, 8, 8);
        const eyeMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });

        const leftEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
        leftEye.position.set(-0.05, 0.72, 0.12);
        this.mesh.add(leftEye);

        const rightEye = new THREE.Mesh(eyeGeometry, eyeMaterial);
        rightEye.position.set(0.05, 0.72, 0.12);
        this.mesh.add(rightEye);

        // Legs
        const legGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8);
        const legMaterial = new THREE.MeshStandardMaterial({
            color: 0x333333, // Dark pants
            roughness: 0.8
        });

        // Left leg
        this.leftLeg = new THREE.Mesh(legGeometry, legMaterial);
        this.leftLeg.position.set(-0.1, 0, 0);
        this.leftLeg.castShadow = true;
        this.mesh.add(this.leftLeg);

        // Right leg
        this.rightLeg = new THREE.Mesh(legGeometry, legMaterial);
        this.rightLeg.position.set(0.1, 0, 0);
        this.rightLeg.castShadow = true;
        this.mesh.add(this.rightLeg);
    }

    createSpeechBubble() {
        // Speech bubble will be a 3D object or sprite
        const bubbleCanvas = document.createElement('canvas');
        const context = bubbleCanvas.getContext('2d');
        bubbleCanvas.width = 128;
        bubbleCanvas.height = 64;

        context.fillStyle = 'rgba(255, 255, 255, 0.9)';
        context.strokeStyle = '#000000';
        context.lineWidth = 2;

        // Draw bubble shape (rounded rectangle compatible with all browsers)
        const x = 10, y = 10, width = 108, height = 44, radius = 10;
        context.beginPath();
        context.moveTo(x + radius, y);
        context.lineTo(x + width - radius, y);
        context.quadraticCurveTo(x + width, y, x + width, y + radius);
        context.lineTo(x + width, y + height - radius);
        context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        context.lineTo(x + radius, y + height);
        context.quadraticCurveTo(x, y + height, x, y + height - radius);
        context.lineTo(x, y + radius);
        context.quadraticCurveTo(x, y, x + radius, y);
        context.closePath();
        context.fill();
        context.stroke();

        context.fillStyle = '#000000';
        context.font = '12px Courier New';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('Working...', 64, 32);

        const bubbleTexture = new THREE.CanvasTexture(bubbleCanvas);
        bubbleTexture.needsUpdate = true;
        const bubbleMaterial = new THREE.MeshBasicMaterial({
            map: bubbleTexture,
            transparent: true,
            opacity: 0
        });
        const bubbleGeometry = new THREE.PlaneGeometry(0.5, 0.25);
        this.speechBubble = new THREE.Mesh(bubbleGeometry, bubbleMaterial);
        this.speechBubble.position.set(0, 1.1, 0);
        this.mesh.add(this.speechBubble);

        // Add speech bubble animation
        this.speechBubbleTimeout = 0;
    }

    createProgressBar() {
        // Progress bar background - positioned above agent's head (higher up)
        const barBgGeometry = new THREE.BoxGeometry(0.8, 0.04, 0.01);
        const barBgMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
        const barBg = new THREE.Mesh(barBgGeometry, barBgMaterial);
        barBg.position.set(0, 1.05, 0); // Higher up, above head (head is at y=0.7)
        this.mesh.add(barBg);

        // Progress bar fill
        const barFillGeometry = new THREE.BoxGeometry(0.8, 0.04, 0.01);
        const barFillMaterial = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            transparent: true,
            opacity: 0.9
        });
        this.barFill = new THREE.Mesh(barFillGeometry, barFillMaterial);
        this.barFill.position.set(-0.4, 1.05, 0.005); // Slightly in front of background, higher up
        this.barFill.scale.x = 0;
        this.mesh.add(this.barFill);
    }

    getColorForRole() {
        const roleColors = {
            'Researcher': 0x90ee90,
            'Coder': 0x4169e1,
            'Reviewer': 0xff6347,
            'Artist': 0xda70d6,
            'Planner': 0xffd700,
            'Tester': 0xffa500
        };
        return roleColors[this.role] || 0x90ee90;
    }

    update(time) {
        const speed = this.animationParams?.speed || 1.0;
        const intensity = this.animationParams?.intensity || 1.0;
        const waveTime = (time * speed) + this.animationOffset;

        // Smooth rotation towards target (for turning to face screen)
        if (this.isRotating) {
            const rotSpeed = 0.1;
            this.currentRotation += (this.targetRotation - this.currentRotation) * rotSpeed;
            this.mesh.rotation.y = this.currentRotation;

            if (Math.abs(this.targetRotation - this.currentRotation) < 0.01) {
                this.isRotating = false;
            }
        }

        // Animate arms (waving motion) - affected by intensity
        const armRotation = 0.3 * intensity;
        this.leftArm.rotation.z = -0.3 + Math.sin(waveTime * 2) * armRotation;
        this.rightArm.rotation.z = 0.3 + Math.sin(waveTime * 2) * -armRotation;

        // Bounce head slightly - affected by intensity
        this.head.position.y = 0.7 + Math.sin(waveTime * 3) * 0.02 * intensity;

        // Rotate body slightly for life - affected by intensity
        this.body.rotation.y = Math.sin(waveTime * 0.5) * 0.1 * intensity;

        // Animate progress bar with smooth update to avoid flickering
        // Use lower frequency (0.1) to update at ~6.3 Hz, well below CFF (~50-60 Hz)
        // Add interpolation for smoother transitions
        if (this.barFill) {
            if (!this.lastProgressTime) {
                this.lastProgressTime = time;
                this.targetProgress = (Math.sin(time * 0.1) + 1) / 2;
                this.currentProgress = this.targetProgress;
            } else {
                // Update target every frame but interpolate smoothly
                this.targetProgress = (Math.sin(time * 0.1) + 1) / 2;

                // Smooth interpolation (lerp) for flicker-free updates
                const smoothing = 0.05; // Smooth interpolation factor
                this.currentProgress = this.currentProgress + (this.targetProgress - this.currentProgress) * smoothing;
            }

            this.progress = this.currentProgress;
            if (this.barFill) {
                this.barFill.scale.x = this.progress;
                this.barFill.position.x = -0.4 + this.progress * 0.4; // Center around 0, scale from -0.4 to 0.4
            }
        }

        // Speech bubble animation
        if (this.speechBubbleTimeout !== undefined) {
            this.speechBubbleTimeout += 0.02;
            if (this.speechBubbleTimeout > 5) {
                this.speechBubble.material.opacity = 1;
                if (this.speechBubbleTimeout > 7) {
                    this.speechBubble.material.opacity = 0;
                    this.speechBubbleTimeout = 0;
                }
            }
        }

        // Rotate speech bubble to face camera (simplified)
        // In production, use a billboard shader or camera lookAt
    }

    walk(time) {
        // Walking animation
        // Swing legs in opposite directions
        const walkSpeed = 10;
        const swingRange = 0.5;

        if (this.leftLeg && this.rightLeg) {
            this.leftLeg.rotation.x = Math.sin(time * walkSpeed) * swingRange;
            this.rightLeg.rotation.x = Math.sin(time * walkSpeed + Math.PI) * swingRange;

            // Bob body slightly
            this.mesh.position.y = 0.5 + Math.abs(Math.sin(time * walkSpeed * 2)) * 0.05;
        }

        // Swing arms too for natural walking
        const armSwing = 0.6;
        this.leftArm.rotation.x = Math.sin(time * walkSpeed + Math.PI) * armSwing;
        this.rightArm.rotation.x = Math.sin(time * walkSpeed) * armSwing;
    }

    resetPose() {
        if (this.leftLeg) this.leftLeg.rotation.x = 0;
        if (this.rightLeg) this.rightLeg.rotation.x = 0;
        this.leftArm.rotation.x = 0;
        this.rightArm.rotation.x = 0;
        this.mesh.position.y = 0.5; // Reset height
    }

    turnToFaceScreen() {
        // Turn agent to face the screen (Math.PI = facing forward toward desk/screen)
        // Only rotate if not already facing that direction
        if (Math.abs(this.mesh.rotation.y - Math.PI) > 0.1) {
            this.targetRotation = Math.PI;
            this.currentRotation = this.mesh.rotation.y;
            this.isRotating = true;
        }
    }

    goToBreakRoom(breakRoomPosition) {
        if (this.isOnBreak) return;

        this.isOnBreak = true;
        this.isAtDesk = false;
        this.originalPosition = this.mesh.position.clone();
        this.breakTargetPosition = breakRoomPosition.clone();
        // Add some variation so agents don't all go to same spot
        this.breakTargetPosition.x += (Math.random() - 0.5) * 0.5;
        this.breakTargetPosition.z += (Math.random() - 0.5) * 0.5;
    }

    returnFromBreak() {
        if (!this.isOnBreak) return;

        this.isOnBreak = false;
        this.isAtDesk = false; // Trigger walk back in update loop
        this.breakTargetPosition = null;
    }
}
