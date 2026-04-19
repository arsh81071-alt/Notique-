// app.js - State Management and Core Logic

const AppState = {
    notes: [],
    folders: [{ id: 'f_default', name: 'Personal' }],
    currentView: 'dashboard',
    currentFolder: null,
    searchQuery: '',
    theme: localStorage.getItem('theme') || 'light',
    userProfile: {
        name: 'User',
        bio: 'Note taking enthusiast',
        avatar: null
    },
    lastGeneratedStudy: null,
    diary: {
        passwordHash: null,
        entries: [],
        isUnlocked: false,
        currentEntry: null
    }
};
window.AppState = AppState;

const DOM = {
    themeToggle: document.getElementById('theme-toggle'),
    notesContainer: document.getElementById('notes-container'),
    emptyState: document.getElementById('empty-state'),
    searchInput: document.getElementById('search-input'),
    navItems: document.querySelectorAll('.nav-item'),
    folderList: document.getElementById('folder-list'),
    newFolderBtn: document.getElementById('new-folder-btn'),
    views: document.querySelectorAll('.view-content'),
    newNoteBtn: document.getElementById('new-note-btn'),
    toastContainer: document.getElementById('toast-container'),
    
    // Profile Elements
    profileNameInput: document.getElementById('profile-name-input'),
    profileBioInput: document.getElementById('profile-bio-input'),
    saveProfileBtn: document.getElementById('save-profile-btn'),
    resetDataBtn: document.getElementById('reset-data-btn'),
    avatarUploader: document.getElementById('avatar-uploader'),
    avatarInput: document.getElementById('avatar-input'),
    profileAvatarImg: document.getElementById('profile-avatar'),
    displayName: document.getElementById('display-name'),
    displayBio: document.getElementById('display-bio'),
    dashboardGreeting: document.querySelector('#view-dashboard h2'),
    sidebarAvatarImg: document.getElementById('sidebar-avatar'),
    sidebarUserName: document.getElementById('sidebar-user-name'),
    sidebarProfileBtn: document.getElementById('sidebar-profile-btn'),
    // Private Space Elements
    privateSpaceContent: document.getElementById('private-space-content'),
    diaryLockScreen: document.getElementById('diary-lock-screen'),
    diaryWorkspace: document.getElementById('diary-workspace'),
    diaryPasswordInput: document.getElementById('diary-password-input'),
    diaryUnlockBtn: document.getElementById('diary-unlock-btn'),
    enterPrivateBtn: document.getElementById('enter-private-btn'),
    exitPrivateBtn: document.getElementById('exit-private-btn'),
    diaryTimeline: document.getElementById('diary-timeline'),
    diaryEntryTitle: document.getElementById('diary-entry-title'),
    diaryContentInput: document.getElementById('diary-content-input'),
    newDiaryBtn: document.getElementById('new-diary-btn'),
    lockDiaryBtn: document.getElementById('lock-diary-btn'),
    moodBtns: document.querySelectorAll('.mood-btn'),
    diarySaveStatus: document.getElementById('diary-save-status'),
    deleteDiaryBtn: document.getElementById('delete-diary-btn'),
    diaryEditor: document.getElementById('diary-editor'),
    diaryEditorPlaceholder: document.getElementById('diary-editor-placeholder'),
    diaryCurrentDate: document.getElementById('diary-current-date'),
    diaryCurrentDay: document.getElementById('diary-current-day'),
    addStickerBtn: document.getElementById('add-sticker-btn'),
    stickersContainer: document.getElementById('stickers-container'),
    stickerPickerBtn: document.getElementById('sticker-picker-btn'),
    stickerLibraryDropdown: document.getElementById('sticker-library-dropdown'),
    stickerImageInput: document.getElementById('sticker-image-input'),
    editorStickersContainer: document.getElementById('editor-stickers-container'),
    diaryStickerPickerBtn: document.getElementById('diary-sticker-picker-btn'),
    diaryStickerLibraryDropdown: document.getElementById('diary-sticker-library-dropdown'),
    diaryStickerImageInput: document.getElementById('diary-sticker-image-input'),
    mobileMenuBtn: document.getElementById('mobile-menu-btn'),
    sidebarOverlay: document.getElementById('sidebar-overlay'),
    headerProfileBtn: document.getElementById('header-profile-btn'),
    headerAvatarImg: document.getElementById('header-avatar'),
    sidebar: document.querySelector('.sidebar'),
    saveStudyBtn: document.getElementById('save-study-note-btn'),
    studyTopicSelect: document.getElementById('study-topic-select'),
    studyResultContainer: document.getElementById('study-result-container'),
    studyNotesOutput: document.getElementById('study-notes-output'),
    flowchartContainer: document.getElementById('flowchart-container'),
    mindmapContainer: document.getElementById('mindmap-container'),
    topicSelect: document.getElementById('topic-select'),
    topicSummaryOutput: document.getElementById('topic-summary-output'),
    diaryHandwritingBtn: document.getElementById('diary-handwriting-btn')
};

let activeSticker = null;
let stickerOffset = { x: 0, y: 0 };

// --- Initialization ---
function init() {
    applyTheme(AppState.theme);
    setupEventListeners();
    setupDiaryListeners();
    lockDiary(); // Force lock on application start
    
    // We do NOT load data here anymore. We wait for Auth State to trigger `loadUserNotes`
}

let notesUnsubscribe = null;
let foldersUnsubscribe = null;
let profileUnsubscribe = null;
let diaryUnsubscribe = null;

// Called by auth-ui.js when user logs in
window.loadUserNotes = (uid) => {
    const api = window.FirebaseAPI;
    if(!api) return;

    // Listen to profile
    if (profileUnsubscribe) profileUnsubscribe();
    profileUnsubscribe = api.subscribeToProfile(uid, (profile) => {
        if (profile) {
            AppState.userProfile = { ...AppState.userProfile, ...profile };
            syncProfileUI();
        }
    });

    // Listen to folders
    if (foldersUnsubscribe) foldersUnsubscribe();
    foldersUnsubscribe = api.subscribeToFolders(uid, (folders) => {
        if (folders.length > 0) {
            AppState.folders = folders;
        } else {
            AppState.folders = [{ id: 'f_default', name: 'Personal' }];
        }
        renderFolders();
        
        // Populate topic selects whenever folders change
        populateTopicDropdown('topic-select');
        populateTopicDropdown('study-topic-select');
    });

    // Listen to notes
    if (notesUnsubscribe) notesUnsubscribe();
    notesUnsubscribe = api.subscribeToNotes(uid, (notes) => {
        // [BONUS LOGIC] - Automated Duplicate Sweeper and Error Logging
        const uniqueSignatures = new Set();
        const duplicates = [];
        
        const cleanNotes = notes.filter(n => {
            // Create a compound signature of note Title + Raw Extracted Text
            const sig = `${n.title || ''}|${n.textContent || ''}`;
            if (sig !== '|' && uniqueSignatures.has(sig)) {
                duplicates.push(n.id);
                return false;
            }
            uniqueSignatures.add(sig);
            return true;
        });
        
        // Execute background purges on identified ghosts
        if (duplicates.length > 0) {
            console.warn(`[Notique Anti-Ghosting] Detected and queueing ${duplicates.length} duplicate entries for deletion.`);
            duplicates.forEach(id => {
                try {
                    window.FirebaseAPI.deleteNote(uid, id);
                } catch(err) {
                    console.error("Cleanup error on ", id, err);
                }
            });
        }
        
        AppState.notes = cleanNotes;
        renderNotes();
        
        // Populate topic selects whenever notes (tags) change
        populateTopicDropdown('topic-select');
        populateTopicDropdown('study-topic-select');
    });

    // Load Recall Sessions
    if (window.FirebaseAPI.subscribeToRecallSessions) {
        window.FirebaseAPI.subscribeToRecallSessions(uid, (sessions) => {
            renderRecallHistory(sessions);
        });
    }

    // Load Diary Metadata (Password Hash)
    api.loadDiaryMetadata(uid).then(metadata => {
        if (metadata) {
            AppState.diary.passwordHash = metadata.passwordHash;
        }
    });

    // Listen to Diary Entries
    if (diaryUnsubscribe) diaryUnsubscribe();
    diaryUnsubscribe = api.subscribeToDiary(uid, (entries) => {
        AppState.diary.entries = entries;
        if (AppState.diary.isUnlocked) {
            renderDiaryTimeline();
            if (AppState.diary.currentEntry) {
                // If the current entry was updated from another device, refresh the view
                const updated = entries.find(e => e.id === AppState.diary.currentEntry.id);
                if (updated) {
                    AppState.diary.currentEntry = updated;
                    // Note: We don't force openDiaryEntry to avoid overwriting user's local typing
                }
            }
        }
    });
};

// Called by auth-ui.js when user logs out
window.clearUserData = () => {
    if (notesUnsubscribe) notesUnsubscribe();
    if (foldersUnsubscribe) foldersUnsubscribe();
    if (profileUnsubscribe) profileUnsubscribe();
    if (diaryUnsubscribe) diaryUnsubscribe();
    
    AppState.notes = [];
    AppState.folders = [{ id: 'f_default', name: 'Personal' }];
    AppState.diary.entries = [];
    AppState.diary.passwordHash = null;
    lockDiary();
    
    renderFolders();
    renderNotes();
};

