/**
 * Task Management System
 * Provides GUI and data structures for task management
 */

export class Task {
    constructor(id, title, description, status = 'pending', assignedTo = null, priority = 'medium') {
        this.id = id;
        this.title = title;
        this.description = description;
        this.status = status; // pending, in_progress, completed, blocked
        this.assignedTo = assignedTo;
        this.priority = priority; // low, medium, high, urgent
        this.createdAt = new Date();
        this.updatedAt = new Date();
        this.dueDate = null;
        this.tags = [];
        this.subtasks = [];
        
        // Custom attributes (can be defined in JSON)
        this.duration = null; // Duration in hours (e.g., 2 for "2 hours")
        this.taskType = null; // Type: administrative, experimental, pecuniary, debugging, etc.
        this.customAttributes = {}; // For any additional custom fields
    }

    updateStatus(newStatus) {
        this.status = newStatus;
        this.updatedAt = new Date();
    }

    assignTo(agentId) {
        this.assignedTo = agentId;
        this.updatedAt = new Date();
    }
}

export class TaskManager {
    constructor() {
        this.tasks = [];
        this.nextId = 1;
        this.observers = [];
    }

    addTask(taskData) {
        const task = new Task(
            this.nextId++,
            taskData.title,
            taskData.description,
            taskData.status || 'pending',
            taskData.assignedTo || null,
            taskData.priority || 'medium'
        );
        
        if (taskData.dueDate) task.dueDate = new Date(taskData.dueDate);
        if (taskData.tags) task.tags = taskData.tags;

        this.tasks.push(task);
        this.notifyObservers('task_added', task);
        return task;
    }

    updateTask(taskId, updates) {
        const task = this.tasks.find(t => t.id === taskId);
        if (!task) return null;

        Object.assign(task, updates);
        task.updatedAt = new Date();
        this.notifyObservers('task_updated', task);
        return task;
    }

    deleteTask(taskId) {
        const index = this.tasks.findIndex(t => t.id === taskId);
        if (index === -1) return false;

        const task = this.tasks[index];
        this.tasks.splice(index, 1);
        this.notifyObservers('task_deleted', task);
        return true;
    }

    getTasksByStatus(status) {
        return this.tasks.filter(t => t.status === status);
    }

    getTasksByAgent(agentId) {
        return this.tasks.filter(t => t.assignedTo === agentId);
    }

    getTasksByPriority(priority) {
        return this.tasks.filter(t => t.priority === priority);
    }

    subscribe(callback) {
        this.observers.push(callback);
        return () => {
            this.observers = this.observers.filter(obs => obs !== callback);
        };
    }

    notifyObservers(event, data) {
        this.observers.forEach(callback => callback(event, data));
    }

    // Statistics
    getStats() {
        return {
            total: this.tasks.length,
            pending: this.getTasksByStatus('pending').length,
            in_progress: this.getTasksByStatus('in_progress').length,
            completed: this.getTasksByStatus('completed').length,
            blocked: this.getTasksByStatus('blocked').length,
            byPriority: {
                urgent: this.getTasksByPriority('urgent').length,
                high: this.getTasksByPriority('high').length,
                medium: this.getTasksByPriority('medium').length,
                low: this.getTasksByPriority('low').length
            }
        };
    }

    // JSON file support
    exportToJSON() {
        const tasksData = this.tasks.map(task => ({
            id: task.id,
            title: task.title,
            description: task.description,
            status: task.status,
            assignedTo: task.assignedTo,
            priority: task.priority,
            createdAt: task.createdAt.toISOString(),
            updatedAt: task.updatedAt.toISOString(),
            dueDate: task.dueDate ? task.dueDate.toISOString() : null,
            tags: task.tags,
            subtasks: task.subtasks,
            duration: task.duration,
            taskType: task.taskType,
            customAttributes: task.customAttributes
        }));

        return JSON.stringify({ tasks: tasksData, nextId: this.nextId }, null, 2);
    }

    importFromJSON(jsonString) {
        try {
            const data = JSON.parse(jsonString);
            this.tasks = [];
            
            if (data.tasks && Array.isArray(data.tasks)) {
                data.tasks.forEach(taskData => {
                    const task = new Task(
                        taskData.id || this.nextId++,
                        taskData.title,
                        taskData.description,
                        taskData.status || 'pending',
                        taskData.assignedTo || null,
                        taskData.priority || 'medium'
                    );
                    
                    if (taskData.createdAt) task.createdAt = new Date(taskData.createdAt);
                    if (taskData.updatedAt) task.updatedAt = new Date(taskData.updatedAt);
                    if (taskData.dueDate) task.dueDate = new Date(taskData.dueDate);
                    if (taskData.tags) task.tags = taskData.tags;
                    if (taskData.subtasks) task.subtasks = taskData.subtasks;
                    if (taskData.duration !== undefined) task.duration = taskData.duration;
                    if (taskData.taskType) task.taskType = taskData.taskType;
                    if (taskData.customAttributes) task.customAttributes = taskData.customAttributes;
                    
                    this.tasks.push(task);
                });
            }
            
            if (data.nextId) {
                this.nextId = Math.max(this.nextId, data.nextId);
            }
            
            this.notifyObservers('tasks_imported', this.tasks);
            return true;
        } catch (error) {
            console.error('Error importing tasks from JSON:', error);
            return false;
        }
    }

    async loadFromFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const success = this.importFromJSON(e.target.result);
                if (success) {
                    resolve(this.tasks);
                } else {
                    reject(new Error('Failed to parse JSON file'));
                }
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsText(file);
        });
    }

    downloadJSON() {
        const json = this.exportToJSON();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'tasks.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
}
