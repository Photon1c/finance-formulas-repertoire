export class AgentViewer {
    constructor(container, officeScene, cameraController, namecard) {
        this.container = container;
        this.officeScene = officeScene;
        this.cameraController = cameraController;
        this.namecard = namecard;
        this.currentIndex = 0;
        this.isActive = false;
        this.agentData = [];
        this.taskManager = null; // Will be set by UIManager
        
        this.createUI();
        this.setupEventListeners();
        this.updateAgentData();
    }

    createUI() {
        // Action card (compact display)
        this.actionCard = document.createElement('div');
        this.actionCard.className = 'agent-action-card';
        this.actionCard.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, rgba(102, 126, 234, 0.98) 0%, rgba(118, 75, 162, 0.98) 100%);
            border: 2px solid white;
            border-radius: 10px;
            padding: 16px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.4);
            z-index: 1500;
            color: white;
            font-family: 'Courier New', monospace;
            min-width: 260px;
            max-width: 600px;
            min-height: 200px;
            max-height: 800px;
            width: 320px;
            height: auto;
            display: none;
            pointer-events: auto;
            backdrop-filter: blur(10px);
            resize: both;
            overflow: auto;
        `;
        
        this.actionCard.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
                <h3 class="viewer-title" style="margin: 0; font-size: 16px; text-transform: uppercase;">Agent Viewer</h3>
                <button class="close-viewer" style="
                    background: rgba(255,255,255,0.2);
                    border: none;
                    color: white;
                    border-radius: 50%;
                    width: 24px;
                    height: 24px;
                    cursor: pointer;
                    font-size: 16px;
                    line-height: 1;
                    transition: background 0.2s;
                ">×</button>
            </div>
            <div class="agent-info"></div>
            <div class="nav-controls" style="margin-top: 12px; display: flex; gap: 6px; justify-content: center;">
                <button class="prev-agent" style="
                    padding: 6px 12px;
                    background: rgba(255,255,255,0.2);
                    border: 1px solid white;
                    color: white;
                    border-radius: 6px;
                    cursor: pointer;
                    font-family: 'Courier New', monospace;
                    font-size: 11px;
                    transition: background 0.2s;
                ">◀</button>
                <span class="agent-counter" style="
                    padding: 6px 10px;
                    background: rgba(255,255,255,0.1);
                    border-radius: 6px;
                    font-size: 11px;
                ">1 / 6</span>
                <button class="next-agent" style="
                    padding: 6px 12px;
                    background: rgba(255,255,255,0.2);
                    border: 1px solid white;
                    color: white;
                    border-radius: 6px;
                    cursor: pointer;
                    font-family: 'Courier New', monospace;
                    font-size: 11px;
                    transition: background 0.2s;
                ">▶</button>
            </div>
        `;

        // Add resize handle after innerHTML is set
        // Position on left side (innermost) since card is on right side of screen
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'resize-handle';
        resizeHandle.style.cssText = `
            position: absolute;
            bottom: 0;
            left: 0;
            width: 20px;
            height: 20px;
            background: rgba(255,255,255,0.3);
            cursor: nesw-resize;
            border-radius: 0 0 0 10px;
            z-index: 1501;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
        `;
        resizeHandle.innerHTML = '⋱';
        
        let isResizing = false;
        let startX, startY, startWidth, startHeight, startRight;
        
        resizeHandle.addEventListener('mousedown', (e) => {
            isResizing = true;
            startX = e.clientX;
            startY = e.clientY;
            const computedStyle = document.defaultView.getComputedStyle(this.actionCard);
            startWidth = parseInt(computedStyle.width, 10);
            startHeight = parseInt(computedStyle.height, 10);
            startRight = parseFloat(computedStyle.right) || 20;
            e.preventDefault();
            e.stopPropagation();
        });
        
        const handleMouseMove = (e) => {
            if (!isResizing) return;
            
            // Resize from left edge - adjust width and maintain right edge position
            const deltaX = startX - e.clientX; // Positive when dragging left (making wider), negative when dragging right (making narrower)
            const deltaY = e.clientY - startY;
            
            const newWidth = Math.max(260, Math.min(600, startWidth + deltaX));
            const newHeight = Math.max(200, Math.min(800, startHeight + deltaY));
            
            // Adjust right position to keep right edge anchored as we resize from left
            const widthDiff = newWidth - startWidth;
            const newRight = startRight - widthDiff; // Decrease right when width increases, increase when width decreases
            
            this.actionCard.style.width = newWidth + 'px';
            this.actionCard.style.height = newHeight + 'px';
            this.actionCard.style.right = newRight + 'px';
        };
        
        const handleMouseUp = () => {
            isResizing = false;
        };
        
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        
        this.actionCard.appendChild(resizeHandle);
        
        // Add hover effects
        const closeBtn = this.actionCard.querySelector('.close-viewer');
        const prevBtn = this.actionCard.querySelector('.prev-agent');
        const nextBtn = this.actionCard.querySelector('.next-agent');
        
        closeBtn.onmouseenter = () => closeBtn.style.background = 'rgba(255,255,255,0.3)';
        closeBtn.onmouseleave = () => closeBtn.style.background = 'rgba(255,255,255,0.2)';
        prevBtn.onmouseenter = () => prevBtn.style.background = 'rgba(255,255,255,0.3)';
        prevBtn.onmouseleave = () => prevBtn.style.background = 'rgba(255,255,255,0.2)';
        nextBtn.onmouseenter = () => nextBtn.style.background = 'rgba(255,255,255,0.3)';
        nextBtn.onmouseleave = () => nextBtn.style.background = 'rgba(255,255,255,0.2)';

        // Close button handler
        this.actionCard.querySelector('.close-viewer').onclick = () => {
            this.stop();
        };

        // Navigation handlers
        this.actionCard.querySelector('.prev-agent').onclick = () => {
            this.previousAgent();
        };

        this.actionCard.querySelector('.next-agent').onclick = () => {
            this.nextAgent();
        };

        this.container.appendChild(this.actionCard);
    }

    setupEventListeners() {
        // Keyboard shortcuts: N for next, P for previous, Escape to close
        document.addEventListener('keydown', (e) => {
            if (!this.isActive) return;
            
            if (e.key === 'n' || e.key === 'N') {
                this.nextAgent();
                e.preventDefault();
            } else if (e.key === 'p' || e.key === 'P') {
                this.previousAgent();
                e.preventDefault();
            } else if (e.key === 'Escape') {
                this.stop();
            }
        });
    }

    updateAgentData() {
        if (!this.officeScene || !this.officeScene.agents) return;
        
        this.agentData = this.officeScene.agents.map((agent, index) => ({
            agent: agent,
            role: agent.role,
            id: agent.id,
            index: index
        }));
    }

    start(index = 0) {
        if (!this.agentData.length) {
            this.updateAgentData();
        }
        if (!this.agentData.length) return;

        this.isActive = true;
        this.currentIndex = Math.max(0, Math.min(index, this.agentData.length - 1));
        // Update title for viewer mode
        const title = this.actionCard.querySelector('.viewer-title');
        if (title) title.textContent = 'Agent Viewer';
        this.showAgent(this.currentIndex, true);
    }

    stop() {
        this.isActive = false;
        this.actionCard.style.display = 'none';
        if (this.namecard) {
            this.namecard.hide();
        }
    }

    nextAgent() {
        if (!this.isActive || !this.agentData.length) return;
        this.currentIndex = (this.currentIndex + 1) % this.agentData.length;
        this.showAgent(this.currentIndex);
    }

    previousAgent() {
        if (!this.isActive || !this.agentData.length) return;
        this.currentIndex = (this.currentIndex - 1 + this.agentData.length) % this.agentData.length;
        this.showAgent(this.currentIndex);
    }

    showAgent(index, showNavigation = true) {
        if (!this.agentData[index]) return;

        const agentData = this.agentData[index];
        const agent = agentData.agent;
        const roleInfo = this.getRoleInfo(agentData.role);

        // Get agent status and stats
        const status = this.getAgentStatus(agentData);
        const animationParams = agent.animationParams || { speed: 1.0, intensity: 1.0 };
        const assignedTasks = this.getAssignedTasks(agentData.role);

        // Update counter (only if navigation is shown)
        if (showNavigation) {
            this.actionCard.querySelector('.agent-counter').textContent = 
                `${index + 1} / ${this.agentData.length}`;
        }

        // Update agent info with richer data
        const agentInfo = this.actionCard.querySelector('.agent-info');
        agentInfo.innerHTML = `
            <div style="text-align: center; margin-bottom: 12px;">
                <div style="font-size: 40px; margin-bottom: 6px;">${roleInfo.emoji}</div>
                <h4 style="margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 1px;">
                    ${agentData.role}
                </h4>
                <div style="font-size: 10px; opacity: 0.7; margin-top: 2px;">ID: ${agentData.id}</div>
            </div>
            
            <!-- Status Indicator (moved up) -->
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; margin-top: -4px; padding: 8px; background: rgba(255,255,255,0.1); border-radius: 6px;">
                <div style="width: 10px; height: 10px; border-radius: 50%; background: ${status.color}; box-shadow: 0 0 8px ${status.color};"></div>
                <div style="font-size: 11px; flex: 1;">
                    <strong>${status.text}</strong>
                    <div style="font-size: 10px; opacity: 0.8; margin-top: 2px;">${status.detail}</div>
                </div>
            </div>

            <!-- Description -->
            <div style="background: rgba(255,255,255,0.1); padding: 10px; border-radius: 6px; margin-bottom: 10px;">
                <div style="font-size: 11px; opacity: 0.95; line-height: 1.5;">
                    ${roleInfo.description}
                </div>
            </div>

            <!-- Task Assignment -->
            ${assignedTasks.length > 0 ? `
            <div style="margin-bottom: 10px; padding: 8px; background: rgba(255,255,255,0.1); border-radius: 6px;">
                <div style="font-size: 10px; opacity: 0.9; margin-bottom: 4px;"><strong>Assigned Tasks:</strong> ${assignedTasks.length}</div>
                <div style="font-size: 9px; opacity: 0.7;">${assignedTasks.slice(0, 2).map(t => t.title).join(', ')}${assignedTasks.length > 2 ? '...' : ''}</div>
            </div>
            ` : ''}

            <!-- Animation Parameters -->
            <div style="margin-bottom: 10px; padding: 8px; background: rgba(255,255,255,0.1); border-radius: 6px;">
                <div style="font-size: 10px; opacity: 0.9; margin-bottom: 6px;"><strong>Animation:</strong></div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 9px;">
                    <div>
                        <div style="opacity: 0.8; margin-bottom: 2px;">Speed</div>
                        <input type="range" class="param-speed" min="0.5" max="3" step="0.1" value="${animationParams.speed}" 
                            style="width: 100%; cursor: pointer; height: 4px;">
                        <div style="text-align: center; margin-top: 2px; font-size: 8px;">${parseFloat(animationParams.speed).toFixed(1)}x</div>
                    </div>
                    <div>
                        <div style="opacity: 0.8; margin-bottom: 2px;">Intensity</div>
                        <input type="range" class="param-intensity" min="0.1" max="2" step="0.1" value="${animationParams.intensity}" 
                            style="width: 100%; cursor: pointer; height: 4px;">
                        <div style="text-align: center; margin-top: 2px; font-size: 8px;">${parseFloat(animationParams.intensity).toFixed(1)}x</div>
                    </div>
                </div>
            </div>

            ${showNavigation ? `
            <div style="font-size: 10px; opacity: 0.7; text-align: center; margin-top: 8px;">
                <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">N/P</kbd> to navigate
            </div>
            ` : ''}
        `;

        // Setup parameter controls
        const speedSlider = agentInfo.querySelector('.param-speed');
        const intensitySlider = agentInfo.querySelector('.param-intensity');

        if (speedSlider) {
            speedSlider.addEventListener('input', (e) => {
                const value = parseFloat(e.target.value);
                if (!agent.animationParams) agent.animationParams = {};
                agent.animationParams.speed = value;
                e.target.nextElementSibling.textContent = value.toFixed(1) + 'x';
            });
        }

        if (intensitySlider) {
            intensitySlider.addEventListener('input', (e) => {
                const value = parseFloat(e.target.value);
                if (!agent.animationParams) agent.animationParams = {};
                agent.animationParams.intensity = value;
                e.target.nextElementSibling.textContent = value.toFixed(1) + 'x';
            });
        }

        // Show/hide navigation controls
        const navControls = this.actionCard.querySelector('div[style*="margin-top: 15px"]');
        if (navControls) {
            navControls.style.display = showNavigation ? 'flex' : 'none';
        }

        // Show action card
        this.actionCard.style.display = 'block';

        // Jump camera to agent
        if (this.cameraController && agent.mesh) {
            this.cameraController.jumpToAgent(agent.mesh, agentData.role);
        }
    }

    showAgentByClick(agent) {
        // Find agent index
        this.updateAgentData();
        const agentIndex = this.agentData.findIndex(data => data.agent === agent);
        
        if (agentIndex !== -1) {
            this.isActive = true;
            this.currentIndex = agentIndex;
            // Show without navigation controls when clicked directly
            this.showAgent(agentIndex, false);
        }
    }

    getAgentStatus(agentData) {
        // Determine agent status based on tasks and activity
        const assignedTasks = this.getAssignedTasks(agentData.role);
        const activeTasks = assignedTasks.filter(t => t.status === 'in_progress');
        
        if (activeTasks.length > 0) {
            return {
                text: 'Active',
                detail: `${activeTasks.length} task${activeTasks.length > 1 ? 's' : ''} in progress`,
                color: '#00ff00'
            };
        } else if (assignedTasks.length > 0) {
            return {
                text: 'Assigned',
                detail: `${assignedTasks.length} task${assignedTasks.length > 1 ? 's' : ''} pending`,
                color: '#ffd700'
            };
        } else {
            return {
                text: 'Available',
                detail: 'No tasks assigned',
                color: '#90ee90'
            };
        }
    }

    getAssignedTasks(role) {
        // Get tasks assigned to this agent role
        if (!this.officeScene || !this.officeScene.taskManager) return [];
        
        // Try to access task manager through office scene or directly
        let taskManager = null;
        if (this.officeScene.taskManager) {
            taskManager = this.officeScene.taskManager;
        } else if (window.app && window.app.uiManager && window.app.uiManager.taskUI) {
            taskManager = window.app.uiManager.taskUI.taskManager;
        }
        
        if (!taskManager) return [];
        
        return taskManager.getTasksByAgent(role);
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

    toggle() {
        if (this.isActive) {
            this.stop();
        } else {
            this.start();
        }
    }
}