// Legacy local storage functions disabled
function loadNotes() {}
function saveNotes() {}
function loadDiary() {}
async function saveDiary() {
    if (!currentUser) return;
    // This now saves metadata if needed, entries are saved individually
    if (AppState.diary.passwordHash) {
        await window.FirebaseAPI.saveDiaryMetadata(currentUser.uid, { passwordHash: AppState.diary.passwordHash });
    }
}

function generateId() {
    return 'id_' + Math.random().toString(36).substr(2, 9);
}

// --- Mutations ---
async function createFolder() {
    if (!window.currentUser) return alert("Log in to create folders");
    const name = prompt("Enter folder name:");
    if (name && name.trim()) {
        try {
            await window.FirebaseAPI.createFolder(currentUser.uid, name.trim());
        } catch (e) {
            alert("Failed to create folder: " + e.message);
        }
    }
}

async function createOrUpdateNote(noteData) {
    if (!window.currentUser) return alert("Log in to save notes");
    try {
        const id = noteData.id;
        delete noteData.id; // Don't save ID inside the document
        
        if (id && !id.startsWith("id_")) {
            // Existing Firebase Note
            await window.FirebaseAPI.updateNote(window.currentUser.uid, id, noteData);
            return id;
        } else {
            // New Note
            const generatedId = await window.FirebaseAPI.createNote(window.currentUser.uid, noteData);
            return generatedId;
        }
    } catch (e) {
        console.error("Save note error:", e);
        showToast("Error saving note", "error");
        return null;
    }
}

async function deleteNote(id) {
    if (!window.currentUser) return;
    try {
        await window.FirebaseAPI.deleteNote(window.currentUser.uid, id);
        showToast("Note deleted successfully", "success");
    } catch (e) {
        showToast("Error deleting note", "error");
    }
}

async function togglePin(id) {
    if (!window.currentUser) return;
    const note = AppState.notes.find(n => n.id === id);
    if (note) {
        try {
            await window.FirebaseAPI.updateNote(window.currentUser.uid, id, { isPinned: !note.isPinned });
        } catch (e) {
            console.error(e);
        }
    }
}

