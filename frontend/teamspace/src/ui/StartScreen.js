export class StartScreen {
    constructor(container, onStart) {
        this.container = container;
        this.onStart = onStart;
        this.createUI();
    }

    createUI() {
        this.screen = document.createElement('div');
        this.screen.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            z-index: 10000;
            color: white;
            font-family: 'Inter', system-ui, sans-serif;
            transition: opacity 0.8s ease-in-out;
        `;

        // Content Container
        const content = document.createElement('div');
        content.style.cssText = `
            text-align: center;
            max-width: 800px;
            padding: 40px;
            background: rgba(255,255,255,0.05);
            backdrop-filter: blur(20px);
            border-radius: 20px;
            border: 1px solid rgba(255,255,255,0.1);
            box-shadow: 0 20px 50px rgba(0,0,0,0.5);
            animation: fadeIn 1s ease-out;
        `;

        // Title
        const title = document.createElement('h1');
        title.innerHTML = 'WORKFLOW <span style="color: #667eea">STUDIO</span>';
        title.style.cssText = `
            font-size: 64px;
            font-weight: 800;
            margin: 0 0 10px 0;
            letter-spacing: -2px;
            background: linear-gradient(to right, #fff, #a5b4fc);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        `;
        content.appendChild(title);

        const subtitle = document.createElement('p');
        subtitle.textContent = 'Immersive 3D Workflow Automation Environment';
        subtitle.style.cssText = `
            font-size: 18px;
            color: rgba(255,255,255,0.6);
            margin: 0 0 40px 0;
            letter-spacing: 1px;
        `;
        content.appendChild(subtitle);

        // Group Photo Placeholder
        const photoFrame = document.createElement('div');
        photoFrame.style.cssText = `
            width: 100%;
            height: 450px;
            background: #000;
            border-radius: 12px;
            margin-bottom: 40px;
            overflow: hidden;
            position: relative;
            border: 2px solid rgba(255,255,255,0.1);
            box-shadow: 0 0 30px rgba(102, 126, 234, 0.2);
        `;

        // Try to load user photo, fallback to placeholder text
        const photoImg = document.createElement('img');
        photoImg.src = '/group_photo.png'; // Will fail if not present, needs handler
        photoImg.alt = 'Team Group Photo';
        photoImg.style.cssText = `
            width: 100%;
            height: 100%;
            object-fit: cover;
            opacity: 0.8;
            transition: transform 10s ease;
        `;
        // Subtle zoom effect
        setTimeout(() => photoImg.style.transform = 'scale(1.1)', 100);

        // Fallback text if image missing (or while loading)
        const fallbackText = document.createElement('div');
        fallbackText.innerHTML = `
            <div style="font-size: 40px; margin-bottom: 20px;">📸</div>
            <div>Team Photo Missing</div>
            <div style="font-size: 12px; margin-top: 10px; opacity: 0.6;">
                Save 'group_photo.png' in public folder<br>
                Use /photosession to generate
            </div>
        `;
        fallbackText.style.cssText = `
            position: absolute;
            top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            text-align: center;
            color: rgba(255,255,255,0.3);
            pointer-events: none;
        `;

        photoImg.onerror = () => {
            photoImg.style.display = 'none';
            fallbackText.style.display = 'block';
        };
        photoImg.onload = () => {
            fallbackText.style.display = 'none';
        };

        photoFrame.appendChild(fallbackText);
        photoFrame.appendChild(photoImg);
        content.appendChild(photoFrame);

        // Start Button
        const startBtn = document.createElement('button');
        startBtn.textContent = 'ENTER WORKSPACE';
        startBtn.style.cssText = `
            padding: 20px 50px;
            font-size: 18px;
            font-weight: 700;
            color: white;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border: none;
            border-radius: 50px;
            cursor: pointer;
            transition: all 0.3s ease;
            box-shadow: 0 10px 30px rgba(118, 75, 162, 0.4);
            letter-spacing: 2px;
            font-family: inherit;
        `;

        startBtn.onmouseenter = () => {
            startBtn.style.transform = 'translateY(-2px) scale(1.05)';
            startBtn.style.boxShadow = '0 15px 40px rgba(118, 75, 162, 0.6)';
        };
        startBtn.onmouseleave = () => {
            startBtn.style.transform = 'translateY(0) scale(1)';
            startBtn.style.boxShadow = '0 10px 30px rgba(118, 75, 162, 0.4)';
        };

        startBtn.onclick = () => {
            this.hide();
            if (this.onStart) this.onStart();
        };

        content.appendChild(startBtn);
        this.screen.appendChild(content);

        // Add CSS animation
        const style = document.createElement('style');
        style.textContent = `
            @keyframes fadeIn {
                from { opacity: 0; transform: translateY(20px); }
                to { opacity: 1; transform: translateY(0); }
            }
        `;
        document.head.appendChild(style);

        this.container.appendChild(this.screen);
    }

    hide() {
        this.screen.style.opacity = '0';
        setTimeout(() => {
            this.screen.style.display = 'none';
        }, 800);
    }
}
