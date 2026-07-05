import { TaskManager } from './TaskManager.js';

export class TaskUI {
    constructor(container) {
        this.container = container;
        this.taskManager = new TaskManager();
        this.isVisible = false;
        this.createUI();
        this.setupEventListeners();

        // Subscribe to task updates
        this.taskManager.subscribe((event, data) => this.onTaskUpdate(event, data));
    }

    createUI() {
        // Main task panel
        this.panel = document.createElement('div');
        this.panel.className = 'task-panel';
        this.panel.style.cssText = `
            position: fixed;
            right: ${this.isVisible ? '0' : '-400px'};
            top: 0;
            width: 380px;
            height: 100vh;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            box-shadow: -2px 0 10px rgba(0,0,0,0.3);
            transition: right 0.3s ease;
            z-index: 1000;
            color: white;
            overflow-y: auto;
            font-family: 'Courier New', monospace;
        `;

        // Header
        const header = document.createElement('div');
        header.style.cssText = `
            padding: 20px;
            background: rgba(0,0,0,0.2);
            display: flex;
            justify-content: space-between;
            align-items: center;
        `;

        const title = document.createElement('h2');
        title.textContent = 'Task Management';
        title.style.margin = '0';

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '×';
        closeBtn.style.cssText = `
            background: none;
            border: none;
            color: white;
            font-size: 32px;
            cursor: pointer;
            padding: 0;
            width: 32px;
            height: 32px;
            line-height: 1;
        `;
        closeBtn.onclick = () => this.toggle();

        header.appendChild(title);
        header.appendChild(closeBtn);
        this.panel.appendChild(header);

        // Stats section
        this.statsSection = document.createElement('div');
        this.statsSection.style.cssText = `
            padding: 20px;
            background: rgba(255,255,255,0.1);
            margin: 10px;
            border-radius: 8px;
        `;
        this.updateStats();
        this.panel.appendChild(this.statsSection);

        // Button container
        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = `
            margin: 10px 20px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        `;

        // Add task button
        const addTaskBtn = document.createElement('button');
        addTaskBtn.textContent = '+ New Task';
        addTaskBtn.style.cssText = `
            padding: 12px;
            background: rgba(255,255,255,0.2);
            border: 2px solid white;
            color: white;
            border-radius: 6px;
            cursor: pointer;
            font-family: 'Courier New', monospace;
            font-size: 14px;
            transition: all 0.2s;
        `;
        addTaskBtn.onmouseenter = () => {
            addTaskBtn.style.background = 'rgba(255,255,255,0.3)';
        };
        addTaskBtn.onmouseleave = () => {
            addTaskBtn.style.background = 'rgba(255,255,255,0.2)';
        };
        addTaskBtn.onclick = () => this.showAddTaskForm();
        buttonContainer.appendChild(addTaskBtn);

        // JSON import/export buttons
        const jsonButtons = document.createElement('div');
        jsonButtons.style.cssText = `
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
        `;

        const importBtn = document.createElement('button');
        importBtn.textContent = '📥 Import JSON';
        importBtn.style.cssText = `
            padding: 10px;
            background: rgba(255,255,255,0.15);
            border: 1px solid white;
            color: white;
            border-radius: 6px;
            cursor: pointer;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            transition: all 0.2s;
        `;
        importBtn.onclick = () => this.importFromFile();
        jsonButtons.appendChild(importBtn);

        const exportBtn = document.createElement('button');
        exportBtn.textContent = '📤 Export JSON';
        exportBtn.style.cssText = `
            padding: 10px;
            background: rgba(255,255,255,0.15);
            border: 1px solid white;
            color: white;
            border-radius: 6px;
            cursor: pointer;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            transition: all 0.2s;
        `;
        exportBtn.onclick = () => this.taskManager.downloadJSON();
        jsonButtons.appendChild(exportBtn);

        buttonContainer.appendChild(jsonButtons);
        this.panel.appendChild(buttonContainer);

        // Task list
        this.taskList = document.createElement('div');
        this.taskList.style.cssText = `
            padding: 10px 20px;
        `;
        this.panel.appendChild(this.taskList);

        this.container.appendChild(this.panel);

        // Toggle button (floating button to open panel)
        this.toggleBtn = document.createElement('button');
        this.toggleBtn.textContent = '📋 Tasks';
        this.toggleBtn.style.cssText = `
            position: fixed;
            right: 20px;
            bottom: 20px;
            padding: 12px 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border: none;
            border-radius: 25px;
            color: white;
            cursor: pointer;
            font-family: 'Courier New', monospace;
            font-size: 14px;
            box-shadow: 0 4px 6px rgba(0,0,0,0.3);
            z-index: 999;
            transition: transform 0.2s;
        `;
        this.toggleBtn.onmouseenter = () => {
            this.toggleBtn.style.transform = 'scale(1.05)';
        };
        this.toggleBtn.onmouseleave = () => {
            this.toggleBtn.style.transform = 'scale(1)';
        };
        this.toggleBtn.onclick = () => this.toggle();
        this.container.appendChild(this.toggleBtn);

        // Add some sample tasks
        this.taskManager.addTask({
            title: 'Implement API integration',
            description: 'Connect frontend to backend API',
            status: 'in_progress',
            assignedTo: 'Coder',
            priority: 'high'
        });

        this.taskManager.addTask({
            title: 'Review code quality',
            description: 'Check code standards and best practices',
            status: 'pending',
            assignedTo: 'Reviewer',
            priority: 'medium'
        });

        this.taskManager.addTask({
            title: 'Design user interface',
            description: 'Create mockups and wireframes',
            status: 'pending',
            assignedTo: 'Artist',
            priority: 'medium'
        });

        this.renderTasks();
    }