// Expose functions to window for other modules (editor.js)
window.createFolder = createFolder;
window.createOrUpdateNote = createOrUpdateNote;
window.deleteNote = deleteNote;
window.togglePin = togglePin;
window.saveNotes = saveNotes;
window.renderNotes = renderNotes;
window.renderFolders = renderFolders;
window.showToast = showToast; // New

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <div class="toast-content">
            <i data-lucide="${type === 'success' ? 'check-circle' : 'alert-circle'}"></i>
            <span>${message}</span>
        </div>
    `;
    DOM.toastContainer.appendChild(toast);
    if(window.lucide) lucide.createIcons();

    // Trigger animation
    setTimeout(() => toast.classList.add('show'), 100);

    // Remove after 3s
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// --- Rendering ---
function renderFolders() {
    DOM.folderList.innerHTML = '';
    AppState.folders.forEach(f => {
        const d = document.createElement('div');
        d.className = 'folder-item';
        d.innerHTML = `<i data-lucide="folder"></i> ${f.name}`;
        d.addEventListener('click', () => {
            AppState.currentView = 'folder';
            AppState.currentFolder = f.id;
            DOM.navItems.forEach(n => n.classList.remove('active'));
            renderNotes();
        });
        DOM.folderList.appendChild(d);
    });
    lucide.createIcons();
}

function renderNotes() {
    let filteredNotes = AppState.notes;

    // Filter by search query
    if (AppState.searchQuery) {
        const query = AppState.searchQuery.toLowerCase();
        filteredNotes = filteredNotes.filter(n => 
            n.title.toLowerCase().includes(query) || 
            (n.textContent && n.textContent.toLowerCase().includes(query))
        );
    }

    // Filter by view
    if (AppState.currentView === 'favorites') {
        filteredNotes = filteredNotes.filter(n => n.isPinned);
    } else if (AppState.currentView === 'handwritten') {
        filteredNotes = filteredNotes.filter(n => n.noteType === 'handwriting');
    } else if (AppState.currentView === 'folder' && AppState.currentFolder) {
        filteredNotes = filteredNotes.filter(n => n.folderId === AppState.currentFolder);
    }

    // Sort: Pinned first, then by date descending
    filteredNotes.sort((a, b) => {
        if (a.isPinned === b.isPinned) {
            return b.updatedAt.getTime() - a.updatedAt.getTime();
        }
        return a.isPinned ? -1 : 1;
    });

    DOM.notesContainer.innerHTML = '';

    if (filteredNotes.length === 0) {
        DOM.emptyState.classList.remove('hidden');
    } else {
        DOM.emptyState.classList.add('hidden');
        filteredNotes.forEach(note => {
            const card = createNoteCard(note);
            DOM.notesContainer.appendChild(card);
        });
        lucide.createIcons(); // Re-initialize icons for new DOM elements
    }
}

function createNoteCard(note) {
    const div = document.createElement('div');
    div.className = `note-card ${note.isLocked ? 'locked-note' : ''}`;
    div.dataset.id = note.id;
    if (note.color && note.color !== 'default' && !note.isLocked) {
        div.style.backgroundColor = note.color;
    }

    if (note.isLocked) {
        div.innerHTML = `
            <i data-lucide="lock" class="locked-icon-large"></i>
            <h3 class="note-card-title">${note.title || 'Locked Note'}</h3>
            <span class="note-date" style="margin-top:auto">${formatDate(note.updatedAt)}</span>
        `;
    } else {
        const tagsHtml = note.tags && note.tags.length > 0 
            ? note.tags.map(t => `<span class="tag">${t}</span>`).join('') 
            : '';
            
        // Clean snippet
        const snippet = note.textContent ? note.textContent.substring(0, 150) + (note.textContent.length > 150 ? '...' : '') : 'Empty note';

        div.innerHTML = `
            <div class="note-card-header">
                <h3 class="note-card-title">${note.title || 'Untitled Note'}</h3>
                <button class="pin-icon ${note.isPinned ? 'pinned' : ''}" data-action="pin" title="${note.isPinned ? 'Unpin' : 'Pin'}">
                    <i data-lucide="pin"></i>
                </button>
            </div>
            <div class="note-card-snippet">${snippet}</div>
            <div class="note-card-footer">
                <div class="note-tags">${tagsHtml}</div>
                <span class="note-date">${formatDate(note.updatedAt)}</span>
            </div>
        `;
    }

    // Event listeners
    div.addEventListener('click', (e) => {
        if (e.target.closest('.pin-icon')) {
            togglePin(note.id);
            e.stopPropagation();
        } else {
            if (window.Editor) window.Editor.open(note);
        }
    });

    return div;
}

// --- Utils ---
function formatDate(date) {
    if (!date) return '';
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const icon = theme === 'dark' ? 'sun' : 'moon';
    DOM.themeToggle.innerHTML = `<i data-lucide="${icon}"></i>`;
    lucide.createIcons();
    localStorage.setItem('theme', theme);
}

// --- Event Listeners ---
function setupEventListeners() {
    // Theme
    DOM.themeToggle.addEventListener('click', () => {
        AppState.theme = AppState.theme === 'light' ? 'dark' : 'light';
        applyTheme(AppState.theme);
    });

    // Mobile Menu
    if (DOM.mobileMenuBtn) {
        DOM.mobileMenuBtn.addEventListener('click', toggleMobileSidebar);
    }
    if (DOM.sidebarOverlay) {
        DOM.sidebarOverlay.addEventListener('click', toggleMobileSidebar);
    }

    // Navigation
    DOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            DOM.navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
            
            AppState.currentView = item.dataset.view;
            
            // SECURITY: Always lock the diary when navigating away from any view
            if (typeof lockDiary === 'function') lockDiary();

            // Handle View Switching
            document.querySelectorAll('.view-content').forEach(view => view.classList.remove('active'));
            
             if(AppState.currentView === 'profile' || AppState.currentView === 'private-diary') {
                document.getElementById('view-profile').classList.add('active');
                
                // SECURITY: Reset internal profile view state on entry
                if (DOM.privateSpaceContent) DOM.privateSpaceContent.classList.add('hidden');
                const profileCard = document.querySelector('.profile-card');
                if (profileCard) profileCard.classList.remove('hidden');

                DOM.profileNameInput.value = AppState.userProfile.name;
                DOM.profileBioInput.value = AppState.userProfile.bio;

                // SPECIAL: If they clicked the direct Diary link, trigger the Enter Private mode
                if (AppState.currentView === 'private-diary' && DOM.enterPrivateBtn) {
                    DOM.enterPrivateBtn.click();
                }
            } else if(AppState.currentView === 'topic-summary') {
                document.getElementById('view-topic-summary').classList.add('active');
                populateTopicDropdown('topic-select');
            } else if(AppState.currentView === 'smart-study') {
                document.getElementById('view-smart-study').classList.add('active');
                populateTopicDropdown('study-topic-select');
            } else if(AppState.currentView === 'concept-check') {
                document.getElementById('view-concept-check').classList.add('active');
                populateTopicDropdown('recall-topic-select');
            } else if(AppState.currentView === 'test') {
                document.getElementById('view-test').classList.add('active');
                if (window.TestYourself) window.TestYourself.onViewOpen();
            } else {
                document.getElementById('view-dashboard').classList.add('active');
                if(AppState.currentView === 'dashboard') {
                    document.querySelector('#view-dashboard .welcome-section').style.display = 'block';
                } else {
                    document.querySelector('#view-dashboard .welcome-section').style.display = 'none';
                }
                renderNotes();
            }

            if (window.innerWidth <= 768 && DOM.sidebar && DOM.sidebar.classList.contains('open')) {
                toggleMobileSidebar();
            }
        });
    });

    // --- CONTINUED EVENT LISTENERS ---
    DOM.newFolderBtn.addEventListener('click', createFolder);

    // Search
    DOM.searchInput.addEventListener('input', (e) => {
        AppState.searchQuery = e.target.value;
        renderNotes();
    });

    // New Note
    DOM.newNoteBtn.addEventListener('click', () => {
        if (window.Editor) window.Editor.open();
    });

    // New Notebook Dropdown
    const newNotebookBtn = document.getElementById('new-notebook-btn');
    const newNotebookDropdown = document.getElementById('new-notebook-dropdown');
    
    if (newNotebookBtn) {
        newNotebookBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            newNotebookDropdown.classList.toggle('hidden');
        });
    }

    // Header Style Selection
    document.querySelectorAll('#new-notebook-dropdown .style-option').forEach(opt => {
        opt.addEventListener('click', (e) => {
            const style = e.currentTarget.dataset.style;
            if (window.Editor) window.Editor.openHandwriting(style);
            newNotebookDropdown.classList.add('hidden');
        });
    });

    // Close dropdown on outside click
    document.addEventListener('click', () => {
        if (newNotebookDropdown) newNotebookDropdown.classList.add('hidden');
        const hSubmenu = document.getElementById('handwritten-submenu');
        // We don't necessarily hide the sidebar submenu on click outside, 
        // usually it stays open if the section is active.
    });

    // Sidebar Submenu Creation
    document.querySelectorAll('.nav-submenu-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const style = e.currentTarget.dataset.style;
            if (window.Editor) window.Editor.openHandwriting(style);
        });
    });

    const hViewBtn = document.getElementById('handwritten-view-btn');
    const hSubmenu = document.getElementById('handwritten-submenu');
    
    if (hViewBtn && hSubmenu) {
        hViewBtn.addEventListener('click', (e) => {
            // View switching already handled, but we ensure submenu state
            hSubmenu.classList.toggle('hidden', false); // Always show when clicked
        });
    }

    // Auto-collapse logic when changing views
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.dataset.view !== 'handwritten' && hSubmenu) {
                hSubmenu.classList.add('hidden');
            } else if (btn.dataset.view === 'handwritten' && hSubmenu) {
                hSubmenu.classList.remove('hidden');
            }
        });
    });

    // Generate Topic Summary & Smart Study
    const genTopicBtn = document.getElementById('generate-topic-summary-btn');
    if (genTopicBtn) genTopicBtn.addEventListener('click', generateTopicSummary);
    
    const genStudyBtn = document.getElementById('generate-study-btn');
    if (genStudyBtn) genStudyBtn.addEventListener('click', generateSmartStudy);
    
    if (DOM.saveStudyBtn) {
        DOM.saveStudyBtn.addEventListener('click', saveStudyToNotes);
    }

    // Smart Study Tab Switching
    document.querySelectorAll('.study-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.study-tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.study-content-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
        });
    });

    // Profile Events
    if (DOM.saveProfileBtn) {
        DOM.saveProfileBtn.addEventListener('click', async () => {
             if (!window.currentUser) return;
            const newProfile = {
                name: DOM.profileNameInput.value.trim() || 'User',
                bio: DOM.profileBioInput.value.trim() || 'Note taking enthusiast'
            };
            AppState.userProfile.name = newProfile.name;
            AppState.userProfile.bio = newProfile.bio;
            try {
                await window.FirebaseAPI.saveProfile(window.currentUser.uid, newProfile);
                syncProfileUI();
                showToast("Profile updated successfully!");
            } catch (e) {
                showToast("Error saving profile", "error");
            }
        });
    }

    if (DOM.avatarUploader) {
        DOM.avatarUploader.addEventListener('click', () => DOM.avatarInput.click());
        DOM.avatarInput.addEventListener('change', (e) => {
            if (!window.currentUser) return;
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = async function(event) {
                    AppState.userProfile.avatar = event.target.result;
                    try {
                        await window.FirebaseAPI.saveProfile(window.currentUser.uid, { avatar: AppState.userProfile.avatar });
                        syncProfileUI();
                        showToast("Avatar updated!");
                    } catch (err) {
                        showToast("Failed to upload avatar", "error");
                    }
                };
                reader.readAsDataURL(file);
            }
        });
    }

    if (DOM.resetDataBtn) {
        DOM.resetDataBtn.addEventListener('click', () => {
            if (confirm("CRITICAL: This will delete ALL your notes, folders, and profile forever. Proceed?")) {
                localStorage.clear();
                window.location.reload();
            }
        });
    }

    if (DOM.sidebarProfileBtn) {
        DOM.sidebarProfileBtn.addEventListener('click', () => {
            // Trigger a click on the actual nav item to reuse logic
            const profileNavItem = Array.from(DOM.navItems).find(n => n.dataset.view === 'profile');
            if (profileNavItem) profileNavItem.click();
        });
    }

    if (DOM.headerProfileBtn) {
        DOM.headerProfileBtn.addEventListener('click', () => {
            const profileNavItem = Array.from(DOM.navItems).find(n => n.dataset.view === 'profile');
            if (profileNavItem) profileNavItem.click();
        });
    }

    const logoutBtn = document.getElementById('sign-out-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            if(confirm("Are you sure you want to sign out?")) {
                if(window.signOutUser) window.signOutUser();
            }
        });
    }
} // END setupEventListeners

function toggleMobileSidebar() {
    if (!DOM.sidebar) return;
    DOM.sidebar.classList.toggle('open');
    DOM.sidebarOverlay.classList.toggle('hidden');
    
    // Force icon refresh to ensure shield-lock and user icons appear correctly on handsets
    if (window.lucide) lucide.createIcons();
}

// --- Topic Analysis Helper ---
function analyzeNotesContent(notes, topicName = 'this topic') {
    let allText = notes.map(n => {
        if (n.textContent) return n.textContent;
        const temp = document.createElement('div');
        temp.innerHTML = n.content || '';
        return temp.innerText || temp.textContent || '';
    }).join(' ');

    // Normalize text
    const cleanText = allText.replace(/\s+/g, ' ').trim();
    const sentences = cleanText.match(/[^.!?]+([.!?]+|$)/g) || [cleanText];
    
    // Extract keywords (longer words, minus common stop words)
    const stopWords = new Set(['about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'here', 'how', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more', 'most', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves']);
    
    const words = cleanText.toLowerCase().replace(/[^\w\s]/g, '').split(/\s+/);
    const freq = {};
    words.forEach(w => {
        if (w.length > 3 && !stopWords.has(w)) {
            freq[w] = (freq[w] || 0) + 1;
        }
    });
    
    const sortedWords = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
    const keywords = sortedWords.slice(0, 12);
    
    // Find definition-like sentences (Cleanup prefixes)
    const definitions = sentences.filter(s => {
        const lower = s.toLowerCase();
        return (lower.includes(' is ') || lower.includes(' are ') || lower.includes('refers to') || lower.includes('means')) && s.length < 200;
    }).map(s => s.trim().replace(/^(meaning|refers to|note|is)\s*:\s*/i, '')).slice(0, 6);
    
    // Find key points (Cleanup prefixes)
    const keyPoints = sentences.filter(s => {
        const lower = s.toLowerCase();
        return (lower.includes('important') || lower.includes('remember') || lower.includes('key') || lower.includes('critical') || lower.includes('note:')) && s.length < 200;
    }).map(s => s.trim().replace(/^(important|remember|key|critical|note)\s*:\s*/i, '')).slice(0, 6);

    // Synthesis for Summary
    let synthesisSentence = (definitions.length > 0 ? definitions[0] : sentences[0]).trim();
    
    // --- SMART REPETITION GUARD ---
    const normalize = (str) => str.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedSynthesis = normalize(synthesisSentence);

    const remainingSentences = sentences.filter(s => normalize(s) !== normalizedSynthesis);
    
    // 2. Score sentences by keyword density (Top 5 keywords)
    const topKeywords = keywords.slice(0, 5);
    const scoredSentences = remainingSentences.map(s => {
        const lowerS = s.toLowerCase();
        let score = 0;
        topKeywords.forEach(k => { if (lowerS.includes(k)) score += 2; }); // Keywords are heavy
        if (s.length > 60 && s.length < 250) score += 1; // Prefer medium-long useful sentences
        return { text: s.trim(), score };
    });

    // 3. Sort by score and take up to 12 strongest sentences
    const explanationSentences = scoredSentences
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map(obj => obj.text);

    // 4. Fallback if no strong sentences found
    let explanation = explanationSentences.join(' ');
    if (explanation.length < 50 && remainingSentences.length > 0) {
        explanation = remainingSentences.slice(0, 8).join(' ');
    }
    
    // --- EXAM QUESTION GENERATION ---
    const examQuestions = [];
    if (keywords.length > 1) {
        examQuestions.push(`Explain the fundamental relationship between <strong>${keywords[0]}</strong> and <strong>${keywords[1]}</strong> in the context of ${topicName}.`);
    }
    if (keyPoints.length > 0) {
        const kp = keyPoints[0].split(/[.,]/)[0].toLowerCase();
        examQuestions.push(`Why is the concept of "<strong>${kp}</strong>" considered critical to mastering this topic?`);
    }
    if (definitions.length > 0) {
        const defTerm = keywords[0] || topicName;
        examQuestions.push(`Based on your notes, how would you define <strong>${defTerm}</strong> to a beginner?`);
    }

    return {
        allText,
        sentences,
        keywords,
        definitions,
        keyPoints,
        examQuestions,
        synthesis: synthesisSentence,
        explanation: explanation.trim()
    };
}

function sanitizeMermaidLabel(text) {
    if (!text) return "Node";
    // Remove characters that break mermaid syntax and wrap in quotes
    return `"${text.replace(/["()]/g, '').trim()}"`;
}

