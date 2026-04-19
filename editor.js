// editor.js - Rich Text Editor Modal Logic

window.Editor = (function() {
    const DOM = {
        modal: document.getElementById('editor-modal'),
        modalContent: document.querySelector('.modal-content'),
        closeBtn: document.getElementById('close-editor-btn'),
        title: document.getElementById('note-title'),
        tags: document.getElementById('note-tags'),
        content: document.getElementById('note-content'),
        saveStatus: document.getElementById('save-status'),
        pinBtn: document.getElementById('pin-btn'),
        deleteBtn: document.getElementById('delete-note-btn'),
        formatBtns: document.querySelectorAll('.format-btn'),
        exportBtn: document.getElementById('export-btn'),
        colorBtn: document.getElementById('color-btn'),
        colorOptions: document.getElementById('color-options'),
        lockBtn: document.getElementById('lock-btn'),
        checklistBtn: document.getElementById('add-checklist-btn'),
        imageBtn: document.getElementById('image-upload-trigger'),
        imageInput: document.getElementById('image-upload-input'),
        folderBtn: document.getElementById('editor-folder-btn'),
        folderOptions: document.getElementById('editor-folder-options'),
        handwritingToggle: document.getElementById('handwriting-toggle-btn'),
        handwritingContainer: document.getElementById('handwriting-container')
    };

    let currentNote = null;
    let currentNoteId = null;
    let isPinned = false;
    let isLocked = false;
    let noteColor = 'default';
    let currentFolderId = 'f_default';
    let skipNextSave = false;
    let saveTimeout = null;
    let isHandwritingMode = false;
    let handwritingData = null;
    let paperStyle = 'lined';

    function open(note = null) {
        if (note) {
            if (note.isLocked) {
                const decryptedTitle = window.Security.decrypt(note.title);
                if (decryptedTitle === null) return; // Incorrect pwd
                const decryptedContent = window.Security.decrypt(note.content);
                const decryptedTags = window.Security.decrypt(note.tagsRaw || '');
                
                DOM.title.value = decryptedTitle;
                DOM.content.innerHTML = decryptedContent || '';
                DOM.tags.value = decryptedTags;
            } else {
                DOM.title.value = note.title || '';
                DOM.tags.value = note.tags ? note.tags.join(', ') : '';
                DOM.content.innerHTML = note.content || '';
            }
            
            currentNoteId = note.id;
            currentNote = note;
            isPinned = note.isPinned;
            isLocked = note.isLocked || false;
            noteColor = note.color || 'default';
            currentFolderId = note.folderId || 'f_default';

            // Render existing stickers
            if (window.renderGenericStickers) {
                window.renderGenericStickers(
                    currentNote.stickers, 
                    document.getElementById('editor-stickers-container'), 
                    false, 
                    () => saveNoteDirectly()
                );
            }

            // Load Handwriting
            isHandwritingMode = note.noteType === 'handwriting';
            handwritingData = note.handwritingData || null;
            paperStyle = note.paperStyle || 'lined';
            
            if (isHandwritingMode) {
                setTimeout(() => {
                    window.HandwritingManager.init('handwriting-canvas', 'canvas-wrapper');
                    window.HandwritingManager.loadData(handwritingData);
                    applyPaperStyle(paperStyle);
                }, 100);
            }
        } else {
            currentNoteId = 'id_' + Math.random().toString(36).substr(2, 9);
            currentNote = { id: currentNoteId, stickers: [] };
            DOM.title.value = '';
            DOM.tags.value = '';
            DOM.content.innerHTML = '';
            isPinned = false;
            isLocked = false;
            noteColor = 'default';
            currentFolderId = window.AppState?.currentFolder || 'f_default';

            // Clear stickers container
            const container = document.getElementById('editor-stickers-container');
            if (container) container.innerHTML = '';

            isHandwritingMode = false;
            handwritingData = null;
            paperStyle = 'lined';
        }

        updateHandwritingUI();

        skipNextSave = false;

        updatePinBtnUI();
        updateLockBtnUI();
        applyEditorColor(noteColor);
        renderFolderOptions();
        
        DOM.modal.classList.remove('hidden');
        DOM.title.focus();
        if(window.Features) window.Features.hideSummary();
    }

    function close() {
        clearTimeout(saveTimeout); // Clear any pending auto-saves
        saveNoteDirectly(); // Final save
        DOM.modal.classList.add('hidden');
        currentNoteId = null;
    }

    function updatePinBtnUI() {
        DOM.pinBtn.innerHTML = `<i data-lucide="pin" ${isPinned ? 'fill="var(--primary)" class="pinned" style="color:var(--primary)"' : ''}></i>`;
        lucide.createIcons();
    }

    function updateLockBtnUI() {
        DOM.lockBtn.innerHTML = `<i data-lucide="${isLocked ? 'lock' : 'unlock'}" ${isLocked ? 'style="color:var(--danger)"' : ''}></i>`;
        
        // Also show/hide the Style selector in header based on handwriting mode
        const styleWrapper = document.getElementById('notebook-style-wrapper');
        if (styleWrapper) {
            styleWrapper.classList.toggle('hidden', !isHandwritingMode);
        }
        
        lucide.createIcons();
    }

    function applyEditorColor(color) {
        if (color === 'default') {
            DOM.modalContent.style.backgroundColor = '';
        } else {
            DOM.modalContent.style.backgroundColor = color;
        }
    }

    function scheduleSave() {
        DOM.saveStatus.textContent = 'Saving...';
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            saveNoteDirectly();
            DOM.saveStatus.textContent = 'Saved';
        }, 1000); // 1s debounce
    }

    function saveNoteDirectly() {
        if (!currentNoteId || skipNextSave) return;

        let title = DOM.title.value.trim();
        let content = DOM.content.innerHTML;
        let textContent = DOM.content.innerText || DOM.content.textContent;
        let tagsRaw = DOM.tags.value;
        
        // Don't save completely empty new notes
        if (!title && !textContent.trim() && !tagsRaw) return;

        let tags = tagsRaw.split(',').map(t => t.trim()).filter(t => t !== '');
        
        if (isLocked) {
            const encTitle = window.Security.encrypt(title || 'Locked Note');
            const encContent = window.Security.encrypt(content);
            const encTags = window.Security.encrypt(tagsRaw);

            if (encTitle === null || encContent === null) {
                // Abort encryption gracefully
                isLocked = false;
                updateLockBtnUI();
                DOM.saveStatus.textContent = 'Lock Cancelled';
                return; 
            }

            title = encTitle;
            content = encContent;
            textContent = "Locked Note";
            tagsRaw = encTags;
            tags = [];
        }

        window.createOrUpdateNote({
            id: currentNoteId,
            title,
            content,
            textContent,
            tags,
            tagsRaw: isLocked ? tagsRaw : null,
            isPinned,
            isLocked,
            color: noteColor,
            folderId: currentFolderId,
            stickers: currentNote ? currentNote.stickers : [],
            noteType: isHandwritingMode ? 'handwriting' : 'text',
            handwritingData: isHandwritingMode ? window.HandwritingManager.getData() : handwritingData,
            paperStyle: paperStyle
        }).then(returnedId => {
            if (returnedId && currentNoteId !== null) {
                currentNoteId = returnedId; // Bind the real DB id!
            }
        });
    }

    function deleteCurrentNote() {
        if (!currentNoteId) {
            close();
            return;
        }
        if (confirm("Are you sure you want to delete this note?")) {
            clearTimeout(saveTimeout);
            skipNextSave = true;
            const idToDelete = currentNoteId; // Capture ID
            currentNoteId = null; // Blank it out immediately to stop any saves
            window.deleteNote(idToDelete);
            close();
        }
    }

    function setupListeners() {
        DOM.closeBtn.addEventListener('click', close);
        
        // Auto-save triggers
        DOM.title.addEventListener('input', scheduleSave);
        DOM.tags.addEventListener('input', scheduleSave);
        DOM.content.addEventListener('input', scheduleSave);

        // Pin inside editor
        DOM.pinBtn.addEventListener('click', () => {
            isPinned = !isPinned;
            updatePinBtnUI();
            scheduleSave();
        });

        // Delete
        DOM.deleteBtn.addEventListener('click', deleteCurrentNote);

        // Lock Toggle
        DOM.lockBtn.addEventListener('click', () => {
            isLocked = !isLocked;
            updateLockBtnUI();
            scheduleSave();
        });

        // Color Picker
        DOM.colorBtn.addEventListener('click', () => {
            DOM.colorOptions.classList.toggle('hidden');
        });

        DOM.colorOptions.addEventListener('click', (e) => {
            if (e.target.classList.contains('color-swatch')) {
                noteColor = e.target.dataset.color;
                applyEditorColor(noteColor);
                DOM.colorOptions.classList.add('hidden');
                scheduleSave();
            }
        });

        // Image Upload via FileReader
        DOM.imageBtn.addEventListener('click', () => DOM.imageInput.click());
        DOM.imageInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = function(event) {
                    const imgTag = `<img src="${event.target.result}" alt="Note Image">`;
                    document.execCommand('insertHTML', false, imgTag);
                    scheduleSave();
                };
                reader.readAsDataURL(file);
            }
        });

        // Checklists
        DOM.checklistBtn.addEventListener('click', () => {
            const checklistHTML = `<ul data-type="checklist"><li><input type="checkbox"> &nbsp;</li></ul>`;
            document.execCommand('insertHTML', false, checklistHTML);
            scheduleSave();
        });

        // Formatting
        DOM.formatBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                // Ignore custom tools
                if(btn.id === 'add-checklist-btn' || btn.id === 'image-upload-trigger') return;

                e.preventDefault();
                const command = btn.dataset.command;
                
                // Hack for highlight behavior
                if (command === 'hiliteColor') {
                    document.execCommand('backColor', false, 'yellow');
                } else {
                    const value = btn.dataset.value || null;
                    document.execCommand(command, false, value);
                }
                
                DOM.content.focus();
                scheduleSave();
            });
        });

        // Folder Picker
        DOM.folderBtn.addEventListener('click', () => {
            DOM.folderOptions.classList.toggle('hidden');
        });

        DOM.folderOptions.addEventListener('click', (e) => {
            const item = e.target.closest('.folder-option-item');
            if (item) {
                currentFolderId = item.dataset.id;
                renderFolderOptions(); // Refresh UI
                DOM.folderOptions.classList.add('hidden');
                scheduleSave();
            }
        });

        // Handwriting Toggle
        DOM.handwritingToggle.addEventListener('click', () => {
            isHandwritingMode = !isHandwritingMode;
            updateHandwritingUI();
            if (isHandwritingMode) {
                setTimeout(() => {
                    window.HandwritingManager.init('handwriting-canvas', 'canvas-wrapper');
                    if(handwritingData) window.HandwritingManager.loadData(handwritingData);
                }, 50);
            }
            scheduleSave();
        });

        // Handwriting Tools
        document.getElementById('canvas-pen-btn').addEventListener('click', (e) => {
            window.HandwritingManager.setTool('pen');
            updateToolActiveState(e.currentTarget);
        });
        document.getElementById('canvas-eraser-btn').addEventListener('click', (e) => {
            window.HandwritingManager.setTool('eraser');
            updateToolActiveState(e.currentTarget);
        });
        document.getElementById('canvas-undo-btn').addEventListener('click', () => window.HandwritingManager.undo());
        document.getElementById('canvas-clear-btn').addEventListener('click', () => window.HandwritingManager.clear());
        
        // Color items
        document.querySelectorAll('.color-dot').forEach(dot => {
            dot.addEventListener('click', (e) => {
                const color = e.target.dataset.color;
                window.HandwritingManager.setColor(color);
                document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
                e.target.classList.add('active');
                updateStrokeDot(color);
            });
        });

        // Stroke slider
        const slider = document.getElementById('stroke-size-slider');
        slider.addEventListener('input', (e) => {
            const size = e.target.value;
            window.HandwritingManager.setSize(size);
            updateStrokeDot(null, size);
        });

        // Background switching (Header)
        const headerBgBtn = document.getElementById('header-canvas-bg-btn');
        const headerBgSelector = document.getElementById('header-bg-selector');
        
        if (headerBgBtn) {
            headerBgBtn.addEventListener('click', () => {
                headerBgSelector.classList.toggle('hidden');
            });
        }

        document.querySelectorAll('#header-bg-selector .bg-option').forEach(opt => {
            opt.addEventListener('click', (e) => {
                const bg = e.currentTarget.dataset.bg;
                applyPaperStyle(bg);
                headerBgSelector.classList.add('hidden');
                scheduleSave();
            });
        });

        // Close on overlay click
        DOM.modal.addEventListener('click', (e) => {
            if (e.target === DOM.modal) close();
        });
    }

    function renderFolderOptions() {
        if (!window.AppState?.folders) return;
        
        DOM.folderOptions.innerHTML = '';
        window.AppState.folders.forEach(f => {
            const div = document.createElement('div');
            div.className = `folder-option-item ${f.id === currentFolderId ? 'selected' : ''}`;
            div.dataset.id = f.id;
            div.innerHTML = `<i data-lucide="folder"></i> ${f.name}`;
            DOM.folderOptions.appendChild(div);
        });
        
        // Update the main button title to show current folder
        const currentFolder = window.AppState.folders.find(f => f.id === currentFolderId);
        DOM.folderBtn.title = `Move to Folder (Current: ${currentFolder ? currentFolder.name : 'Unknown'})`;
        
        lucide.createIcons();
    }

    function updateHandwritingUI() {
        if (isHandwritingMode) {
            DOM.modalContent.classList.add('handwriting-mode-active');
            DOM.handwritingToggle.classList.add('active');
        } else {
            DOM.modalContent.classList.remove('handwriting-mode-active');
            DOM.handwritingToggle.classList.remove('active');
        }
        lucide.createIcons();
    }

    function updateToolActiveState(activeBtn) {
        document.querySelectorAll('.tool-item').forEach(btn => btn.classList.remove('active'));
        activeBtn.classList.add('active');
    }

    function updateStrokeDot(color, size) {
        const dot = document.getElementById('stroke-dot');
        if (color) dot.style.backgroundColor = color;
        if (size) {
            dot.style.width = size + 'px';
            dot.style.height = size + 'px';
        }
    }

    function applyPaperStyle(style) {
        paperStyle = style;
        const sheet = document.getElementById('paper-sheet');
        sheet.className = 'paper-sheet bg-' + style;
        document.querySelectorAll('.bg-option').forEach(opt => {
            opt.classList.toggle('active', opt.dataset.bg === style);
        });
    }

    // Expose DOM elements to other scripts (like features.js)
    const getDOMVariables = () => ({
        content: DOM.content,
        title: DOM.title,
        exportBtn: DOM.exportBtn,
        modalContent: document.querySelector('.editor-container')
    });

    setupListeners();

    function openHandwriting(style = 'lined') {
        open(); // Open new note
        isHandwritingMode = true;
        paperStyle = style;
        updateHandwritingUI();
        setTimeout(() => {
            window.HandwritingManager.init('handwriting-canvas', 'canvas-wrapper');
            applyPaperStyle(style);
        }, 50);
        scheduleSave();
    }

    return { 
        open, 
        openHandwriting,
        close, 
        getDOMVariables, 
        triggerSave: scheduleSave,
        saveNote: saveNoteDirectly,
        get currentNote() { return currentNote; }
    };
})();