    setupEventListeners() {
        // Keyboard shortcut: T for tasks
        document.addEventListener('keydown', (e) => {
            if (e.key === 't' || e.key === 'T') {
                if (!e.target.matches('input, textarea')) {
                    this.toggle();
                }
            }
        });
    }

    toggle() {
        this.isVisible = !this.isVisible;
        this.panel.style.right = this.isVisible ? '0' : '-400px';
    }

    updateStats() {
        const stats = this.taskManager.getStats();
        this.statsSection.innerHTML = `
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <div><strong>Total:</strong> ${stats.total}</div>
                <div><strong>Pending:</strong> ${stats.pending}</div>
                <div><strong>In Progress:</strong> ${stats.in_progress}</div>
                <div><strong>Completed:</strong> ${stats.completed}</div>
            </div>
        `;
    }

    renderTasks() {
        this.taskList.innerHTML = '';

        const tasksByStatus = {
            'in_progress': [],
            'pending': [],
            'completed': [],
            'blocked': []
        };

        this.taskManager.tasks.forEach(task => {
            tasksByStatus[task.status].push(task);
        });

        Object.entries(tasksByStatus).forEach(([status, tasks]) => {
            if (tasks.length === 0) return;

            const statusSection = document.createElement('div');
            statusSection.style.cssText = `
                margin-bottom: 20px;
            `;

            const statusHeader = document.createElement('h3');
            statusHeader.textContent = status.replace('_', ' ').toUpperCase();
            statusHeader.style.cssText = `
                font-size: 14px;
                text-transform: capitalize;
                margin: 10px 0;
                opacity: 0.8;
            `;
            statusSection.appendChild(statusHeader);

            tasks.forEach(task => {
                const taskCard = this.createTaskCard(task);
                statusSection.appendChild(taskCard);
            });

            this.taskList.appendChild(statusSection);
        });
    }

