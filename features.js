// features.js - Premium/Unique Features Pipeline

window.Features = (function() {
    const DOM = {
        voiceBtn: document.getElementById('voice-btn'),
        aiBtn: document.getElementById('ai-summarize-btn'),
        summaryContainer: document.getElementById('ai-summary-container'),
        summaryText: document.getElementById('ai-summary-text')
    };

    let isRecording = false;
    let recognition = null;

    function initVoiceToText() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn("Speech API not supported in this browser.");
            DOM.voiceBtn.style.display = 'none';
            return;
        }

        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event) => {
            let finalTranscript = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
                if (event.results[i].isFinal) {
                    finalTranscript += event.results[i][0].transcript;
                }
            }
            if (finalTranscript) {
                const editorDOM = window.Editor.getDOMVariables();
                // Append text safely
                document.execCommand('insertText', false, finalTranscript + ' ');
                window.Editor.triggerSave();
            }
        };

        recognition.onend = () => {
            isRecording = false;
            updateVoiceUI();
        };

        DOM.voiceBtn.addEventListener('click', toggleVoice);
    }

    function toggleVoice() {
        if (!recognition) return;
        if (isRecording) {
            recognition.stop();
        } else {
            recognition.start();
            isRecording = true;
        }
        updateVoiceUI();
    }

    function updateVoiceUI() {
        if (isRecording) {
            DOM.voiceBtn.innerHTML = `<i data-lucide="mic" fill="var(--danger)" style="color:var(--danger)"></i>`;
            DOM.voiceBtn.classList.add('pulse-animation');
        } else {
            DOM.voiceBtn.innerHTML = `<i data-lucide="mic"></i>`;
            DOM.voiceBtn.classList.remove('pulse-animation');
        }
        lucide.createIcons();
    }

    function initAISummarization() {
        DOM.aiBtn.addEventListener('click', () => {
            const editorDOM = window.Editor.getDOMVariables();
            // Robust text extraction
            const text = editorDOM.content.innerText || editorDOM.content.textContent || "";
            
            if (text.trim().length < 30) {
                alert("Note is too short to generate a meaningful summary.");
                return;
            }

            // Show container with premium animation
            DOM.summaryContainer.classList.remove('hidden');
            DOM.summaryText.innerHTML = `<span class="pulse-animation" style="display:inline-block"><i data-lucide="sparkles"></i> Thinking...</span>`;
            if(window.lucide) lucide.createIcons();
            
            setTimeout(() => {
                let summary = "";
                if (window.analyzeNotesContent) {
                    const analysis = window.analyzeNotesContent([{ textContent: text }]);
                    summary = analysis.synthesis || analysis.sentences.slice(0, 2).join(' ');
                } else {
                    const cleanedText = text.replace(/\n/g, ' ').trim();
                    const sentences = cleanedText.match(/[^.!?]+[.!?]+/g) || [cleanedText];
                    summary = sentences.slice(0, 2).join(' ');
                }
                
                DOM.summaryText.innerHTML = `<strong>Note Insight:</strong><br>${summary}`;
            }, 1000); 
        });
    }

    function hideSummary() {
        DOM.summaryContainer.classList.add('hidden');
        DOM.summaryText.innerHTML = '';
    }

    function initExport() {
        const editorDOM = window.Editor.getDOMVariables();
        const exportBtn = editorDOM.exportBtn;

        exportBtn.addEventListener('click', () => {
            const contentHTML = editorDOM.content.innerHTML;
            const title = editorDOM.title.value || 'Notique_Note';
            
            const element = document.createElement('div');
            element.style.padding = '20px';
            element.style.fontFamily = 'Inter, sans-serif';
            element.style.color = '#483434';
            element.innerHTML = `
                <h1 style="color: #FF8E53; margin-bottom: 20px;">${title}</h1>
                <div style="font-size: 14px; line-height: 1.6;">${contentHTML}</div>
                <hr style="margin-top: 40px; border-color: #F8E2D6;">
                <p style="font-size: 10px; color: #8E7F7F;">Exported via Notique - Think Smart. Note Better.</p>
            `;

            const opt = {
                margin:       1,
                filename:     `${title.replace(/ /g, '_')}.pdf`,
                image:        { type: 'jpeg', quality: 0.98 },
                html2canvas:  { scale: 2 },
                jsPDF:        { unit: 'in', format: 'letter', orientation: 'portrait' }
            };

            // Needs html2pdf script included in index.html
            if (window.html2pdf) {
                html2pdf().set(opt).from(element).save();
            } else {
                alert("Export library not loaded yet.");
            }
        });
    }

    // Recall & Refine Audio Logic
    function initAudioRecall() {
        let mediaRecorder;
        let audioChunks = [];
        let recallRecognition;
        const startBtn = document.getElementById('start-recording-btn');
        const stopBtn = document.getElementById('stop-recording-btn');
        const textInput = document.getElementById('recall-text-input');
        const audioPlayer = document.getElementById('recall-audio-player');
        const previewContainer = document.getElementById('audio-preview-container');

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            recallRecognition = new SpeechRecognition();
            recallRecognition.continuous = true;
            recallRecognition.interimResults = true;
            
            recallRecognition.onresult = (event) => {
                let transcript = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    transcript += event.results[i][0].transcript;
                }
                textInput.value += (textInput.value ? ' ' : '') + transcript;
            };
        }

        startBtn.addEventListener('click', async () => {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                mediaRecorder = new MediaRecorder(stream);
                audioChunks = [];

                mediaRecorder.ondataavailable = (event) => {
                    audioChunks.push(event.data);
                };

                mediaRecorder.onstop = () => {
                    const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
                    const audioUrl = URL.createObjectURL(audioBlob);
                    audioPlayer.src = audioUrl;
                    previewContainer.classList.remove('hidden');
                    
                    // Store blob globally for session saving
                    window.lastRecallAudioBlob = audioBlob;
                    window.lastRecallAudioUrl = audioUrl;
                };

                mediaRecorder.start();
                if (recallRecognition) recallRecognition.start();
                
                startBtn.classList.add('hidden');
                stopBtn.classList.remove('hidden');
                startBtn.classList.add('pulse-animation');
            } catch (err) {
                console.error("Recording error:", err);
                alert("Microphone access denied or not supported.");
            }
        });

        stopBtn.addEventListener('click', () => {
            if (mediaRecorder) mediaRecorder.stop();
            if (recallRecognition) recallRecognition.stop();
            
            startBtn.classList.remove('hidden');
            stopBtn.classList.add('hidden');
            startBtn.classList.remove('pulse-animation');
            
            // Trigger analysis in app.js
            if (window.analyzeRecallSession) window.analyzeRecallSession();
        });
    }

    // Call Inits
    initVoiceToText();
    initAISummarization();
    initAudioRecall();
    
    // Add custom CSS for mic pulse
    const style = document.createElement('style');
    style.innerHTML = `
        @keyframes pulse {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(229, 62, 62, 0.4); }
            70% { transform: scale(1.1); box-shadow: 0 0 0 10px rgba(229, 62, 62, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(229, 62, 62, 0); }
        }
        .pulse-animation {
            animation: pulse 1.5s infinite;
        }
    `;
    document.head.appendChild(style);

    // Wait for editor to be ready to bind export
    setTimeout(initExport, 500);

    return { hideSummary };
})();
