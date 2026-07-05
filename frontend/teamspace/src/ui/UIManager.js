import { TaskUI } from '../tasks/TaskUI.js';
import { Namecard } from './Namecard.js';
import { AgentViewer } from './AgentViewer.js';
import { WorkflowEditor } from './WorkflowEditor.js';

export class UIManager {
    constructor(container, officeScene = null, cameraController = null) {
        this.container = container;
        this.officeScene = officeScene;
        this.cameraController = cameraController;
        this.taskUI = new TaskUI(container);
        this.namecard = new Namecard(container);
        this.agentViewer = new AgentViewer(container, officeScene, cameraController, this.namecard);
        this.workflowEditor = new WorkflowEditor(container, this.taskUI.taskManager, officeScene);

        // Make task manager accessible for agent viewer to show assigned tasks
        if (this.agentViewer && this.taskUI && this.taskUI.taskManager) {
            this.agentViewer.taskManager = this.taskUI.taskManager;
        }

        this.createHUD();
        this.createAgentButton();
        this.createWorkflowButton();
        this.setupNamecardClose();
    }

    createHUD() {
        // Create a HUD for general information
        const hud = document.createElement('div');
        hud.style.cssText = `
            position: fixed;
            top: 20px;
            left: 20px;
            background: rgba(0,0,0,0.6);
            color: white;
            padding: 15px;
            border-radius: 8px;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            z-index: 100;
        `;

        hud.innerHTML = `
            <div style="margin-bottom: 8px;"><strong>Workflow Studio</strong></div>
            <div style="opacity: 0.8; margin-bottom: 4px;">Press <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">T</kbd> for Tasks</div>
            <div style="opacity: 0.8; margin-bottom: 4px;">Press <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">A</kbd> for Agents</div>
            <div style="opacity: 0.8; margin-bottom: 4px;">Press <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">B</kbd> for Break</div>
            <div style="opacity: 0.8; margin-bottom: 4px;">Press <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">W</kbd> for Workflow</div>
            <div style="opacity: 0.8; margin-bottom: 4px;">Click agents to view info</div>
            <div style="opacity: 0.8; margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.2);">
                <strong>Controls:</strong><br>
                <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">WASD</kbd> Move<br>
                <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">Q/E</kbd> Height<br>
                <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">Arrows</kbd> Look<br>
                <kbd style="background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 3px;">/</kbd> Print Camera Info
            </div>
        `;

        this.container.appendChild(hud);
    }

    showNamecard(role, agentId) {
        // Deprecated: Use agentViewer.showAgentByClick() instead
        // This is kept for backwards compatibility but redirects to agent viewer
        console.warn('showNamecard is deprecated, use agentViewer instead');
    }

    createAgentButton() {
        // Agent viewer button (next to Tasks button)
        this.agentBtn = document.createElement('button');
        this.agentBtn.textContent = '👥 Agents';
        this.agentBtn.style.cssText = `
            position: fixed;
            right: 20px;
            bottom: 80px;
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
        this.agentBtn.onmouseenter = () => {
            this.agentBtn.style.transform = 'scale(1.05)';
        };
        this.agentBtn.onmouseleave = () => {
            this.agentBtn.style.transform = 'scale(1)';
        };
        this.agentBtn.onclick = () => {
            this.agentViewer.toggle();
        };
        this.container.appendChild(this.agentBtn);

        // Break button (above Agents button)
        this.breakBtn = document.createElement('button');
        this.breakBtn.textContent = '☕ Break';
        this.breakBtn.style.cssText = `
            position: fixed;
            right: 20px;
            bottom: 140px;
            padding: 12px 20px;
            background: linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%);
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
        this.breakBtn.onmouseenter = () => {
            this.breakBtn.style.transform = 'scale(1.05)';
        };
        this.breakBtn.onmouseleave = () => {
            this.breakBtn.style.transform = 'scale(1)';
        };
        this.isBreakActive = false;
        this.breakBtn.onclick = () => {
            if (this.isBreakActive) {
                // Return agents from break
                if (this.officeScene) {
                    this.officeScene.returnAllAgentsFromBreak();
                }
                this.breakBtn.textContent = '☕ Break';
                this.breakBtn.style.background = 'linear-gradient(135deg, #ff6b6b 0%, #ee5a6f 100%)';
                this.isBreakActive = false;
            } else {
                // Send agents on break
                if (this.officeScene) {
                    this.officeScene.sendAllAgentsOnBreak();
                }
                this.breakBtn.textContent = '↩ Return';
                this.breakBtn.style.background = 'linear-gradient(135deg, #51cf66 0%, #40c057 100%)';
                this.isBreakActive = true;
            }
        };
        this.container.appendChild(this.breakBtn);

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if ((e.key === 'b' || e.key === 'B') && !e.target.matches('input, textarea')) {
                this.breakBtn.click();
            }
        });
    }

    createWorkflowButton() {
        // Workflow button (above Break button)
        this.workflowBtn = document.createElement('button');
        this.workflowBtn.textContent = '📊 Workflow';
        this.workflowBtn.style.cssText = `
            position: fixed;
            right: 20px;
            bottom: 200px;
            padding: 12px 20px;
            background: linear-gradient(135deg, #48bb78 0%, #38a169 100%);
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
        this.workflowBtn.onmouseenter = () => {
            this.workflowBtn.style.transform = 'scale(1.05)';
        };
        this.workflowBtn.onmouseleave = () => {
            this.workflowBtn.style.transform = 'scale(1)';
        };
        this.workflowBtn.onclick = () => {
            this.workflowEditor.toggle();
        };
        this.container.appendChild(this.workflowBtn);
    }

    setupNamecardClose() {
        // Close namecard when clicking anywhere on the scene
        this.container.addEventListener('click', (e) => {
            if (this.namecard.isVisible && e.target === this.container) {
                this.namecard.hide();
            }
        });
    }
}