    createTaskCard(task) {
        const card = document.createElement('div');
        card.style.cssText = `
            background: rgba(255,255,255,0.15);
            border-radius: 8px;
            padding: 12px;
            margin-bottom: 10px;
            cursor: pointer;
            transition: all 0.2s;
            border-left: 4px solid ${this.getPriorityColor(task.priority)};
            position: relative;
        `;

        card.onmouseenter = () => {
            card.style.background = 'rgba(255,255,255,0.25)';
        };
        card.onmouseleave = () => {
            card.style.background = 'rgba(255,255,255,0.15)';
        };

        // Build custom attributes display
        const customAttrs = [];
        if (task.duration) {
            customAttrs.push(`⏱️ ${task.duration}h`);
        }
        if (task.taskType) {
            const typeEmoji = {
                'administrative': '📋',
                'experimental': '🔬',
                'pecuniary': '💰',
                'debugging': '🐛',
                'development': '💻',
                'design': '🎨',
                'research': '🔍'
            };
            const emoji = typeEmoji[task.taskType.toLowerCase()] || '📝';
            customAttrs.push(`${emoji} ${task.taskType}`);
        }

        card.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px;">
                <strong style="font-size: 14px; padding-right: 40px;">${task.title}</strong>
                <div style="position: absolute; top: 12px; right: 12px; display: flex; gap: 5px;">
                    <button class="view-stats" title="View Deep Stats" style="
                        background: transparent;
                        border: none;
                        color: rgba(255,255,255,0.7);
                        cursor: pointer;
                        padding: 0;
                        font-size: 14px;
                        transition: transform 0.2s;
                    ">🔍</button>
                    <button class="delete-task" data-id="${task.id}" style="
                        background: rgba(255,0,0,0.5);
                        border: none;
                        color: white;
                        border-radius: 4px;
                        cursor: pointer;
                        padding: 2px 6px;
                        font-size: 12px;
                    ">×</button>
                </div>
            </div>
            <div style="font-size: 12px; opacity: 0.9; margin-bottom: 8px;">${task.description}</div>
            <div style="display: flex; flex-wrap: wrap; gap: 8px; font-size: 11px; opacity: 0.8;">
                ${task.assignedTo ? `<span>👤 ${task.assignedTo}</span>` : ''}
                <span>📌 ${task.priority}</span>
                ${customAttrs.map(attr => `<span>${attr}</span>`).join('')}
            </div>
        `;

        // Delete button handler
        const deleteBtn = card.querySelector('.delete-task');
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm('Delete this task?')) {
                this.taskManager.deleteTask(task.id);
            }
        };

        // Stats button handler
        const statsBtn = card.querySelector('.view-stats');
        statsBtn.onmouseenter = () => statsBtn.style.transform = 'scale(1.2)';
        statsBtn.onmouseleave = () => statsBtn.style.transform = 'scale(1)';
        statsBtn.onclick = (e) => {
            e.stopPropagation();
            this.showStats(task);
        };

        // Click to edit (simple version)
        card.onclick = () => {
            this.showEditTaskForm(task);
        };

        return card;
    }

    getPriorityColor(priority) {
        const colors = {
            'urgent': '#ff0000',
            'high': '#ff6347',
            'medium': '#ffd700',
            'low': '#90ee90'
        };
        return colors[priority] || '#ffffff';
    }

    showAddTaskForm() {
        this.showTaskForm(null);
    }

    showEditTaskForm(task) {
        this.showTaskForm(task);
    }

    showTaskForm(task = null) {
        // Remove existing form if any
        const existingForm = document.getElementById('task-form-modal');
        if (existingForm) {
            existingForm.remove();
        }

        const isEdit = task !== null;
        const modal = document.createElement('div');
        modal.id = 'task-form-modal';
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.7);
            z-index: 2000;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        const form = document.createElement('div');
        form.style.cssText = `
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 24px;
            border-radius: 12px;
            width: 90%;
            max-width: 500px;
            color: white;
            font-family: 'Courier New', monospace;
            max-height: 90vh;
            overflow-y: auto;
        `;

        form.innerHTML = `
            <h2 style="margin: 0 0 20px 0;">${isEdit ? 'Edit Task' : 'New Task'}</h2>
            <form id="task-form">
                <div style="margin-bottom: 15px;">
                    <label style="display: block; margin-bottom: 5px; font-size: 13px;">Title *</label>
                    <input type="text" name="title" value="${task?.title || ''}" required
                        style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                </div>
                <div style="margin-bottom: 15px;">
                    <label style="display: block; margin-bottom: 5px; font-size: 13px;">Description</label>
                    <textarea name="description" rows="3"
                        style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace; resize: vertical;">${task?.description || ''}</textarea>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
                    <div>
                        <label style="display: block; margin-bottom: 5px; font-size: 13px;">Status</label>
                        <select name="status" style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                            <option value="pending" ${task?.status === 'pending' ? 'selected' : ''}>Pending</option>
                            <option value="in_progress" ${task?.status === 'in_progress' ? 'selected' : ''}>In Progress</option>
                            <option value="completed" ${task?.status === 'completed' ? 'selected' : ''}>Completed</option>
                            <option value="blocked" ${task?.status === 'blocked' ? 'selected' : ''}>Blocked</option>
                        </select>
                    </div>
                    <div>
                        <label style="display: block; margin-bottom: 5px; font-size: 13px;">Priority</label>
                        <select name="priority" style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                            <option value="low" ${task?.priority === 'low' ? 'selected' : ''}>Low</option>
                            <option value="medium" ${task?.priority === 'medium' ? 'selected' : ''}>Medium</option>
                            <option value="high" ${task?.priority === 'high' ? 'selected' : ''}>High</option>
                            <option value="urgent" ${task?.priority === 'urgent' ? 'selected' : ''}>Urgent</option>
                        </select>
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
                    <div>
                        <label style="display: block; margin-bottom: 5px; font-size: 13px;">Duration (hours)</label>
                        <input type="number" name="duration" value="${task?.duration || ''}" min="0" step="0.5"
                            placeholder="e.g., 2"
                            style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                    </div>
                    <div>
                        <label style="display: block; margin-bottom: 5px; font-size: 13px;">Task Type</label>
                        <select name="taskType" style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                            <option value="">None</option>
                            <option value="administrative" ${task?.taskType === 'administrative' ? 'selected' : ''}>📋 Administrative</option>
                            <option value="experimental" ${task?.taskType === 'experimental' ? 'selected' : ''}>🔬 Experimental</option>
                            <option value="pecuniary" ${task?.taskType === 'pecuniary' ? 'selected' : ''}>💰 Pecuniary</option>
                            <option value="debugging" ${task?.taskType === 'debugging' ? 'selected' : ''}>🐛 Debugging</option>
                            <option value="development" ${task?.taskType === 'development' ? 'selected' : ''}>💻 Development</option>
                            <option value="design" ${task?.taskType === 'design' ? 'selected' : ''}>🎨 Design</option>
                            <option value="research" ${task?.taskType === 'research' ? 'selected' : ''}>🔍 Research</option>
                        </select>
                    </div>
                </div>
                <div style="margin-bottom: 15px;">
                    <label style="display: block; margin-bottom: 5px; font-size: 13px;">Assigned To</label>
                    <select name="assignedTo" style="width: 100%; padding: 8px; border-radius: 6px; border: none; font-family: 'Courier New', monospace;">
                        <option value="">Unassigned</option>
                        <option value="Researcher" ${task?.assignedTo === 'Researcher' ? 'selected' : ''}>Researcher</option>
                        <option value="Coder" ${task?.assignedTo === 'Coder' ? 'selected' : ''}>Coder</option>
                        <option value="Reviewer" ${task?.assignedTo === 'Reviewer' ? 'selected' : ''}>Reviewer</option>
                        <option value="Artist" ${task?.assignedTo === 'Artist' ? 'selected' : ''}>Artist</option>
                        <option value="Planner" ${task?.assignedTo === 'Planner' ? 'selected' : ''}>Planner</option>
                        <option value="Tester" ${task?.assignedTo === 'Tester' ? 'selected' : ''}>Tester</option>
                    </select>
                </div>
                <div style="display: flex; gap: 10px; justify-content: flex-end; margin-top: 20px;">
                    <button type="button" class="cancel-btn" style="
                        padding: 10px 20px;
                        background: rgba(255,255,255,0.2);
                        border: 1px solid white;
                        color: white;
                        border-radius: 6px;
                        cursor: pointer;
                        font-family: 'Courier New', monospace;
                    ">Cancel</button>
                    <button type="submit" style="
                        padding: 10px 20px;
                        background: rgba(255,255,255,0.9);
                        border: none;
                        color: #667eea;
                        border-radius: 6px;
                        cursor: pointer;
                        font-family: 'Courier New', monospace;
                        font-weight: bold;
                    ">${isEdit ? 'Update' : 'Create'}</button>
                </div>
            </form>
        `;

        modal.appendChild(form);
        document.body.appendChild(modal);

        // Close on cancel or outside click
        form.querySelector('.cancel-btn').onclick = () => modal.remove();
        modal.onclick = (e) => {
            if (e.target === modal) modal.remove();
        };

        // Handle form submission
        form.querySelector('#task-form').onsubmit = (e) => {
            e.preventDefault();
            const formData = new FormData(e.target);
            const taskData = {
                title: formData.get('title'),
                description: formData.get('description'),
                status: formData.get('status'),
                priority: formData.get('priority'),
                assignedTo: formData.get('assignedTo') || null,
                duration: formData.get('duration') ? parseFloat(formData.get('duration')) : null,
                taskType: formData.get('taskType') || null
            };

            if (isEdit) {
                this.taskManager.updateTask(task.id, taskData);
            } else {
                this.taskManager.addTask(taskData);
            }

            modal.remove();
        };
    }

    onTaskUpdate(event, task) {
        this.updateStats();
        this.renderTasks();
    }

    importFromFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (file) {
                try {
                    await this.taskManager.loadFromFile(file);
                    this.updateStats();
                    this.renderTasks();
                    alert('Tasks imported successfully!');
                } catch (error) {
                    alert('Error importing tasks: ' + error.message);
                }
            }
        };
        input.click();
    }

    createStatsPanel() {
        this.statsOverlay = document.createElement('div');
        this.statsOverlay.style.cssText = `
            position: fixed;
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
        document.body.appendChild(this.statsOverlay);

        // Close on overlay click
        this.statsOverlay.onclick = (e) => {
            if (e.target === this.statsOverlay) this.hideStats();
        };
    }

    showStats(task) {
        if (!this.statsOverlay) {
            this.createStatsPanel();
        }

        const title = task.title;
        const status = task.status || 'Unknown';
        const assigned = task.assignedTo || 'Unassigned';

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
                    <div style="font-size: 16px; font-weight: bold; color: ${status === 'completed' ? '#48bb78' : '#ecc94b'}">${status}</div>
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
                    <div style="font-weight: bold; color: #fc8181;">${task.priority || 'Normal'}</div>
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
}
