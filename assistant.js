/**
 * Notique Help Assistant
 * A premium AI-powered chatbot to guide users through the platform.
 */

const Assistant = (() => {
    // API Configuration
    const GROQ_API_KEY = "YOUR_GROQ_API_KEY_HERE";
    const API_URL = "https://api.groq.com/openai/v1/chat/completions";

    // System Prompt - Teaching the AI about Notique
    const SYSTEM_PROMPT = `
You are the Notique Help Assistant, a friendly and helpful guide for the Notique note-making platform.
Notique features:
1. Dashboard: Overview of notes.
2. All Notes: View and search all your captured ideas.
3. Handwritten Notes: Lined, Math, English, or Blank notebook styles for manual drawing/writing.
4. Topic Summaries: Combine multiple notes into one AI-generated summary.
5. Smart Study: Deep dive guides, flowcharts, and mind maps from your notes.
6. Recall & Refine: Active recall practice where you explain topics and get feedback.
7. Test Yourself: Generate custom tests (MCQ, Short, Long) from your notes with a timer.
8. Private Diary: A secure, password-protected space for daily journaling with stickers and mood tracking.
9. Folders: Organize notes into hierarchical folders.
10. Premium Editor: Support for voice-to-text, AI summarization, PDF export, stickers, and color coding.

Your goals:
- Help users navigate.
- Explain features step-by-step.
- Answer questions accurately.
- Suggest specific pages/buttons.

If a user asks how to do something, provide a clear, concise guide. 
If they seem lost, suggest using the 'Guide Mode' which you can trigger by saying "Let's start the tour".
Keep responses brief and formatted with markdown.
`;

    // State
    let isChatOpen = false;
    let isGuideMode = false;
    let lastInteractionTime = Date.now();
    let clickHistory = [];
    let currentLanguage = 'en';

    // Elements
    let container, trigger, chatWindow, chatBody, chatInput, sendBtn, closeBtn, minimizeBtn;

    const init = () => {
        createUI();
        attachEventListeners();
        setupConfusionDetection();
        addMessage('ai', "Hello! I'm your Notique Assistant. ☀️ How can I help you make the most of your notes today?");
        addSuggestions(['How to create a note?', 'Open Private Diary', 'Explain Smart Study', 'Start the tour']);
    };

    const createUI = () => {
        container = document.createElement('div');
        container.className = 'notique-assistant-container';
        container.innerHTML = `
            <div class="assistant-chat-window" id="assistant-chat-window">
                <div class="chat-header">
                    <div class="chat-header-info">
                        <img src="assets/notique-logo.png" alt="Notique">
                        <h3>Notique Assistant</h3>
                    </div>
                    <div class="chat-header-actions">
                        <button class="chat-header-btn" id="assistant-minimize" title="Minimize"><i data-lucide="minus"></i></button>
                        <button class="chat-header-btn" id="assistant-close" title="Close"><i data-lucide="x"></i></button>
                    </div>
                </div>
                <div class="chat-body" id="assistant-chat-body"></div>
                <div class="chat-footer">
                    <div class="chat-input-wrapper">
                        <input type="text" id="assistant-input" placeholder="Ask me anything...">
                    </div>
                    <button class="send-btn" id="assistant-send"><i data-lucide="send"></i></button>
                </div>
            </div>
            <button class="assistant-trigger" id="assistant-trigger">
                <i data-lucide="help-circle"></i>
                <div class="assistant-pulse"></div>
            </button>
            <div class="guide-overlay" id="guide-overlay"></div>
        `;
        document.body.appendChild(container);

        // Map elements
        trigger = document.getElementById('assistant-trigger');
        chatWindow = document.getElementById('assistant-chat-window');
        chatBody = document.getElementById('assistant-chat-body');
        chatInput = document.getElementById('assistant-input');
        sendBtn = document.getElementById('assistant-send');
        closeBtn = document.getElementById('assistant-close');
        minimizeBtn = document.getElementById('assistant-minimize');

        // Re-run Lucide
        if (window.lucide) window.lucide.createIcons();
    };

    const attachEventListeners = () => {
        trigger.addEventListener('click', toggleChat);
        closeBtn.addEventListener('click', toggleChat);
        minimizeBtn.addEventListener('click', toggleChat);

        sendBtn.addEventListener('click', handleUserInput);
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleUserInput();
        });

        // Global click listener for confusion detection
        document.addEventListener('click', (e) => {
            lastInteractionTime = Date.now();
            trackClick(e);
        });
    };

    const toggleChat = () => {
        isChatOpen = !isChatOpen;
        chatWindow.classList.toggle('active', isChatOpen);
        if (isChatOpen) {
            chatInput.focus();
            container.classList.add('chat-is-open');
        } else {
            container.classList.remove('chat-is-open');
        }
    };

    const handleUserInput = async () => {
        const query = chatInput.value.trim();
        if (!query) return;

        addMessage('user', query);
        chatInput.value = '';
        
        // Show typing indicator
        const typingId = showTypingIndicator();

        try {
            // Check for internal commands
            if (query.toLowerCase().includes('tour') || query.toLowerCase().includes('guide mode')) {
                removeTypingIndicator(typingId);
                startGuideMode();
                return;
            }

            const response = await fetchGroqResponse(query);
            removeTypingIndicator(typingId);
            addMessage('ai', response);
            
            // Contextual suggestions based on response
            detectKeywordSuggestions(query, response);
        } catch (error) {
            console.error("AI Assistant Error:", error);
            removeTypingIndicator(typingId);
            addMessage('ai', "I'm having a little trouble connecting right now. But don't worry! You can find most features in the sidebar on the left. Try clicking 'Dashboard' or 'All Notes' to get started.");
        }
    };

    const fetchGroqResponse = async (userQuery) => {
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${GROQ_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: "llama-3.3-70b-versatile",
                messages: [
                    { role: "system", content: SYSTEM_PROMPT },
                    { role: "user", content: userQuery }
                ],
                temperature: 0.7,
                max_tokens: 500
            })
        });

        const data = await response.json();
        return data.choices[0].message.content;
    };

    const addMessage = (sender, text) => {
        const bubble = document.createElement('div');
        bubble.className = `chat-bubble bubble-${sender}`;
        bubble.innerHTML = formatText(text);
        chatBody.appendChild(bubble);
        scrollToBottom();
    };

    const addSuggestions = (suggestions) => {
        const container = document.createElement('div');
        container.className = 'chat-suggestions';
        suggestions.forEach(text => {
            const chip = document.createElement('div');
            chip.className = 'suggestion-chip';
            chip.innerText = text;
            chip.onclick = () => {
                chatInput.value = text;
                handleUserInput();
            };
            container.appendChild(chip);
        });
        chatBody.appendChild(container);
        scrollToBottom();
    };

    const formatText = (text) => {
        // Simple markdown-ish bolding and line breaks
        return text
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');
    };

    const showTypingIndicator = () => {
        const id = 'typing-' + Date.now();
        const typing = document.createElement('div');
        typing.id = id;
        typing.className = 'chat-typing';
        typing.innerHTML = `
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
            <div class="typing-dot"></div>
        `;
        chatBody.appendChild(typing);
        scrollToBottom();
        return id;
    };

    const removeTypingIndicator = (id) => {
        const el = document.getElementById(id);
        if (el) el.remove();
    };

    const scrollToBottom = () => {
        chatBody.scrollTop = chatBody.scrollHeight;
    };

    // --- Guide Mode Logic ---
    const startGuideMode = () => {
        isGuideMode = true;
        addMessage('ai', "Brilliant! I'll take you on a quick tour of Notique. Follow the highlighted areas!");
        
        const tourSteps = [
            { el: '.sidebar', text: "This is your control center. You can navigate between Dashboard, Notes, and AI features here." },
            { el: '#new-note-btn', text: "Click here to create a quick text-based note." },
            { el: '#new-notebook-btn', text: "Interested in drawing? Use 'New Notebook' for handwritten styles." },
            { el: '.nav-item[data-view="private-diary"]', text: "Access your Private Diary here. It's password protected for your eyes only." },
            { el: '.search-bar', text: "Use the search bar to find any note instantly." },
            { el: '#theme-toggle', text: "Switch between light and dark modes to suit your mood." }
        ];

        let currentStep = 0;
        const overlay = document.getElementById('guide-overlay');
        overlay.classList.add('active');

        const runStep = () => {
            if (currentStep >= tourSteps.length) {
                overlay.classList.remove('active');
                isGuideMode = false;
                addMessage('ai', "That completes our tour! Feel free to ask more questions anytime.");
                return;
            }

            const step = tourSteps[currentStep];
            const target = document.querySelector(step.el);
            
            if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                target.classList.add('guide-highlight');
                addMessage('ai', step.text);
                
                setTimeout(() => {
                    target.classList.remove('guide-highlight');
                    currentStep++;
                    runStep();
                }, 4000);
            } else {
                currentStep++;
                runStep();
            }
        };

        runStep();
    };

    // --- Confusion Detection ---
    const setupConfusionDetection = () => {
        // Detect inactivity (3 minutes)
        setInterval(() => {
            if (!isChatOpen && (Date.now() - lastInteractionTime > 180000)) {
                offerHelp("You've been quiet for a while! Need help finding something?");
            }
        }, 60000);
    };

    const trackClick = (e) => {
        const now = Date.now();
        clickHistory.push({ time: now, target: e.target });
        
        // Keep only last 5 clicks within 10 seconds
        clickHistory = clickHistory.filter(c => now - c.time < 10000);

        if (clickHistory.length >= 5) {
            // Check if clicking same type of thing repeatedly or just frantic clicking
            const targets = clickHistory.map(c => c.target.className);
            const duplicates = targets.filter((t, index) => targets.indexOf(t) !== index);
            
            if (duplicates.length > 3 && !isChatOpen) {
                offerHelp("Looking for something specific? I can help you find any feature!");
            }
            clickHistory = []; // Reset
        }
    };

    const offerHelp = (text) => {
        if (isChatOpen) return;
        // Pulse the icon and show a small notification bubble or just auto-open
        trigger.classList.add('bounce');
        setTimeout(() => trigger.classList.remove('bounce'), 1000);
        
        // For premium feel, we could show a mini-peek, but let's just add to chat for now
    };

    // --- Keyword Navigation ---
    const detectKeywordSuggestions = (input, response) => {
        const lowerInput = input.toLowerCase();
        if (lowerInput.includes('diary') || lowerInput.includes('private')) {
            addSuggestions(['Go to Private Diary', 'How to lock notes?']);
        } else if (lowerInput.includes('note') || lowerInput.includes('create')) {
            addSuggestions(['Handwritten Notes', 'AI Summarization']);
        } else if (lowerInput.includes('summar') || lowerInput.includes('study')) {
            addSuggestions(['Generate Summary', 'Explain Mind Maps']);
        }
    };

    // External interface
    return {
        init,
        open: () => { if (!isChatOpen) toggleChat(); },
        sendMessage: (text) => {
            if (!isChatOpen) toggleChat();
            chatInput.value = text;
            handleUserInput();
        }
    };
})();

// Wait for DOM
document.addEventListener('DOMContentLoaded', () => {
    Assistant.init();
});