// --- Topic Summaries & Explanations ---
function populateTopicDropdown(selectId) {
    const select = document.getElementById(selectId);
    if(!select) return;
    
    select.innerHTML = '<option value="">Select a Topic...</option>';
    
    // Add Folders
    if (AppState.folders.length > 0) {
        const folderGroup = document.createElement('optgroup');
        folderGroup.label = "Folders";
        AppState.folders.forEach(f => {
            const opt = document.createElement('option');
            opt.value = `folder:${f.id}`;
            opt.textContent = f.name;
            folderGroup.appendChild(opt);
        });
        select.appendChild(folderGroup);
    }
    
    // Add Tags
    const tags = new Set();
    AppState.notes.forEach(n => {
        if(n.tags) n.tags.forEach(t => tags.add(t));
    });
    
    if (tags.size > 0) {
        const tagGroup = document.createElement('optgroup');
        tagGroup.label = "Tags";
        tags.forEach(t => {
            const opt = document.createElement('option');
            opt.value = `tag:${t}`;
            opt.textContent = t;
            tagGroup.appendChild(opt);
        });
        select.appendChild(tagGroup);
    }
}

function generateTopicSummary() {
    const select = DOM.topicSelect;
    const output = DOM.topicSummaryOutput;
    const value = select.value;
    
    if (!value) {
        alert("Please select a topic to summarize.");
        return;
    }
    
    // Filter notes
    let topicNotes = [];
    let topicName = "";
    if (value.startsWith('folder:')) {
        const fId = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.folderId === fId || (fId === 'f_default' && !n.folderId));
        const folder = AppState.folders.find(f => f.id === fId);
        topicName = folder ? folder.name : "Folder";
    } else if (value.startsWith('tag:')) {
        const tag = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.tags && n.tags.includes(tag));
        topicName = tag;
    }
    
    if (topicNotes.length === 0) {
        output.style.display = 'block';
        output.innerHTML = `<p style="color:var(--text-muted)">No notes found for "${topicName}".</p>`;
        return;
    }
    
    // Output loading state
    output.style.display = 'block';
    output.innerHTML = `<p><i data-lucide="sparkles" class="pulse-animation"></i> Generating cohesive summary for <strong>${topicName}</strong>...</p>`;
    if(window.lucide) lucide.createIcons();
    
    // Generate content analysis
    setTimeout(() => {
        const analysis = analyzeNotesContent(topicNotes, topicName);
        const { synthesis, explanation } = analysis;

        output.innerHTML = `
            <div style="display:flex; align-items:center; gap:12px; margin-bottom:24px;">
                <div style="width:4px; height:32px; background:var(--grad-sunrise); border-radius:10px;"></div>
                <h3 style="margin:0; font-size:1.4rem; color:var(--text-main);">${topicName}</h3>
            </div>
            
            <section class="summary-section" style="margin-bottom:30px;">
                <h4 style="font-size:0.85rem; text-transform:uppercase; letter-spacing:1px; color:var(--primary); margin-bottom:12px; opacity:0.8;">Executive Summary</h4>
                <p style="font-size:1.15rem; line-height:1.6; font-weight:500; color:var(--text-main); margin:0;">
                    ${synthesis || "Based on the collected notes, there is a focus on " + topicName + "."}
                </p>
            <div class="explanation-section" style="padding:24px; background:rgba(255,142,83,0.03); border-radius:16px; border:1px solid rgba(255,142,83,0.1); margin-bottom:20px;">
                <h4 style="font-size:0.85rem; text-transform:uppercase; letter-spacing:1px; color:var(--text-muted); margin-bottom:12px;">Detailed Explanation</h4>
                <p style="line-height:1.8; color:var(--text-main); margin:0; font-size:1.05rem;">
                    ${explanation || "No detailed supporting information was identified in the source notes to expand on this topic."}
                </p>
            </div>

            <div class="highlights-section">
                <h4 style="font-size:0.85rem; text-transform:uppercase; letter-spacing:1px; color:var(--primary); margin-bottom:12px; opacity:0.8;">Key Concept Highlights</h4>
                <ul style="margin:0; padding-left:20px; color:var(--text-main); line-height:1.8;">
                    ${[...analysis.definitions.slice(0, 3), ...analysis.keyPoints.slice(0, 3)].map(point => `
                        <li style="margin-bottom:8px;">${point}</li>
                    `).join('')}
                    ${(analysis.definitions.length + analysis.keyPoints.length === 0) ? `<li style="color:var(--text-muted); font-style:italic;">No specific definitions or key points identified.</li>` : ''}
                </ul>
            </div>
            
            <div style="margin-top:24px; text-align:right;">
                <span style="font-size:0.75rem; color:var(--text-muted); opacity:0.6;">AI Derived Insight • Notique Synthesis Engine</span>
            </div>
        `;
    }, 1200);
}

