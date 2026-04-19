/**
 * handwriting.js - Core logic for the smooth drawing canvas
 */

window.HandwritingManager = (function() {
    let canvas, ctx, wrapper;
    let isDrawing = false;
    let currentTool = 'pen'; // 'pen' or 'eraser'
    let currentColor = '#483434';
    let currentSize = 3;
    let paths = []; // Current session paths for undo
    let currentPath = [];
    
    // Smooth drawing vars
    let lastPoint = null;

    function init(canvasId, wrapperId) {
        canvas = document.getElementById(canvasId);
        wrapper = document.getElementById(wrapperId);
        if (!canvas) return;
        
        ctx = canvas.getContext('2d', { desynchronized: true });
        
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
        
        setupListeners();
    }

    function resizeCanvas() {
        if (!canvas || !wrapper) return;
        
        // Save current content
        const tempImage = canvas.toDataURL();
        
        // Set canvas internal dimensions to match wrapper
        // Use 2x for high-DPI/Retina displays
        const dpr = window.devicePixelRatio || 1;
        const rect = wrapper.getBoundingClientRect();
        
        // We want a long sheet, not just the viewport
        const sheet = document.getElementById('paper-sheet');
        const sheetRect = sheet.getBoundingClientRect();

        canvas.width = sheetRect.width * dpr;
        canvas.height = sheetRect.height * dpr;
        
        ctx.scale(dpr, dpr);
        canvas.style.width = sheetRect.width + 'px';
        canvas.style.height = sheetRect.height + 'px';
        
        // Restore content
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, sheetRect.width, sheetRect.height);
        img.src = tempImage;
        
        // Settings reset after scale
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    }

    function setupListeners() {
        canvas.addEventListener('pointerdown', startDrawing);
        canvas.addEventListener('pointermove', draw);
        canvas.addEventListener('pointerup', stopDrawing);
        canvas.addEventListener('pointercancel', stopDrawing);
        
        // Prevent scrolling when drawing on touch
        canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    }

    function getMousePos(e) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    }

    function startDrawing(e) {
        isDrawing = true;
        const pos = getMousePos(e);
        lastPoint = pos;
        currentPath = [pos];
        
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        
        // Initial dot
        ctx.fillStyle = currentTool === 'eraser' ? '#ffffff' : currentColor;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, currentSize / 2, 0, Math.PI * 2);
        ctx.fill();
    }

    function draw(e) {
        if (!isDrawing) return;
        
        const pos = getMousePos(e);
        
        ctx.lineWidth = currentSize;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        
        if (currentTool === 'eraser') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.strokeStyle = 'rgba(0,0,0,1)'; // Value doesn't matter for dest-out
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = currentColor;
        }

        // Quadratic curves for smoothness
        const midPoint = {
            x: (lastPoint.x + pos.x) / 2,
            y: (lastPoint.y + pos.y) / 2
        };
        
        ctx.beginPath();
        ctx.moveTo(lastPoint.x, lastPoint.y);
        ctx.quadraticCurveTo(lastPoint.x, lastPoint.y, midPoint.x, midPoint.y);
        ctx.stroke();
        
        lastPoint = pos;
        currentPath.push(pos);

        // Debounced Save Trigger
        if (window.Editor && window.Editor.triggerSave) {
            clearTimeout(window.handwritingSaveTimeout);
            window.handwritingSaveTimeout = setTimeout(() => {
                window.Editor.triggerSave();
            }, 500); // 500ms delay to prevent lag while drawing
        }
    }

    function stopDrawing() {
        if (!isDrawing) return;
        isDrawing = false;
        paths.push({
            tool: currentTool,
            color: currentColor,
            size: currentSize,
            points: currentPath
        });
        currentPath = [];
    }

    function setTool(tool) {
        currentTool = tool;
    }

    function setColor(color) {
        currentColor = color;
        currentTool = 'pen';
    }

    function setSize(size) {
        currentSize = size;
    }

    function clear() {
        if (confirm("Clear entire canvas?")) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            paths = [];
        }
    }

    function undo() {
        // Simple undo: clear and redraw everything except last path
        // For performance, we'd use a backup canvas/image
        if (paths.length === 0) return;
        paths.pop();
        redrawAll();
    }

    function redrawAll() {
        const dpr = window.devicePixelRatio || 1;
        ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
        
        paths.forEach(path => {
            if (path.points.length < 2) return;
            
            ctx.lineWidth = path.size;
            ctx.strokeStyle = path.color;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            
            if (path.tool === 'eraser') {
                ctx.globalCompositeOperation = 'destination-out';
            } else {
                ctx.globalCompositeOperation = 'source-over';
            }
            
            ctx.beginPath();
            ctx.moveTo(path.points[0].x, path.points[0].y);
            
            for (let i = 1; i < path.points.length; i++) {
                const p1 = path.points[i];
                const p2 = path.points[i+1] || p1;
                const midPoint = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
                ctx.quadraticCurveTo(p1.x, p1.y, midPoint.x, midPoint.y);
            }
            ctx.stroke();
        });
        ctx.globalCompositeOperation = 'source-over'; // Reset
    }

    function getData() {
        return canvas.toDataURL('image/png');
    }

    function loadData(dataUrl) {
        if (!dataUrl) {
            const dpr = window.devicePixelRatio || 1;
            ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
            return;
        }
        const img = new Image();
        img.onload = () => {
            const dpr = window.devicePixelRatio || 1;
            ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
            ctx.drawImage(img, 0, 0, canvas.width / dpr, canvas.height / dpr);
        };
        img.src = dataUrl;
    }

    return {
        init,
        setTool,
        setColor,
        setSize,
        clear,
        undo,
        getData,
        loadData
    };
})();
