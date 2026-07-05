export class Namecard {
    constructor(container) {
        this.container = container;
        this.namecard = null;
        this.isVisible = false;
        this.currentAgent = null;
    }

    show(role, agentId) {
        // Remove existing namecard if any
        this.hide();

        const namecard = document.createElement('div');
        namecard.className = 'namecard';
        namecard.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: linear-gradient(135deg, rgba(102, 126, 234, 0.95) 0%, rgba(118, 75, 162, 0.95) 100%);
            border: 3px solid white;
            border-radius: 12px;
            padding: 30px 40px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.3);
            z-index: 2000;
            color: white;
            font-family: 'Courier New', monospace;
            text-align: center;
            min-width: 300px;
            animation: namecardAppear 0.3s ease-out;
            pointer-events: auto;
        `;

        // Add animation keyframes
        if (!document.getElementById('namecard-styles')) {
            const style = document.createElement('style');
            style.id = 'namecard-styles';
            style.textContent = `
                @keyframes namecardAppear {
                    from {
                        opacity: 0;
                        transform: translate(-50%, -60%) scale(0.8);
                    }
                    to {
                        opacity: 1;
                        transform: translate(-50%, -50%) scale(1);
                    }
                }
                @keyframes namecardDisappear {
                    from {
                        opacity: 1;
                        transform: translate(-50%, -50%) scale(1);
                    }
                    to {
                        opacity: 0;
                        transform: translate(-50%, -60%) scale(0.8);
                    }
                }
            `;
            document.head.appendChild(style);
        }

        // Get role info
        const roleInfo = this.getRoleInfo(role);
        
        namecard.innerHTML = `
            <div style="margin-bottom: 15px;">
                <div style="font-size: 32px; margin-bottom: 10px;">${roleInfo.emoji}</div>
                <h2 style="margin: 0; font-size: 24px; text-transform: uppercase; letter-spacing: 2px;">
                    ${role}
                </h2>
            </div>
            <div style="font-size: 14px; opacity: 0.9; line-height: 1.6; margin-bottom: 20px;">
                ${roleInfo.description}
            </div>
            <div style="
                display: inline-block;
                background: rgba(255,255,255,0.2);
                padding: 8px 16px;
                border-radius: 20px;
                font-size: 12px;
                margin-top: 10px;
            ">
                Agent ID: ${agentId}
            </div>
            <div style="
                margin-top: 20px;
                font-size: 11px;
                opacity: 0.7;
                font-style: italic;
            ">
                Click anywhere to close
            </div>
        `;

        // Close on click
        namecard.addEventListener('click', () => {
            this.hide();
        });

        // Auto-hide after 5 seconds
        this.autoHideTimer = setTimeout(() => {
            this.hide();
        }, 5000);

        this.container.appendChild(namecard);
        this.namecard = namecard;
        this.isVisible = true;

        // Prevent click-through to 3D scene
        namecard.onclick = (e) => e.stopPropagation();
    }

    hide() {
        if (this.namecard) {
            this.namecard.style.animation = 'namecardDisappear 0.3s ease-out';
            setTimeout(() => {
                if (this.namecard && this.namecard.parentNode) {
                    this.namecard.parentNode.removeChild(this.namecard);
                }
                this.namecard = null;
                this.isVisible = false;
            }, 300);
        }
        if (this.autoHideTimer) {
            clearTimeout(this.autoHideTimer);
            this.autoHideTimer = null;
        }
    }

    showEnhanced(role, agentId, agentInstance) {
        // Remove existing namecard if any
        this.hide();

        this.currentAgent = agentInstance;
        const roleInfo = this.getRoleInfo(role);

        const namecard = document.createElement('div');
        namecard.className = 'namecard-enhanced';
        namecard.style.cssText = `
            position: fixed;
            bottom: 80px;
            right: 20px;
            background: linear-gradient(135deg, rgba(102, 126, 234, 0.98) 0%, rgba(118, 75, 162, 0.98) 100%);
            border: 3px solid white;
            border-radius: 12px;
            padding: 25px 30px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.4);
            z-index: 2000;
            color: white;
            font-family: 'Courier New', monospace;
            min-width: 320px;
            max-width: 400px;
            animation: namecardAppear 0.3s ease-out;
            pointer-events: auto;
        `;

        namecard.innerHTML = `
            <div style="display: flex; align-items: center; gap: 15px; margin-bottom: 15px;">
                <div style="font-size: 48px;">${roleInfo.emoji}</div>
                <div>
                    <h2 style="margin: 0; font-size: 22px; text-transform: uppercase; letter-spacing: 1px;">
                        ${role}
                    </h2>
                    <div style="font-size: 11px; opacity: 0.8; margin-top: 2px;">Agent ID: ${agentId}</div>
                </div>
            </div>
            
            <div style="background: rgba(255,255,255,0.15); padding: 12px; border-radius: 8px; margin-bottom: 15px;">
                <div style="font-size: 13px; opacity: 0.95; line-height: 1.6;">
                    ${roleInfo.description}
                </div>
            </div>

            <div style="margin-bottom: 15px;">
                <div style="font-size: 12px; margin-bottom: 8px; opacity: 0.9;"><strong>Animation Parameters</strong></div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 11px;">
                    <div>
                        <label style="display: block; opacity: 0.8; margin-bottom: 4px;">Speed:</label>
                        <input type="range" class="param-speed" min="0.5" max="3" step="0.1" value="1" 
                            style="width: 100%; cursor: pointer;">
                        <span class="speed-value" style="margin-left: 8px;">1.0x</span>
                    </div>
                    <div>
                        <label style="display: block; opacity: 0.8; margin-bottom: 4px;">Intensity:</label>
                        <input type="range" class="param-intensity" min="0.1" max="2" step="0.1" value="1" 
                            style="width: 100%; cursor: pointer;">
                        <span class="intensity-value" style="margin-left: 8px;">1.0x</span>
                    </div>
                </div>
            </div>

            <div style="font-size: 11px; opacity: 0.7; text-align: center; font-style: italic;">
                Parameters affect agent animations in real-time
            </div>
        `;

        // Setup parameter controls
        const speedSlider = namecard.querySelector('.param-speed');
        const intensitySlider = namecard.querySelector('.param-intensity');
        const speedValue = namecard.querySelector('.speed-value');
        const intensityValue = namecard.querySelector('.intensity-value');

        if (agentInstance && agentInstance.animationParams) {
            speedSlider.value = agentInstance.animationParams.speed || 1.0;
            intensitySlider.value = agentInstance.animationParams.intensity || 1.0;
        } else {
            // Initialize animation params if they don't exist
            if (agentInstance) {
                agentInstance.animationParams = { speed: 1.0, intensity: 1.0 };
            }
        }

        speedValue.textContent = parseFloat(speedSlider.value).toFixed(1) + 'x';
        intensityValue.textContent = parseFloat(intensitySlider.value).toFixed(1) + 'x';

        speedSlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            speedValue.textContent = value.toFixed(1) + 'x';
            if (agentInstance) {
                if (!agentInstance.animationParams) agentInstance.animationParams = {};
                agentInstance.animationParams.speed = value;
            }
        });

        intensitySlider.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            intensityValue.textContent = value.toFixed(1) + 'x';
            if (agentInstance) {
                if (!agentInstance.animationParams) agentInstance.animationParams = {};
                agentInstance.animationParams.intensity = value;
            }
        });

        // Close on click outside or Escape
        namecard.onclick = (e) => e.stopPropagation();

        this.container.appendChild(namecard);
        this.namecard = namecard;
        this.isVisible = true;

        // Don't auto-hide enhanced namecard
    }

    getRoleInfo(role) {
        const roleData = {
            'Researcher': {
                emoji: '🔬',
                description: 'Conducts research, analysis, and gathers information. Specializes in data collection and validation.'
            },
            'Coder': {
                emoji: '💻',
                description: 'Develops software, writes code, and implements features. Handles technical implementation and debugging.'
            },
            'Reviewer': {
                emoji: '👁️',
                description: 'Reviews code, ensures quality standards, and performs QA testing. Maintains code quality and best practices.'
            },
            'Artist': {
                emoji: '🎨',
                description: 'Creates visual designs, mockups, and artistic content. Handles UI/UX and creative assets.'
            },
            'Planner': {
                emoji: '📋',
                description: 'Plans projects, coordinates tasks, and manages timelines. Organizes workflow and strategy.'
            },
            'Tester': {
                emoji: '🧪',
                description: 'Tests software, finds bugs, and validates functionality. Ensures product quality and reliability.'
            }
        };
        return roleData[role] || {
            emoji: '👤',
            description: 'Team member contributing to the project.'
        };
    }
}