function generateSmartStudy() {
    const select = DOM.studyTopicSelect;
    const container = DOM.studyResultContainer;
    const notesOutput = DOM.studyNotesOutput;
    const flowchartContainer = DOM.flowchartContainer;
    const mindmapContainer = DOM.mindmapContainer;
    const value = select.value;
    
    if (!value) {
        alert("Please select a topic to study.");
        return;
    }
    
    // Filter notes
    let topicNotes = [];
    let topicName = "";
    if (value.startsWith('folder:')) {
        const fId = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.folderId === fId || (fId === 'f_default' && !n.folderId));
        const folder = AppState.folders.find(f => f.id === fId);
        topicName = folder ? folder.name : "Folder";
    } else if (value.startsWith('tag:')) {
        const tag = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.tags && n.tags.includes(tag));
        topicName = tag;
    }
    
    if (topicNotes.length === 0) {
        container.style.display = 'block';
        notesOutput.innerHTML = `<p style="color:var(--text-muted)">No notes found for "${topicName}".</p>`;
        return;
    }
    
    // Loading state
    container.style.display = 'block';
    notesOutput.innerHTML = `<p><i data-lucide="brain-circuit" class="pulse-animation"></i> Analyzing ${topicNotes.length} notes and synthesizing <strong>${topicName}</strong> Mastery...</p>`;
    if(window.lucide) lucide.createIcons();
    
    // Content Analysis for Study Guide
    setTimeout(() => {
        const analysis = analyzeNotesContent(topicNotes, topicName);
        const { keywords, definitions, keyPoints, sentences } = analysis;

        // Structured Mastery Chronicle
        let htmlContent = `
            <div class="study-notes">
                <div style="display:flex; align-items:center; gap:12px; margin-bottom:24px;">
                    <div style="width:4px; height:40px; background:var(--grad-sunrise); border-radius:10px;"></div>
                    <h2 style="margin:0; font-size:1.8rem; color:var(--text-main);">${topicName}: Mastery Chronicle</h2>
                </div>
                
                <section style="margin-bottom:32px;">
                    <h3 style="color:var(--primary); font-size:1.1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:16px;">I. Foundations & Essence</h3>
                    <p style="font-size:1.1rem; line-height:1.7;">${definitions[0] || "Your notes establish a foundational understanding of " + topicName + "."}</p>
                    <p style="font-size:1.1rem; line-height:1.7;">${definitions[1] || ""}</p>
                </section>

                <section style="margin-bottom:32px; padding:24px; background:rgba(255,142,83,0.03); border-radius:16px; border:1px solid rgba(255,142,83,0.1);">
                    <h3 style="color:var(--text-muted); font-size:1.1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:16px;">II. Conceptual Deep Dive</h3>
                    <div style="column-count: 1; column-gap: 30px; line-height:1.8;">
                        ${sentences.slice(0, 6).join(' ')}
                    </div>
                </section>

                <section style="margin-bottom:32px;">
                    <h3 style="color:var(--primary); font-size:1.1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:16px;">III. Mastery Pillars</h3>
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px;">
                        ${[...definitions.slice(0, 3), ...keyPoints.slice(0, 3)].map(point => `
                            <div style="padding:16px; border-left:3px solid var(--primary); background:var(--bg-main); font-size:0.95rem; line-height:1.6; box-shadow: 0 4px 15px rgba(0,0,0,0.02); border-radius: 0 8px 8px 0;">
                                ${point}
                            </div>
                        `).join('')}
                        ${(definitions.length + keyPoints.length === 0) ? keywords.slice(0, 3).map(k => `
                            <div style="padding:16px; border-left:3px solid var(--text-muted); background:var(--bg-main); font-size:0.95rem; line-height:1.6; opacity:0.8;">
                                <strong>${k.toUpperCase()}:</strong> Fundamental concept identified within your study notes.
                            </div>
                        `).join('') : ''}
                    </div>
                </section>

                <section style="margin-bottom:32px; padding:24px; background:rgba(99,102,241,0.04); border-radius:16px; border:1px solid rgba(99,102,241,0.1);">
                    <h3 style="color:var(--text-muted); font-size:1.1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:16px;"><i data-lucide="help-circle" style="vertical-align:middle; width:18px; margin-right:8px;"></i> IV. Exam Corner (Mock Questions)</h3>
                    <ul style="margin:0; padding-left:20px; color:var(--text-main); line-height:1.8;">
                        ${analysis.examQuestions.map(q => `
                            <li style="margin-bottom:12px; font-weight:500;">${q}</li>
                        `).join('')}
                        ${analysis.examQuestions.length === 0 ? `<li>Review the relationship between all identified key terms.</li>` : ''}
                    </ul>
                </section>

                <section style="margin-bottom:32px;">
                    <h3 style="color:var(--primary); font-size:1.1rem; text-transform:uppercase; letter-spacing:1px; margin-bottom:16px;">V. Technical Glossary</h3>
                    <div style="display: flex; flex-direction: column; gap: 12px;">
                        ${keywords.slice(0, 5).map((k, i) => `
                            <div style="display:flex; align-items:flex-start; gap:12px; padding:12px; background:var(--bg-main); border-radius:8px;">
                                <span style="font-weight:700; color:var(--primary); min-width:80px; text-transform:capitalize;">${k}:</span>
                                <span style="color:var(--text-muted); line-height:1.5;">${definitions[i] || "Refer to the Deep Dive section for contextual usage of this term."}</span>
                            </div>
                        `).join('')}
                    </div>
                </section>

                <div style="margin-top:40px; text-align:right;">
                    <span style="font-size:0.75rem; color:var(--text-muted); opacity:0.6;">Synthesized Mastery Guide • ${new Date().toLocaleDateString()}</span>
                </div>
            </div>
        `;
        
        notesOutput.innerHTML = htmlContent;
        if(window.lucide) lucide.createIcons();

        // Generate Visuals (Flowchart & Mind Map)
        const flowId = "flow-" + Date.now();
        const mindId = "mind-" + Date.now();
        
        flowchartContainer.innerHTML = `<div id="${flowId}" style="display:flex; justify-content:center;"></div>`;
        mindmapContainer.innerHTML = `<div id="${mindId}" style="display:flex; justify-content:center;"></div>`;

        // Wait for DOM to settle
        setTimeout(() => {
            // Flowchart Definition
            let flowDef = `graph TD\n    Start(${sanitizeMermaidLabel(topicName)}) --> Process{Analysis}\n    Process --> Concept1(${sanitizeMermaidLabel(keywords[0] || 'Core')})\n    Process --> Concept2(${sanitizeMermaidLabel(keywords[1] || 'Context')})\n    Concept1 --> Synthesis(${sanitizeMermaidLabel('Synthesis')})\n    Concept2 --> Synthesis\n    Synthesis --> Mastery(${sanitizeMermaidLabel('Final Mastery')})`;
            
            // Mind Map Definition
            let mindDef = `mindmap\n  root((${sanitizeMermaidLabel(topicName)}))\n`;
            topicNotes.slice(0, 6).forEach(n => {
                mindDef += `    ${sanitizeMermaidLabel(n.title || 'Note')}\n`;
            });
            if (keywords.length > 0) {
                mindDef += `    Key_Terms\n`;
                keywords.slice(0, 4).forEach(k => {
                    mindDef += `      ${sanitizeMermaidLabel(k)}\n`;
                });
            }

            if(window.mermaid) {
                try {
                    mermaid.initialize({ 
                        startOnLoad: false, 
                        theme: 'base', 
                        securityLevel: 'loose',
                        themeVariables: { 
                            primaryColor: '#FFF4F0', 
                            primaryTextColor: '#333', 
                            primaryBorderColor: '#FF8E53', 
                            lineColor: '#FF8E53',
                            secondaryColor: '#FF8E53'
                        } 
                    });
                    
                    // Render Flowchart
                    mermaid.render(flowId + '-svg', flowDef).then(({svg}) => {
                        const el = document.getElementById(flowId);
                        if (el) el.innerHTML = svg;
                    }).catch(err => console.error("Flowchart Error:", err));
                    
                    // Render Mindmap
                    mermaid.render(mindId + '-svg', mindDef).then(({svg}) => {
                        const el = document.getElementById(mindId);
                        if (el) el.innerHTML = svg;
                    }).catch(err => console.error("Mindmap Error:", err));
                } catch (e) {
                    console.error("Mermaid Init/Render Error", e);
                }
            }
            
            // Store for saving
            AppState.lastGeneratedStudy = {
                topic: topicName,
                content: htmlContent,
                flowDef: flowDef,
                mindDef: mindDef
            };
        }, 300);
    }, 2500);
}

function saveStudyToNotes() {
    if(!AppState.lastGeneratedStudy) return;
    
    const study = AppState.lastGeneratedStudy;
    const noteId = generateId();
    
    const noteData = {
        id: noteId,
        title: `📚 Study Guide: ${study.topic}`,
        content: study.content,
        textContent: `Comprehensive study guide for ${study.topic}. Includes detailed notes, tables, and visualization data.`,
        tags: ['Smart Study', 'Research'],
        updatedAt: new Date(),
        isPinned: false,
        folderId: 'f_default' // Save to Personal by default
    };
    
    createOrUpdateNote(noteData);
    showToast("Study Guide saved to Notes!");
    
    // Optional: Switch to notes view
    setTimeout(() => {
        const notesNavItem = Array.from(DOM.navItems).find(n => n.dataset.view === 'notes');
        if (notesNavItem) notesNavItem.click();
    }, 1500);
}

window.analyzeRecallSession = async function() {
    const topicSelect = document.getElementById('recall-topic-select');
    const textInput = document.getElementById('recall-text-input');
    const placeholder = document.getElementById('recall-feedback-placeholder');
    const results = document.getElementById('recall-feedback-results');
    
    const coveredList = document.getElementById('covered-points-list');
    const missedList = document.getElementById('missed-points-list');
    const mistakesList = document.getElementById('mistakes-list');

    const value = topicSelect.value;
    const userText = textInput.value.trim();

    if (!value || !userText) {
        alert("Please select a topic and provide an explanation first.");
        return;
    }

    // Filter notes for the selected topic
    let topicNotes = [];
    let topicName = "Practice Session";
    if (value.startsWith('folder:')) {
        const id = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.folderId === id || (id === 'f_default' && !n.folderId));
        const folder = AppState.folders.find(f => f.id === id);
        topicName = folder ? folder.name : "this topic";
    } else {
        const tag = value.split(':')[1];
        topicNotes = AppState.notes.filter(n => n.tags && n.tags.includes(tag));
        topicName = tag;
    }

    const analysis = analyzeNotesContent(topicNotes, topicName);
    const { keywords, definitions, keyPoints } = analysis;

    const userTextLower = userText.toLowerCase();
    
    // 1. Identify Covered Points
    const covered = keywords.filter(k => userTextLower.includes(k));
    
    // 2. Identify Missed Points
    const missed = keywords.filter(k => !userTextLower.includes(k)).slice(0, 5);
    const missedDefinitions = definitions.filter(d => {
        const term = d.split(' ')[0].toLowerCase();
        return !userTextLower.includes(term);
    }).slice(0, 3);

    // 3. Identify Potential Mistakes/Confusion (Basic)
    const mistakes = [];
    // Check if user mentions keywords from OTHER topics (topics they have notes for but not the current one)
    const otherKeywords = new Set();
    AppState.notes.forEach(n => {
        if (!topicNotes.includes(n)) {
            const words = (n.title || "").toLowerCase().split(' ');
            words.forEach(w => { if(w.length > 4) otherKeywords.add(w); });
        }
    });

    otherKeywords.forEach(ok => {
        if (userTextLower.includes(ok) && !keywords.includes(ok)) {
            mistakes.push(`You mentioned <strong>"${ok}"</strong>, which seems more related to other notes than this topic.`);
        }
    });

    if (userText.length < 50) mistakes.push("Your explanation is quite short. Try to elaborate more for better feedback.");

    // Render UI
    placeholder.classList.add('hidden');
    results.classList.remove('hidden');

    coveredList.innerHTML = covered.map(c => `<li>${c}</li>`).join('') || '<li>No major keywords identified yet.</li>';
    missedList.innerHTML = [
        ...missed.map(m => `<li>Missing keyword: <strong>${m}</strong></li>`),
        ...missedDefinitions.map(md => `<li>Missing concept: <em>"${md.substring(0, 40)}..."</em></li>`)
    ].join('') || '<li>You covered all main points! Fantastic.</li>';
    
    mistakesList.innerHTML = mistakes.map(m => `<li>${m}</li>`).join('') || '<li>No obvious mistakes detected. Great job!</li>';

    // Auto-save the session to Firebase
    if (window.currentUser) {
        const sessionData = {
            topic: topicNotes[0]?.title || "Practice Session",
            userText: userText,
            feedback: {
                coveredCount: covered.length,
                missedCount: missed.length + missedDefinitions.length,
                mistakesCount: mistakes.length
            },
            audioBlobBase64: window.lastRecallAudioBlob ? await blobToBase64(window.lastRecallAudioBlob) : null
        };
        await window.FirebaseAPI.saveRecallSession(window.currentUser.uid, sessionData);
    }
};

