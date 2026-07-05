export class WorkflowEditor {
    constructor(container, taskManager, officeScene) {
        this.container = container;
        this.taskManager = taskManager;
        this.officeScene = officeScene; // Access to agents for dropdowns
        this.isVisible = false;

        // Data model
        this.nodes = [];
        this.connections = [];
        this.nodeCounter = 1;

        // UI State
        this.scale = 1;
        this.panX = 0;
        this.panY = 0;
        this.isDraggingCanvas = false;
        this.selectedNode = null;
        this.draggedNode = null;
        this.dragOffset = { x: 0, y: 0 };
        this.isLinking = false;
        this.linkingSource = null;

        this.createUI();
        this.setupEventListeners();
    }

    createUI() {
        // Main Panel (Slide-in from left)
        this.panel = document.createElement('div');
        this.panel.className = 'workflow-panel';
        this.panel.style.cssText = `
            position: fixed;
            left: -800px;
            top: 0;
            width: 800px;
            height: 100vh;
            background: rgba(30, 30, 40, 0.95);
            backdrop-filter: blur(15px);
            box-shadow: 4px 0 20px rgba(0,0,0,0.5);
            transition: left 0.3s cubic-bezier(0.4, 0.0, 0.2, 1);
            z-index: 2000;
            display: flex;
            flex-direction: column;
            color: white;
            font-family: 'Inter', system-ui, sans-serif;
            border-right: 1px solid rgba(255,255,255,0.1);
        `;

        // 1. Header
        const header = document.createElement('div');
        header.style.cssText = `
            padding: 20px;
            background: rgba(255,255,255,0.05);
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        `;

        const title = document.createElement('h2');
        title.innerHTML = '⚡ Workflow Studio';
        title.style.margin = '0';
        title.style.fontSize = '18px';
        title.style.background = 'linear-gradient(90deg, #667eea, #764ba2)';
        title.style.webkitBackgroundClip = 'text';
        title.style.webkitTextFillColor = 'transparent';
        title.style.fontWeight = '800';

        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = '×';
        closeBtn.style.cssText = `
            background: none; border: none; color: rgba(255,255,255,0.6);
            font-size: 28px; cursor: pointer; transition: color 0.2s;
        `;
        closeBtn.onclick = () => this.toggle();
        closeBtn.onmouseenter = () => closeBtn.style.color = '#fff';
        closeBtn.onmouseleave = () => closeBtn.style.color = 'rgba(255,255,255,0.6)';

        header.appendChild(title);
        header.appendChild(closeBtn);
        this.panel.appendChild(header);

        // 2. Toolbar
        const toolbar = document.createElement('div');
        toolbar.style.cssText = `
            padding: 15px;
            display: flex;
            gap: 10px;
            background: rgba(0,0,0,0.2);
            border-bottom: 1px solid rgba(255,255,255,0.05);
        `;

        const addAgentBtn = this.createButton('👤 Add Agent', '#48bb78');
        addAgentBtn.onclick = () => this.addNode('agent');

        const addTaskBtn = this.createButton('📋 Add Task', '#667eea');
        addTaskBtn.onclick = () => this.addNode('task');

        const clearBtn = this.createButton('🗑️ Clear', '#fc8181');
        clearBtn.onclick = () => {
            if (confirm('Clear all nodes?')) {
                this.nodes = [];
                this.connections = [];
                this.renderCanvas();
            }
        };

        toolbar.appendChild(addAgentBtn);
        toolbar.appendChild(addTaskBtn);
        toolbar.appendChild(clearBtn);
        this.panel.appendChild(toolbar);

        // 3. Canvas Container (The Editor Workspace)
        this.canvasWrapper = document.createElement('div');
        this.canvasWrapper.style.cssText = `
            flex: 1;
            position: relative;
            overflow: hidden;
            background: 
                radial-gradient(circle at 10px 10px, rgba(255,255,255,0.05) 2px, transparent 0),
                linear-gradient(to bottom, #1a1a2e, #16213e);
            background-size: 30px 30px, 100% 100%;
            cursor: grab;
        `;

        // The movable "Camera" inside wrapper
        this.canvas = document.createElement('div');
        this.canvas.style.cssText = `
            position: absolute;
            top: 0; left: 0; width: 3000px; height: 3000px;
            transform-origin: 0 0;
            transition: transform 0.1s;
        `;

        // SVG Layer for Connections (Lines) - z-index 0
        this.svgLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svgLayer.style.cssText = `
            position: absolute; top: 0; left: 0; width: 100%; height: 100%;
            z-index: 0; pointer-events: none;
        `;
        // Define marker
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
        marker.setAttribute('id', 'arrowhead');
        marker.setAttribute('markerWidth', '10');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('refX', '10'); // Tip of arrow
        marker.setAttribute('refY', '3.5');
        marker.setAttribute('orient', 'auto');
        marker.innerHTML = '<polygon points="0 0, 10 3.5, 0 7" fill="#a0aec0" />';
        defs.appendChild(marker);
        this.svgLayer.appendChild(defs);

        this.canvas.appendChild(this.svgLayer);

        // HTML Layer for Nodes - z-index 1
        this.nodesLayer = document.createElement('div');
        this.nodesLayer.style.cssText = `position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1;`;
        this.canvas.appendChild(this.nodesLayer);

        this.canvasWrapper.appendChild(this.canvas);
        this.panel.appendChild(this.canvasWrapper);
        this.container.appendChild(this.panel);

        // Initial Load
        this.loadInitialData();
        this.renderCanvas();
    }

    createButton(text, color) {
        const btn = document.createElement('button');
        btn.textContent = text;
        btn.style.cssText = `
            padding: 8px 16px;
            background: rgba(255,255,255,0.1);
            border: 1px solid ${color};
            color: ${color};
            border-radius: 6px;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s;
        `;
        btn.onmouseenter = () => {
            btn.style.background = color;
            btn.style.color = 'white';
        };
        btn.onmouseleave = () => {
            btn.style.background = 'rgba(255,255,255,0.1)';
            btn.style.color = color;
        };
        return btn;
    }

    setupEventListeners() {
        // Canvas Paning
        this.canvasWrapper.addEventListener('mousedown', (e) => {
            if (e.target === this.canvasWrapper || e.target === this.nodesLayer || e.target === this.canvas) {
                this.isDraggingCanvas = true;
                this.lastPanX = e.clientX;
                this.lastPanY = e.clientY;
                this.canvasWrapper.style.cursor = 'grabbing';
            }
        });

        window.addEventListener('mousemove', (e) => {
            if (this.isDraggingCanvas) {
                const dx = e.clientX - this.lastPanX;
                const dy = e.clientY - this.lastPanY;
                this.panX += dx;
                this.panY += dy;
                this.lastPanX = e.clientX;
                this.lastPanY = e.clientY;
                this.updateTransform();
            }

            if (this.draggedNode) {
                // Move Node
                const scale = 1; // Assuming scale 1 for now, if zoom implemented use this.scale
                this.draggedNode.x += e.movementX / scale;
                this.draggedNode.y += e.movementY / scale;
                this.renderCanvas(); // Re-render to update positions and lines
            }
        });

        window.addEventListener('mouseup', () => {
            this.isDraggingCanvas = false;
            this.draggedNode = null;
            this.canvasWrapper.style.cursor = 'grab';
        });
    }

    updateTransform() {
        this.canvas.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.scale})`;
    }

    toggle() {
        this.isVisible = !this.isVisible;
        this.panel.style.left = this.isVisible ? '0' : '-800px';
    }

    addNode(type) {
        const id = this.nodeCounter++;
        const node = {
            id: id,
            type: type,
            title: type === 'agent' ? 'New Agent' : 'New Task',
            x: 200 + this.nodes.length * 20 - this.panX,
            y: 200 + this.nodes.length * 20 - this.panY,
            color: type === 'agent' ? '#68d391' : '#63b3ed',
            data: {}
        };
        this.nodes.push(node);
        this.renderCanvas();
    }

    renderCanvas() {
        // Clear layers
        this.nodesLayer.innerHTML = '';
        // Clear SVG (keep defs)
        while (this.svgLayer.lastChild && this.svgLayer.lastChild.tagName !== 'defs') {
            this.svgLayer.removeChild(this.svgLayer.lastChild);
        }

        // Draw Connections
        this.connections.forEach(conn => {
            const fromNode = this.nodes.find(n => n.id === conn.from);
            const toNode = this.nodes.find(n => n.id === conn.to);
            if (fromNode && toNode) {
                this.drawConnection(fromNode, toNode);
            }
        });

        // Draw Nodes
        this.nodes.forEach(node => {
            const el = document.createElement('div');
            el.className = 'workflow-node';

            // Style based on type
            const isAgent = node.type === 'agent';
            const baseColor = node.type === 'agent' ? 'rgba(72, 187, 120, 0.2)' : 'rgba(66, 153, 225, 0.2)';
            const borderColor = node.type === 'agent' ? '#48bb78' : '#63b3ed';

            el.style.cssText = `
                position: absolute;
                left: ${node.x}px;
                top: ${node.y}px;
                width: ${isAgent ? '160px' : '200px'};
                min-height: ${isAgent ? '60px' : '100px'};
                background: ${baseColor};
                backdrop-filter: blur(10px);
                border: 2px solid ${borderColor};
                border-radius: ${isAgent ? '30px' : '12px'};
                color: white;
                padding: 10px;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 5px;
                box-shadow: 0 4px 15px rgba(0,0,0,0.2);
                cursor: grab;
                transition: box-shadow 0.2s, transform 0.2s;
            `;

            // Content
            const icon = document.createElement('div');
            icon.textContent = isAgent ? '👤' : '📋';
            icon.style.fontSize = '20px';
            el.appendChild(icon);

            // Title input
            const titleInput = document.createElement('input');
            titleInput.value = node.title;
            titleInput.style.cssText = `
                background: transparent; border: none; color: white;
                text-align: center; font-weight: bold; width: 100%;
                font-family: inherit; font-size: 14px;
            `;
            titleInput.onchange = (e) => { node.title = e.target.value; };
            // Prevent dragging when editing text
            titleInput.onmousedown = (e) => e.stopPropagation();
            el.appendChild(titleInput);

            if (!isAgent) {
                // Status Dropdown for Tasks
                const select = document.createElement('select');
                ['Pending', 'In Progress', 'Done'].forEach(status => {
                    const opt = document.createElement('option');
                    opt.value = status;
                    opt.textContent = status;
                    select.appendChild(opt);
                });
                select.value = node.data.status || 'Pending';
                select.style.cssText = `
                    background: rgba(0,0,0,0.3); color: #ccc; border: 1px solid rgba(255,255,255,0.2);
                    border-radius: 4px; padding: 2px 5px; font-size: 11px; width: 100%; margin-top: 5px;
                `;
                select.onmousedown = (e) => e.stopPropagation();
                el.appendChild(select);

                // Magnifying Glass for Deep Stats
                const statsBtn = document.createElement('button');
                statsBtn.textContent = '🔍';
                statsBtn.title = 'View Deep Stats';
                statsBtn.style.cssText = `
                    position: absolute;
                    top: 5px; right: 5px;
                    background: transparent; border: none;
                    color: rgba(255,255,255,0.7);
                    font-size: 14px; cursor: pointer;
                    padding: 0; line-height: 1;
                    transition: transform 0.2s, color 0.2s;
                `;
                statsBtn.onmouseenter = () => {
                    statsBtn.style.transform = 'scale(1.2)';
                    statsBtn.style.color = '#fff';
                };
                statsBtn.onmouseleave = () => {
                    statsBtn.style.transform = 'scale(1)';
                    statsBtn.style.color = 'rgba(255,255,255,0.7)';
                };
                statsBtn.onclick = (e) => {
                    e.stopPropagation();
                    this.showStats(node);
                };
                // Make sure mouse down doesn't start dragging node
                statsBtn.onmousedown = (e) => e.stopPropagation();

                el.appendChild(statsBtn);
            }

            // Drag Handles
            el.onmousedown = (e) => {
                if (e.button !== 0) return; // Left click only for drag
                e.stopPropagation();
                this.draggedNode = node;
                this.selectedNode = node;
                this.renderCanvas(); // Highlight selected
            };

            // Link Handles (Connector dots)
            const connector = document.createElement('div');
            connector.style.cssText = `
                position: absolute; right: -6px; top: 50%; transform: translateY(-50%);
                width: 12px; height: 12px;
                background: ${borderColor}; border-radius: 50%;
                cursor: crosshair; box-shadow: 0 0 5px ${borderColor};
            `;
            // Drag link logic could be added here
            connector.onmousedown = (e) => {
                e.stopPropagation();
                // Start linking logic (simple version: Shift+Click nodes to connect?)
                // Or proper link dragging.
                // For now, let's just make it visually distinct.
                alert('Connection system currently requires holding Shift + Click on two nodes sequentially.');
            };
            el.appendChild(connector);


            // Selection Highlight
            if (this.selectedNode === node) {
                el.style.boxShadow = `0 0 0 2px white, 0 4px 15px rgba(0,0,0,0.5)`;
                el.style.zIndex = 10;
            }

            this.nodesLayer.appendChild(el);
        });
    }

    createStatsPanel() {
        this.statsOverlay = document.createElement('div');
        this.statsOverlay.style.cssText = `
            position: absolute;
            top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.5);
            backdrop-filter: blur(5px);
            z-index: 3000;
            display: none;
            justify-content: center;
            align-items: center;
        `;

        this.statsModal = document.createElement('div');
        this.statsModal.style.cssText = `
            width: 400px;
            background: linear-gradient(135deg, #2d3748, #1a202c);
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 12px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
            padding: 20px;
            color: white;
            position: relative;
            transform: scale(0.9);
            opacity: 0;
            transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        `;

        this.statsContent = document.createElement('div');
        this.statsModal.appendChild(this.statsContent);

        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = '×';
        closeBtn.style.cssText = `
            position: absolute; top: 10px; right: 15px;
            background: none; border: none; color: rgba(255,255,255,0.6);
            font-size: 24px; cursor: pointer;
        `;
        closeBtn.onclick = () => this.hideStats();
        this.statsModal.appendChild(closeBtn);

        this.statsOverlay.appendChild(this.statsModal);
        this.panel.appendChild(this.statsOverlay);

        // Close on overlay click
        this.statsOverlay.onclick = (e) => {
            if (e.target === this.statsOverlay) this.hideStats();
        };
    }

    showStats(node) {
        if (!this.statsOverlay) {
            this.createStatsPanel();
        }

        const task = this.taskManager?.tasks.find(t => `task_${t.id}` === node.id);
        const title = node.title;
        const status = node.data.status || 'Unknown';
        const assigned = task ? task.assignedTo : 'Unassigned';

        // Mock Deep Stats Generation
        const efficiency = Math.floor(Math.random() * 30) + 70;
        const timeSpent = Math.floor(Math.random() * 120) + 15;
        const complexity = Math.floor(Math.random() * 10);

        this.statsContent.innerHTML = `
            <div style="font-size: 18px; font-weight: 800; margin-bottom: 5px; color: #63b3ed;">${title}</div>
            <div style="font-size: 12px; opacity: 0.7; margin-bottom: 20px;">TASK ANALYTICS</div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px;">
                <div style="background: rgba(255,255,255,0.05); padding: 10px; border-radius: 8px;">
                    <div style="font-size: 11px; opacity: 0.6; text-transform: uppercase;">Current Status</div>
                    <div style="font-size: 16px; font-weight: bold; color: ${status === 'Done' ? '#48bb78' : '#ecc94b'}">${status}</div>
                </div>
                <div style="background: rgba(255,255,255,0.05); padding: 10px; border-radius: 8px;">
                    <div style="font-size: 11px; opacity: 0.6; text-transform: uppercase;">Assigned To</div>
                    <div style="font-size: 16px; font-weight: bold;">${assigned}</div>
                </div>
            </div>

            <div style="margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                    <span style="font-size: 13px;">Efficiency Rating</span>
                    <span style="font-size: 13px; font-weight: bold; color: #68d391;">${efficiency}%</span>
                </div>
                <div style="height: 6px; background: rgba(255,255,255,0.1); border-radius: 3px; overflow: hidden;">
                    <div style="width: ${efficiency}%; height: 100%; background: linear-gradient(90deg, #48bb78, #38a169);"></div>
                </div>
            </div>

            <div style="display: flex; justify-content: space-between; font-size: 13px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 15px;">
                <div>
                    <div style="opacity: 0.6; margin-bottom: 2px;">Est. Time</div>
                    <div style="font-weight: bold;">${timeSpent} mins</div>
                </div>
                <div>
                    <div style="opacity: 0.6; margin-bottom: 2px;">Complexity</div>
                    <div style="font-weight: bold;">${'★'.repeat(complexity)}${'☆'.repeat(10 - complexity)}</div>
                </div>
                <div>
                    <div style="opacity: 0.6; margin-bottom: 2px;">Priority</div>
                    <div style="font-weight: bold; color: #fc8181;">High</div>
                </div>
            </div>
        `;

        this.statsOverlay.style.display = 'flex';
        // Small delay for transition
        requestAnimationFrame(() => {
            this.statsModal.style.transform = 'scale(1)';
            this.statsModal.style.opacity = '1';
        });
    }

    hideStats() {
        if (!this.statsOverlay) return;

        this.statsModal.style.transform = 'scale(0.9)';
        this.statsModal.style.opacity = '0';

        setTimeout(() => {
            this.statsOverlay.style.display = 'none';
        }, 300);
    }

    drawConnection(nodeA, nodeB) {
        // Calculate centers
        const aW = nodeA.type === 'agent' ? 160 : 200;
        const aH = nodeA.type === 'agent' ? 60 : 100;
        const bW = nodeB.type === 'agent' ? 160 : 200;
        const bH = nodeB.type === 'agent' ? 60 : 100;

        const x1 = nodeA.x + aW; // Right side
        const y1 = nodeA.y + aH / 2;
        const x2 = nodeB.x;      // Left side
        const y2 = nodeB.y + bH / 2;

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        // Cubic Bezier
        const cp1x = x1 + 50;
        const cp1y = y1;
        const cp2x = x2 - 50;
        const cp2y = y2;

        path.setAttribute('d', `M ${x1} ${y1} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${x2} ${y2}`);
        path.setAttribute('stroke', '#a0aec0');
        path.setAttribute('stroke-width', '2');
        path.setAttribute('fill', 'none');
        path.setAttribute('marker-end', 'url(#arrowhead)');

        this.svgLayer.appendChild(path);
    }

    loadInitialData() {
        // Demo data if empty
        if (this.nodes.length === 0) {
            this.nodes = [
                { id: 1, type: 'agent', title: 'Manager', x: 50, y: 150, data: {} },
                { id: 2, type: 'task', title: 'Review Report', x: 350, y: 150, data: { status: 'In Progress' } }
            ];
            this.connections = [
                { from: 1, to: 2 }
            ];
            this.nodeCounter = 3;
        }

        // Try to load from TaskManager
        if (this.taskManager && this.taskManager.tasks.length > 0) {
            this.nodes = [];
            this.connections = [];
            // Convert tasks to nodes... (Simplified for now)
            const agentMap = new Map();
            let y = 50;

            // Agents
            this.officeScene?.agents?.forEach((agent, i) => {
                this.nodes.push({
                    id: `agent_${agent.id}`,
                    type: 'agent',
                    title: agent.role,
                    x: 50,
                    y: 50 + i * 120,
                    data: {}
                });
            });

            // Tasks
            this.taskManager.tasks.forEach((task, i) => {
                this.nodes.push({
                    id: `task_${task.id}`,
                    type: 'task',
                    title: task.title,
                    x: 400,
                    y: 50 + i * 150,
                    data: { status: task.status }
                });

                // Connection
                if (task.assignedTo) {
                    // Find agent node
                    const agentNode = this.nodes.find(n => n.title === task.assignedTo);
                    if (agentNode) {
                        this.connections.push({ from: agentNode.id, to: `task_${task.id}` });
                    }
                }
            });
        }
    }
}