async function blobToBase64(blob) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
    });
}

function renderRecallHistory(sessions) {
    const list = document.getElementById('recall-history-list');
    if (!list) return;
    
    list.innerHTML = sessions.length === 0 ? '<p style="color:var(--text-muted)">No practice sessions yet.</p>' : '';
    
    sessions.forEach(s => {
        const div = document.createElement('div');
        div.className = 'note-card';
        div.style.padding = '15px';
        div.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
                <h4 style="margin:0">${s.topic}</h4>
                <small style="color:var(--text-muted)">${new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric'}).format(s.timestamp)}</small>
            </div>
            <p style="font-size: 0.85rem; color: var(--text-muted); height: 40px; overflow: hidden;">${s.userText.substring(0, 80)}...</p>
            <div style="display: flex; gap: 8px; margin-top: 10px;">
                <span class="tag" style="background:#4CAF50">${s.feedback.coveredCount} Hits</span>
                <span class="tag" style="background:var(--primary)">${s.feedback.missedCount} Gaps</span>
            </div>
            ${s.audioBlobBase64 ? `<audio src="${s.audioBlobBase64}" controls style="width:100%; margin-top:10px; height:24px;"></audio>` : ''}
            <button class="btn-text" style="width:100%; margin-top:10px;" onclick="window.FirebaseAPI.deleteRecallSession(window.currentUser.uid, '${s.id}')">Delete</button>
        `;
        list.appendChild(div);
    });
}

// Remove old generateExplanation to keep it clean
// function generateExplanation() { ... }



function syncProfileUI() {
    if (!DOM.displayName) return;
    
    DOM.displayName.textContent = AppState.userProfile.name;
    DOM.displayBio.textContent = AppState.userProfile.bio;
    DOM.sidebarUserName.textContent = AppState.userProfile.name;
    
    const avatarSrc = AppState.userProfile.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(AppState.userProfile.name)}&background=FF8E53&color=fff`;
    DOM.profileAvatarImg.src = avatarSrc;
    DOM.sidebarAvatarImg.src = avatarSrc;
    if (DOM.headerAvatarImg) DOM.headerAvatarImg.src = avatarSrc;

    // Update Dashboard Greeting
    if (DOM.dashboardGreeting) {
        const hour = new Date().getHours();
        let intro = "Good evening";
        if(hour < 12) intro = "Good morning";
        else if(hour < 18) intro = "Good afternoon";
        
        DOM.dashboardGreeting.innerHTML = `<i data-lucide="sun"></i> ${intro}, ${AppState.userProfile.name}!`;
        lucide.createIcons();
    }
}

// --- Diary Mode Logic ---
function setupDiaryListeners() {
    DOM.enterPrivateBtn.addEventListener('click', () => {
        // Explicitly enforce locking before showing if not already unlocked
        if (!AppState.diary.isUnlocked) lockDiary();
        
        DOM.privateSpaceContent.classList.remove('hidden');
        const profileCard = document.querySelector('.profile-card');
        if (profileCard) profileCard.classList.add('hidden');
        
        if (!AppState.diary.passwordHash) {
            document.getElementById('lock-hint').textContent = "Set a new password for your Private Space";
            DOM.diaryUnlockBtn.textContent = "Set Password";
        } else {
            document.getElementById('lock-hint').textContent = "Enter your Private Space password";
            DOM.diaryUnlockBtn.textContent = "Unlock Diary";
        }
    });

    // SECURITY: Auto-lock when user switches tabs or applications
    window.addEventListener('blur', () => {
        if (AppState.diary.isUnlocked) {
            lockDiary();
            showToast("Diary locked for your privacy", "info");
        }
    });

    DOM.exitPrivateBtn.addEventListener('click', () => {
        DOM.privateSpaceContent.classList.add('hidden');
        document.querySelector('.profile-card').classList.remove('hidden');
        lockDiary();
    });

    DOM.diaryUnlockBtn.addEventListener('click', handleDiaryAuth);
    DOM.lockDiaryBtn.addEventListener('click', lockDiary);
    DOM.newDiaryBtn.addEventListener('click', createDiaryEntry);
    
    // Sticker Picker Listeners
    if (DOM.stickerPickerBtn) {
        DOM.stickerPickerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            DOM.stickerLibraryDropdown.classList.toggle('hidden');
        });

        // Close picker on outside click
        document.addEventListener('click', (e) => {
            if (DOM.stickerLibraryDropdown && !DOM.stickerLibraryDropdown.contains(e.target)) {
                DOM.stickerLibraryDropdown.classList.add('hidden');
            }
        });

        // Sticker selection
        DOM.stickerLibraryDropdown.addEventListener('click', (e) => {
            const btn = e.target.closest('.sticker-item-btn');
            const emoji = e.target.closest('.emoji-item');
            
            if (btn) {
                const type = btn.dataset.type;
                if (type === 'text') {
                    addStickerToEditor('text');
                } else if (type === 'image') {
                    DOM.stickerImageInput.click();
                }
                DOM.stickerLibraryDropdown.classList.add('hidden');
            } else if (emoji) {
                addStickerToEditor('emoji', emoji.dataset.emoji);
                DOM.stickerLibraryDropdown.classList.add('hidden');
            }
        });

        // Image sticker upload
        DOM.stickerImageInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    addStickerToEditor('image', event.target.result);
                };
                reader.readAsDataURL(file);
            }
        });
    }

    function addStickerToEditor(type, content = '') {
        if (window.Editor && window.Editor.currentNote) {
            window.addGenericSticker(
                window.Editor.currentNote, 
                DOM.editorStickersContainer, 
                false, 
                () => {
                    window.Editor.saveNote();
                    window.renderGenericStickers(
                        window.Editor.currentNote.stickers, 
                        DOM.editorStickersContainer, 
                        false, 
                        () => window.Editor.saveNote()
                    );
                },
                type,
                content
            );
        }
    }

    // Diary Sticker Picker Listeners
    if (DOM.diaryStickerPickerBtn) {
        DOM.diaryStickerPickerBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            DOM.diaryStickerLibraryDropdown.classList.toggle('hidden');
        });

        DOM.diaryStickerLibraryDropdown.addEventListener('click', (e) => {
            const btn = e.target.closest('.sticker-item-btn');
            const emoji = e.target.closest('.emoji-item');
            
            if (btn) {
                const type = btn.dataset.type;
                if (type === 'text') {
                    addStickerToDiary('text');
                } else if (type === 'image') {
                    DOM.diaryStickerImageInput.click();
                }
                DOM.diaryStickerLibraryDropdown.classList.add('hidden');
            } else if (emoji) {
                addStickerToDiary('emoji', emoji.dataset.emoji);
                DOM.diaryStickerLibraryDropdown.classList.add('hidden');
            }
        });

        DOM.diaryStickerImageInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    addStickerToDiary('image', event.target.result);
                };
                reader.readAsDataURL(file);
            }
        });
    }

    function addStickerToDiary(type, content = '') {
        if (!AppState.diary.currentEntry) {
            showToast("Open an entry to add a sticker!", "error");
            return;
        }
        window.addGenericSticker(
            AppState.diary.currentEntry, 
            DOM.stickersContainer, 
            true, 
            () => saveCurrentDiaryEntry(),
            type,
            content
        );
    }

    // Global Drag Listeners
    window.addEventListener('pointermove', handleStickerMove);
    window.addEventListener('pointerup', endStickerDrag);
    
    // Auto-save logic
    [DOM.diaryEntryTitle, DOM.diaryContentInput].forEach(el => {
        el.addEventListener('input', () => {
            DOM.diarySaveStatus.textContent = "Saving...";
            clearTimeout(window.diarySaveTimeout);
            window.diarySaveTimeout = setTimeout(saveCurrentDiaryEntry, 1000);
        });
    });

    DOM.moodBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            DOM.moodBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            saveCurrentDiaryEntry();
        });
    });

    DOM.deleteDiaryBtn.addEventListener('click', deleteCurrentDiaryEntry);

    // Diary Handwriting Toggle
    if (DOM.diaryHandwritingBtn) {
        DOM.diaryHandwritingBtn.addEventListener('click', () => {
            if (!AppState.diary.currentEntry) return;
            const entry = AppState.diary.currentEntry;
            entry.isHandwritingMode = !entry.isHandwritingMode;
            updateDiaryHandwritingUI();
            
            if (entry.isHandwritingMode) {
                // Initialize canvas for diary
                setTimeout(() => {
                    const canvasId = 'diary-canvas';
                    const wrapperId = 'diary-canvas-wrapper';
                    
                    // We need to inject the canvas if it doesn't exist
                    let canvasContainer = document.getElementById('diary-handwriting-container');
                    if (!canvasContainer) {
                        const paper = document.querySelector('.paper-page');
                        canvasContainer = document.createElement('div');
                        canvasContainer.id = 'diary-handwriting-container';
                        canvasContainer.className = 'handwriting-container';
                        canvasContainer.innerHTML = `
                            <div class="handwriting-toolbar" style="top:10px; right:10px; scale: 0.8;">
                                <div class="tool-group">
                                    <button class="tool-item active" id="diary-canvas-pen-btn"><i data-lucide="pen"></i></button>
                                    <button class="tool-item" id="diary-canvas-eraser-btn"><i data-lucide="eraser"></i></button>
                                </div>
                                <div class="divider"></div>
                                <div class="tool-group">
                                    <button class="tool-item" id="diary-canvas-undo-btn"><i data-lucide="undo-2"></i></button>
                                    <button class="tool-item" id="diary-canvas-clear-btn"><i data-lucide="trash-2"></i></button>
                                </div>
                            </div>
                            <div class="drawing-canvas-wrapper" id="${wrapperId}">
                                <div class="paper-sheet bg-lined" id="diary-paper-sheet" style="min-height: 800px;">
                                    <canvas id="${canvasId}" class="drawing-canvas"></canvas>
                                </div>
                            </div>
                        `;
                        paper.appendChild(canvasContainer);
                        lucide.createIcons();
                        
                        // Setup local listeners for diary canvas
                        document.getElementById('diary-canvas-pen-btn').addEventListener('click', (e) => {
                            window.HandwritingManager.setTool('pen');
                            document.querySelectorAll('#diary-handwriting-container .tool-item').forEach(b => b.classList.remove('active'));
                            e.currentTarget.classList.add('active');
                        });
                        document.getElementById('diary-canvas-eraser-btn').addEventListener('click', (e) => {
                            window.HandwritingManager.setTool('eraser');
                            document.querySelectorAll('#diary-handwriting-container .tool-item').forEach(b => b.classList.remove('active'));
                            e.currentTarget.classList.add('active');
                        });
                        document.getElementById('diary-canvas-undo-btn').addEventListener('click', () => window.HandwritingManager.undo());
                        document.getElementById('diary-canvas-clear-btn').addEventListener('click', () => window.HandwritingManager.clear());
                    }
                    
                    window.HandwritingManager.init('diary-canvas', 'diary-canvas-wrapper');
                    if(entry.handwritingData) {
                        const decryptedData = decryptDiaryText(entry.handwritingData);
                        window.HandwritingManager.loadData(decryptedData);
                    }
                }, 50);
            }
            saveCurrentDiaryEntry();
        });
    }
}

function updateDiaryHandwritingUI() {
    const entry = AppState.diary.currentEntry;
    const paper = document.querySelector('.paper-page');
    const toggle = DOM.diaryHandwritingBtn;
    
    if (entry && entry.isHandwritingMode) {
        paper.classList.add('handwriting-mode-active');
        if(toggle) toggle.classList.add('active');
    } else {
        paper.classList.remove('handwriting-mode-active');
        if(toggle) toggle.classList.remove('active');
    }
}

function handleDiaryAuth() {
    const pwd = DOM.diaryPasswordInput.value;
    if (!pwd) return;

    const hash = CryptoJS.SHA256(pwd).toString();

    if (!AppState.diary.passwordHash) {
        // Setup phase
        AppState.diary.passwordHash = hash;
        saveDiary();
        showToast("Private Space password set!", "success");
        unlockDiary(pwd);
    } else {
        if (AppState.diary.passwordHash === hash) {
            unlockDiary(pwd);
        } else {
            showToast("Incorrect password", "error");
            DOM.diaryPasswordInput.value = '';
        }
    }
}

function unlockDiary(pwd) {
    AppState.diary.isUnlocked = true;
    AppState.diary.sessionKey = pwd; // Use plain password as AES key locally for this session
    DOM.diaryLockScreen.classList.add('hidden');
    DOM.diaryWorkspace.classList.remove('hidden');
    DOM.diaryPasswordInput.value = '';
    renderDiaryTimeline();
}

function lockDiary() {
    AppState.diary.isUnlocked = false;
    AppState.diary.sessionKey = null;
    AppState.diary.currentEntry = null;
    
    // Clear the sensitive UI
    if (DOM.diaryTimeline) DOM.diaryTimeline.innerHTML = '';
    if (DOM.diaryCurrentDate) DOM.diaryCurrentDate.textContent = '--/--/----';
    if (DOM.diaryCurrentDay) DOM.diaryCurrentDay.textContent = '--------';
    if (DOM.diaryEntryTitle) DOM.diaryEntryTitle.value = '';
    if (DOM.diaryContentInput) DOM.diaryContentInput.value = '';
    
    // Reset element visibility - FORCE ORDER
    if (DOM.privateSpaceContent) DOM.privateSpaceContent.classList.add('hidden'); // Close the whole vault
    const profileCard = document.querySelector('.profile-card');
    if (profileCard) profileCard.classList.remove('hidden');

    if (DOM.diaryLockScreen) DOM.diaryLockScreen.classList.remove('hidden');
    if (DOM.diaryWorkspace) DOM.diaryWorkspace.classList.add('hidden');
    if (DOM.diaryEditor) DOM.diaryEditor.classList.add('hidden');
    if (DOM.diaryEditorPlaceholder) DOM.diaryEditorPlaceholder.classList.remove('hidden');
}

function renderDiaryTimeline() {
    DOM.diaryTimeline.innerHTML = '';
    
    // Sort entries by date descending
    const sorted = [...AppState.diary.entries].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    if (sorted.length === 0) {
        DOM.diaryTimeline.innerHTML = '<p style="text-align:center; color:var(--text-muted); padding:20px;">No entries yet.</p>';
        return;
    }

    sorted.forEach(entry => {
        const dateObj = new Date(entry.date);
        const div = document.createElement('div');
        div.className = `diary-entry-item ${AppState.diary.currentEntry?.id === entry.id ? 'active' : ''}`;
        
        // Month name for sidebar
        const month = dateObj.toLocaleString('en-US', { month: 'short' });
        const day = dateObj.getDate();

        div.innerHTML = `
            <div class="entry-item-header">
                <span style="font-weight:700;">${month} ${day}</span>
                <span>${entry.mood || ''}</span>
            </div>
            <div class="entry-item-title">${decryptDiaryText(entry.title) || 'Untitled Entry'}</div>
        `;
        div.addEventListener('click', () => openDiaryEntry(entry.id));
        DOM.diaryTimeline.appendChild(div);
    });
}

function openDiaryEntry(id) {
    const entry = AppState.diary.entries.find(e => e.id === id);
    if (!entry) return;

    AppState.diary.currentEntry = entry;
    
    DOM.diaryEditorPlaceholder.classList.add('hidden');
    DOM.diaryEditor.classList.remove('hidden');
    
    DOM.diaryEntryTitle.value = decryptDiaryText(entry.title);
    DOM.diaryContentInput.value = decryptDiaryText(entry.content);
    
    // Set Header Date and Day
    const dateObj = new Date(entry.date);
    DOM.diaryCurrentDate.textContent = dateObj.toLocaleDateString('en-GB'); // DD/MM/YYYY
    DOM.diaryCurrentDay.textContent = dateObj.toLocaleString('en-US', { weekday: 'long' });

    DOM.moodBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mood === entry.mood);
    });
    
    DOM.diarySaveStatus.textContent = "All changes saved";
    updateDiaryHandwritingUI();

    if (entry.isHandwritingMode) {
        // Reuse the logic from the button click
        setTimeout(() => {
            if (!document.getElementById('diary-handwriting-container')) {
                DOM.diaryHandwritingBtn.click(); // Force creation
                DOM.diaryHandwritingBtn.click(); // Toggle back
            } else {
                window.HandwritingManager.init('diary-canvas', 'diary-canvas-wrapper');
                if(entry.handwritingData) {
                    const decryptedData = decryptDiaryText(entry.handwritingData);
                    window.HandwritingManager.loadData(decryptedData);
                }
            }
        }, 100);
    }

    renderStickers();
    renderDiaryTimeline(); // Refresh active state
}

function renderGenericStickers(stickers, container, isEncrypted, onUpdate) {
    if (!container) return;
    container.innerHTML = '';
    
    if (!stickers) return;

    stickers.forEach(sticker => {
        const div = document.createElement('div');
        const type = sticker.type || 'text';
        div.className = `sticky-note type-${type} ${sticker.color || 'yellow'}`;
        div.style.left = sticker.x + 'px';
        div.style.top = sticker.y + 'px';
        div.style.zIndex = sticker.isPinned ? 250 : 300;
        if (sticker.rotation) div.style.transform = `rotate(${sticker.rotation}deg)`;

        let stickerContent = "";
        
        if (type === 'text') {
            const text = isEncrypted ? decryptDiaryText(sticker.text) : sticker.text;
            stickerContent = `
                <div class="drag-handle" title="Drag to move"><i data-lucide="grip-horizontal"></i></div>
                <textarea class="sticker-textarea" placeholder="Note...">${text || ''}</textarea>
            `;
        } else if (type === 'emoji') {
            stickerContent = `
                <div class="drag-handle emoji-drag-handle" title="Drag to move" style="position:absolute; inset:0; z-index:5; display:flex; align-items:flex-start; justify-content:center; padding-top:2px;">
                    <i data-lucide="grip-horizontal" style="width:12px; height:12px; opacity:0; transition: 0.2s;"></i>
                </div>
                <div class="sticker-emoji-display">${sticker.content}</div>
            `;
        } else if (type === 'image') {
            stickerContent = `
                <div class="drag-handle" title="Drag to move" style="background:rgba(255,255,255,0.8);"><i data-lucide="grip-horizontal" style="color:#000;"></i></div>
                <img src="${sticker.content}" alt="Sticker">
            `;
        }

        div.innerHTML = `
            ${stickerContent}
            <div class="sticker-footer">
                <div class="sticker-colors" style="${type !== 'text' ? 'display:none' : ''}">
                    <div class="color-dot yellow" data-color="yellow"></div>
                    <div class="color-dot pink" data-color="pink"></div>
                    <div class="color-dot blue" data-color="blue"></div>
                    <div class="color-dot green" data-color="green"></div>
                </div>
                <div class="sticker-actions">
                    <button class="sticker-btn pin-sticker" title="Pin/Unpin">
                        <i data-lucide="${sticker.isPinned ? 'pin-off' : 'pin'}"></i>
                    </button>
                    <button class="sticker-btn delete-sticker" title="Delete">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            </div>
        `;
        
        div.addEventListener('mousedown', () => {
            container.querySelectorAll('.sticky-note').forEach(s => s.style.zIndex = 200);
            div.style.zIndex = 300;
        });
        
        const textarea = div.querySelector('textarea');
        if (textarea) {
            textarea.addEventListener('input', () => {
                sticker.text = isEncrypted ? encryptDiaryText(textarea.value) : textarea.value;
                if (onUpdate) onUpdate();
            });
        }

        div.querySelector('.drag-handle').addEventListener('pointerdown', (e) => startStickerDrag(e, div, sticker, container, onUpdate));
        
        div.querySelectorAll('.color-dot').forEach(dot => {
            dot.addEventListener('click', () => {
                sticker.color = dot.dataset.color;
                div.className = `sticky-note ${sticker.color}`;
                if (onUpdate) onUpdate();
            });
        });

        div.querySelector('.pin-sticker').addEventListener('click', () => {
            sticker.isPinned = !sticker.isPinned;
            renderGenericStickers(stickers, container, isEncrypted, onUpdate);
            if (onUpdate) onUpdate();
        });

        div.querySelector('.delete-sticker').addEventListener('click', (e) => {
            e.stopPropagation();
            if(!confirm("Delete this sticker?")) return;
            const index = stickers.findIndex(s => s.id === sticker.id);
            if (index > -1) stickers.splice(index, 1);
            div.remove();
            if (onUpdate) onUpdate();
        });

        container.appendChild(div);
    });
    if (window.lucide) lucide.createIcons();
}

function addGenericSticker(target, container, isEncrypted, onUpdate, type = 'text', content = '') {
    if (!target) return;
    if (!target.stickers) target.stickers = [];
    
    const newSticker = {
        id: generateId(),
        type: type,
        content: content,
        text: type === 'text' ? (isEncrypted ? encryptDiaryText("") : "") : null,
        x: 50,
        y: 50,
        color: type === 'text' ? 'yellow' : 'transparent',
        rotation: (Math.random() * 8 - 4),
        isPinned: false
    };

    target.stickers.push(newSticker);
    renderGenericStickers(target.stickers, container, isEncrypted, onUpdate);
    if (onUpdate) onUpdate();
}

// Wrapper for Diary (backward compatibility if needed, but we'll use generic)
function renderStickers() {
    renderGenericStickers(
        AppState.diary.currentEntry?.stickers, 
        DOM.stickersContainer, 
        true, 
        () => saveCurrentDiaryEntry()
    );
}

function addSticker() {
    if (!AppState.diary.currentEntry) {
        showToast("Open an entry to add a sticky note!", "error");
        return;
    }
    addGenericSticker(
        AppState.diary.currentEntry, 
        DOM.stickersContainer, 
        true, 
        () => saveCurrentDiaryEntry()
    );
}

function startStickerDrag(e, el, sticker, container, onUpdate) {
    if (sticker.isPinned) return;
    activeSticker = { el, data: sticker, container, onUpdate };
    const rect = el.getBoundingClientRect();
    stickerOffset = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
    };
    el.style.transition = 'none';
    el.setPointerCapture(e.pointerId);
}

function handleStickerMove(e) {
    if (!activeSticker) return;
    
    const containerRect = activeSticker.container.getBoundingClientRect();
    let newX = e.clientX - containerRect.left - stickerOffset.x;
    let newY = e.clientY - containerRect.top - stickerOffset.y;

    // Bounds check
    const stickerWidth = activeSticker.el.offsetWidth;
    const stickerHeight = activeSticker.el.offsetHeight;
    
    newX = Math.max(0, Math.min(newX, containerRect.width - stickerWidth));
    newY = Math.max(0, newY); // Allow scrolling down

    activeSticker.el.style.left = newX + 'px';
    activeSticker.el.style.top = newY + 'px';
    
    activeSticker.data.x = newX;
    activeSticker.data.y = newY;
}

function endStickerDrag(e) {
    if (!activeSticker) return;
    activeSticker.el.style.transition = 'transform 0.2s ease, box-shadow 0.2s ease';
    if (activeSticker.onUpdate) activeSticker.onUpdate();
    activeSticker = null;
}

async function createDiaryEntry() {
    if (!window.currentUser) return;
    const newEntry = {
        date: new Date().toISOString(),
        title: encryptDiaryText("New Entry"),
        content: encryptDiaryText(""),
        mood: '✨',
        stickers: []
    };
    try {
        const id = await window.FirebaseAPI.createDiaryEntry(window.currentUser.uid, newEntry);
        // Real-time listener will populate AppState.diary.entries
        // We can open it immediately if it's there or just wait for the sync
        openDiaryEntry(id);
    } catch (e) {
        showToast("Failed to create entry", "error");
    }
}

async function saveCurrentDiaryEntry() {
    if (!AppState.diary.isUnlocked || !AppState.diary.sessionKey || !AppState.diary.currentEntry || !window.currentUser) {
        return;
    }

    const entry = AppState.diary.entries.find(e => e.id === AppState.diary.currentEntry.id);
    if (entry) {
        const encryptedTitle = encryptDiaryText(DOM.diaryEntryTitle.value);
        const encryptedContent = encryptDiaryText(DOM.diaryContentInput.value);
        
        if (encryptedTitle === null || encryptedContent === null) return;

        const activeMood = document.querySelector('.mood-btn.active');
        const mood = activeMood ? activeMood.dataset.mood : '✨';
        
        const updateData = {
            title: encryptedTitle,
            content: encryptedContent,
            mood: mood,
            stickers: entry.stickers || [],
            isHandwritingMode: entry.isHandwritingMode || false,
            handwritingData: entry.isHandwritingMode ? encryptDiaryText(window.HandwritingManager.getData()) : (entry.handwritingData || null)
        };

        try {
            await window.FirebaseAPI.updateDiaryEntry(window.currentUser.uid, entry.id, updateData);
            DOM.diarySaveStatus.textContent = "All changes saved";
        } catch (e) {
            DOM.diarySaveStatus.textContent = "Offline / Error";
        }
    }
}

async function deleteCurrentDiaryEntry() {
    if (!AppState.diary.currentEntry || !window.currentUser) return;
    if (!confirm("Delete this entry forever?")) return;

    try {
        await window.FirebaseAPI.deleteDiaryEntry(window.currentUser.uid, AppState.diary.currentEntry.id);
        AppState.diary.currentEntry = null;
        DOM.diaryEditor.classList.add('hidden');
        DOM.diaryEditorPlaceholder.classList.remove('hidden');
        showToast("Entry deleted", "success");
    } catch (e) {
        showToast("Failed to delete entry", "error");
    }
}

// Encryption Helpers for Diary
function encryptDiaryText(text) {
    if (!text) return "";
    if (!AppState.diary.sessionKey) return text;
    return CryptoJS.AES.encrypt(text, AppState.diary.sessionKey).toString();
}

function decryptDiaryText(cipherText) {
    if (!cipherText) return "";
    if (!AppState.diary.sessionKey) return "";
    try {
        const bytes = CryptoJS.AES.decrypt(cipherText, AppState.diary.sessionKey);
        return bytes.toString(CryptoJS.enc.Utf8);
    } catch(e) { return ""; }
}

// Initialize when DOM is ready
init();
