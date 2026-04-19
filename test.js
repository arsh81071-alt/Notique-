/**
 * test.js - "Test Yourself" AI Feature for Notique
 * Handles: generation, test-taking, grading, results, history & progress
 */

window.TestYourself = (function() {

    /* ─── State ─────────────────────────────────────────────── */
    let config = {
        topics: [],          // selected topic strings
        difficulty: 'easy',
        count: 10,
        timerMin: 0,
        types: ['mcq']
    };

    let currentTest = {
        questions: [],
        userAnswers: {},     // { qIndex: answer }
        startTime: null,
        timerInterval: null,
        secondsLeft: 0
    };

    let lastConfig = null;   // for Retake

    const HISTORY_KEY = 'notique_test_history';

    /* ─── DOM helpers ───────────────────────────────────────── */
    const $ = id => document.getElementById(id);

    function showScreen(id) {
        ['test-setup-screen', 'test-taking-screen', 'test-results-screen', 'test-history-screen']
            .forEach(s => $('test-history-shortcut') && $('test-history-shortcut').classList.toggle('hidden', s !== 'test-setup-screen'));
        ['test-setup-screen', 'test-taking-screen', 'test-results-screen', 'test-history-screen']
            .forEach(s => $(s) && $(s).classList.toggle('hidden', s !== id));
    }

    /* ─── Entry point called from app.js ───────────────────── */
    function onViewOpen() {
        populateTopicChips();
        showScreen('test-setup-screen');
        const hist = loadHistory();
        if (hist.length > 0) {
            $('test-history-shortcut').classList.remove('hidden');
        }
        if (window.lucide) lucide.createIcons();
    }

    /* ─── Topic Chip Picker ─────────────────────────────────── */
    function populateTopicChips() {
        const container = $('test-topic-chips');
        if (!container) return;

        // Reset config topics on refresh
        config.topics = [];

        const tags = new Set();
        const notes = window.AppState?.notes || [];
        const folders = window.AppState?.folders || [];

        notes.forEach(n => {
            // tags can be an array OR a comma-separated string — handle both
            if (Array.isArray(n.tags)) {
                n.tags.filter(Boolean).forEach(t => tags.add(t.trim()));
            } else if (typeof n.tags === 'string' && n.tags.trim()) {
                n.tags.split(',').map(t => t.trim()).filter(Boolean).forEach(t => tags.add(t));
            }

            // Add folder name as a topic
            if (n.folderId && n.folderId !== 'f_default') {
                const folder = folders.find(f => f.id === n.folderId);
                if (folder) tags.add(folder.name);
            }

            // Fallback: use note title as a topic if no tags exist
            if (tags.size === 0 && n.title && n.title.trim()) {
                tags.add(n.title.trim());
            }
        });

        // If still no tags, add note titles as topics
        if (tags.size === 0) {
            notes.forEach(n => {
                if (n.title && n.title.trim()) tags.add(n.title.trim());
            });
        }

        if (tags.size === 0) {
            container.innerHTML = `<p style="color:var(--text-muted); font-size:.9rem;">No topics found. Create notes with tags or in folders first!</p>`;
            return;
        }

        container.innerHTML = [...tags].map(t => `
            <button class="topic-chip" data-topic="${t}">${t}</button>
        `).join('');

        container.querySelectorAll('.topic-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.classList.toggle('active');
                const topic = btn.dataset.topic;
                if (btn.classList.contains('active')) {
                    if (!config.topics.includes(topic)) config.topics.push(topic);
                } else {
                    config.topics = config.topics.filter(t => t !== topic);
                }
            });
        });
    }

    /* ─── Segment Controls ──────────────────────────────────── */
    function setupSegControls() {
        ['difficulty-seg', 'count-seg', 'timer-seg'].forEach(segId => {
            const seg = $(segId);
            if (!seg) return;
            seg.querySelectorAll('.seg-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    seg.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    if (segId === 'difficulty-seg') config.difficulty = btn.dataset.val;
                    if (segId === 'count-seg') config.count = parseInt(btn.dataset.val);
                    if (segId === 'timer-seg') config.timerMin = parseInt(btn.dataset.val);
                });
            });
        });

        // Question type toggles
        ['qt-mcq', 'qt-short', 'qt-long'].forEach(id => {
            const label = $(id);
            if (!label) return;
            const cb = label.querySelector('input[type=checkbox]');
            const typeMap = { 'qt-mcq': 'mcq', 'qt-short': 'short', 'qt-long': 'long' };
            cb.addEventListener('change', () => {
                const type = typeMap[id];
                label.classList.toggle('active', cb.checked);
                if (cb.checked) {
                    if (!config.types.includes(type)) config.types.push(type);
                } else {
                    config.types = config.types.filter(t => t !== type);
                }
            });
        });
    }

    /* ─── Question Generator ────────────────────────────────── */
    function generateQuestions(topics, count, difficulty, types) {
        const notes = window.AppState?.notes || [];
        const questions = [];

        // Gather sentences per topic
        const topicSentences = {};
        topics.forEach(topic => {
            const topicNotes = notes.filter(n =>
                (n.tags && n.tags.toLowerCase().includes(topic.toLowerCase())) ||
                (window.AppState.folders.find(f => f.id === n.folderId)?.name?.toLowerCase() === topic.toLowerCase())
            );
            const text = topicNotes.map(n => {
                const div = document.createElement('div');
                div.innerHTML = n.content || '';
                return div.textContent;
            }).join(' ');

            const sentences = text.match(/[^.!?]+[.!?]+/g)?.map(s => s.trim()).filter(s => s.length > 20) || [];
            topicSentences[topic] = sentences;
        });

        // Distribute questions across topics
        const perTopic = Math.ceil(count / topics.length);

        topics.forEach(topic => {
            const sentences = topicSentences[topic] || [];
            if (sentences.length === 0) return;

            let added = 0;
            let sIdx = 0;

            while (added < perTopic && sIdx < sentences.length && questions.length < count) {
                const sentence = sentences[sIdx];
                sIdx++;

                // Pick type from config
                const type = types[Math.floor(Math.random() * types.length)];

                if (type === 'mcq') {
                    const q = buildMCQ(sentence, topic, topicSentences, topics, difficulty);
                    if (q) { questions.push({ ...q, topic }); added++; }
                } else if (type === 'short') {
                    questions.push(buildShortAnswer(sentence, topic, difficulty));
                    added++;
                } else if (type === 'long') {
                    if (sentences[sIdx]) {
                        questions.push(buildLongAnswer(sentences[sIdx], topic, difficulty));
                        sIdx++;
                        added++;
                    }
                }
            }
        });

        // Shuffle and trim to count
        return shuffle(questions).slice(0, count);
    }

    function buildMCQ(sentence, topic, topicSentences, allTopics, difficulty) {
        // Extract key phrase for question
        const words = sentence.replace(/[^a-z0-9 ]/gi, ' ').split(' ').filter(w => w.length > 4);
        if (words.length < 3) return null;

        // Choose a keyword to blank out
        const keyIdx = Math.floor(words.length * 0.5);
        const keyword = words[keyIdx];
        const question = sentence.replace(new RegExp(`\\b${keyword}\\b`, 'i'), '______');

        // Distractors from other topics
        const distractors = [];
        allTopics.filter(t => t !== topic).forEach(other => {
            const otherWords = (topicSentences[other] || [])
                .join(' ').split(' ').filter(w => w.length > 4);
            const pick = otherWords[Math.floor(Math.random() * otherWords.length)];
            if (pick && pick !== keyword) distractors.push(pick);
        });

        // Fill distractors to 3
        const fallbacks = ['concept', 'process', 'method', 'system', 'theory'];
        while (distractors.length < 3) {
            const fb = fallbacks[distractors.length % fallbacks.length];
            if (!distractors.includes(fb) && fb !== keyword) distractors.push(fb);
        }

        const options = shuffle([keyword, ...distractors.slice(0, 3)]);
        return {
            type: 'mcq',
            question: `Fill in the blank: "${question}"`,
            options,
            answer: keyword,
            explanation: `The original sentence reads: "${sentence}"`,
            topic
        };
    }

    function buildShortAnswer(sentence, topic, difficulty) {
        const context = sentence.length > 80 ? sentence.slice(0, 80) + '...' : sentence;
        return {
            type: 'short',
            question: `Based on your notes, briefly explain what the following relates to: "${context}"`,
            answer: sentence,
            keywords: extractKeywords(sentence),
            explanation: `Model answer: "${sentence}"`,
            topic
        };
    }

    function buildLongAnswer(sentence, topic, difficulty) {
        return {
            type: 'long',
            question: `In detail, explain the concept described by: "${sentence.slice(0, 100)}..."`,
            answer: sentence,
            keywords: extractKeywords(sentence),
            explanation: `Model answer: "${sentence}"`,
            topic
        };
    }

    function extractKeywords(text) {
        const stopWords = new Set(['the', 'and', 'for', 'are', 'that', 'this', 'with', 'from', 'was', 'its', 'into', 'have', 'which']);
        return text.toLowerCase().replace(/[^a-z0-9 ]/gi, ' ').split(' ')
            .filter(w => w.length > 4 && !stopWords.has(w));
    }

    function shuffle(arr) {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    /* ─── Render Test Questions ─────────────────────────────── */
    function renderQuestions(questions) {
        const container = $('test-questions-container');
        container.innerHTML = '';

        questions.forEach((q, idx) => {
            const card = document.createElement('div');
            card.className = 'test-question-card';
            card.dataset.idx = idx;

            let inputHTML = '';
            if (q.type === 'mcq') {
                inputHTML = `<div class="mcq-options">` +
                    q.options.map((opt, oi) => `
                        <label class="mcq-option" data-q="${idx}" data-oi="${oi}">
                            <input type="radio" name="q${idx}" value="${opt}">
                            <span class="mcq-opt-text">${opt}</span>
                        </label>
                    `).join('') + `</div>`;
            } else {
                const rows = q.type === 'long' ? 6 : 3;
                inputHTML = `<textarea class="test-textarea" data-q="${idx}" rows="${rows}" placeholder="${q.type === 'short' ? 'Write a brief answer...' : 'Write a detailed explanation...'}"></textarea>`;
            }

            const badge = { mcq: 'MCQ', short: 'Short', long: 'Long' }[q.type];
            const badgeColor = { mcq: 'var(--primary)', short: '#2E86DE', long: '#1DD1A1' }[q.type];

            card.innerHTML = `
                <div class="q-header">
                    <span class="q-number">Q${idx + 1}</span>
                    <span class="q-topic-badge" style="background:${badgeColor}20; color:${badgeColor};">${q.topic}</span>
                    <span class="q-type-badge" style="background:${badgeColor}; color:white;">${badge}</span>
                </div>
                <p class="q-text">${q.question}</p>
                ${inputHTML}
            `;
            container.appendChild(card);
        });

        // Bind changes
        container.querySelectorAll('input[type=radio]').forEach(radio => {
            radio.addEventListener('change', e => {
                const qIdx = parseInt(e.target.closest('.mcq-option').dataset.q);
                currentTest.userAnswers[qIdx] = e.target.value;
                // Highlight selected option
                document.querySelectorAll(`.mcq-option[data-q="${qIdx}"]`).forEach(l => l.classList.remove('selected'));
                e.target.closest('.mcq-option').classList.add('selected');
                updateProgress(qIdx);
            });
        });

        container.querySelectorAll('.test-textarea').forEach(ta => {
            ta.addEventListener('input', e => {
                const qIdx = parseInt(e.target.dataset.q);
                currentTest.userAnswers[qIdx] = e.target.value;
                updateProgress(qIdx);
            });
        });
    }

    function updateProgress(latestIdx) {
        const total = currentTest.questions.length;
        const answered = Object.keys(currentTest.userAnswers).filter(k => currentTest.userAnswers[k]).length;
        const pct = Math.round((answered / total) * 100);
        $('test-progress-fill').style.width = pct + '%';
        $('test-q-counter').textContent = `${answered} / ${total} answered`;
    }

    /* ─── Timer ─────────────────────────────────────────────── */
    function startTimer(minutes) {
        if (!minutes) return;
        const display = $('test-timer-display');
        const text = $('test-timer-text');
        display.classList.remove('hidden');

        currentTest.secondsLeft = minutes * 60;

        currentTest.timerInterval = setInterval(() => {
            currentTest.secondsLeft--;
            const m = Math.floor(currentTest.secondsLeft / 60).toString().padStart(2, '0');
            const s = (currentTest.secondsLeft % 60).toString().padStart(2, '0');
            text.textContent = `${m}:${s}`;

            if (currentTest.secondsLeft <= 60) display.style.color = 'var(--danger)';
            if (currentTest.secondsLeft <= 0) {
                clearInterval(currentTest.timerInterval);
                showToast('Time is up! Auto-submitting...', 'warning');
                setTimeout(submitTest, 1000);
            }
        }, 1000);
    }

    function stopTimer() {
        if (currentTest.timerInterval) clearInterval(currentTest.timerInterval);
    }

    /* ─── Grading ───────────────────────────────────────────── */
    function gradeTest(questions, answers) {
        let correctCount = 0;
        const topicScores = {}; // { topic: { correct, total } }

        const gradedQuestions = questions.map((q, idx) => {
            const answer = (answers[idx] || '').trim();
            let isCorrect = false;
            let score = 0;

            if (!topicScores[q.topic]) topicScores[q.topic] = { correct: 0, total: 0 };
            topicScores[q.topic].total++;

            if (q.type === 'mcq') {
                isCorrect = answer.toLowerCase() === q.answer.toLowerCase();
                score = isCorrect ? 1 : 0;
            } else {
                // Keyword overlap scoring
                const answerWords = new Set(answer.toLowerCase().split(/\s+/));
                const keywordHits = q.keywords.filter(kw => answerWords.has(kw)).length;
                score = Math.min(1, keywordHits / Math.max(1, Math.min(q.keywords.length, 4)));
                isCorrect = score >= 0.5;
            }

            if (isCorrect) {
                correctCount++;
                topicScores[q.topic].correct++;
            }

            return { ...q, userAnswer: answer, isCorrect, score };
        });

        return { gradedQuestions, correctCount, topicScores };
    }

    /* ─── Render Results ────────────────────────────────────── */
    function renderResults(gradedQuestions, correctCount, topicScores) {
        const total = gradedQuestions.length;
        const pct = Math.round((correctCount / total) * 100);

        // Score ring animation
        const ring = $('score-ring-fill');
        const circumference = 2 * Math.PI * 50;
        ring.style.strokeDasharray = circumference;
        ring.style.strokeDashoffset = circumference;
        setTimeout(() => {
            ring.style.strokeDashoffset = circumference - (pct / 100) * circumference;
        }, 100);

        // Ring color
        const ringColor = pct >= 70 ? '#1DD1A1' : pct >= 40 ? '#FF8E53' : '#EE5253';
        ring.style.stroke = ringColor;

        $('result-score-pct').textContent = pct + '%';
        $('result-fraction').textContent = `${correctCount}/${total}`;

        const titles = { excellent: 'Excellent Work! 🏆', good: 'Good Job! 👍', improve: 'Keep Practicing 📚' };
        $('result-title').textContent = pct >= 70 ? titles.excellent : pct >= 40 ? titles.good : titles.improve;

        // Topic breakdown (only when multi-topic)
        const breakdownSection = $('topic-breakdown-section');
        if (Object.keys(topicScores).length > 1) {
            breakdownSection.classList.remove('hidden');
            $('topic-breakdown-bars').innerHTML = Object.entries(topicScores).map(([topic, { correct, total: t }]) => {
                const tPct = Math.round((correct / t) * 100);
                const barColor = tPct >= 70 ? '#1DD1A1' : tPct >= 40 ? '#FF8E53' : '#EE5253';
                return `
                    <div class="topic-bar-item">
                        <div class="topic-bar-label">
                            <span>${topic}</span>
                            <span>${correct}/${t} (${tPct}%)</span>
                        </div>
                        <div class="topic-bar-track">
                            <div class="topic-bar-fill" style="width:${tPct}%; background:${barColor};"></div>
                        </div>
                    </div>
                `;
            }).join('');
        } else {
            breakdownSection.classList.add('hidden');
        }

        // Suggestions
        const weakTopics = Object.entries(topicScores)
            .filter(([, s]) => (s.correct / s.total) < 0.5)
            .map(([t]) => t);
        $('suggestions-list').innerHTML = weakTopics.length > 0
            ? weakTopics.map(t => `
                <div class="suggestion-card">
                    <i data-lucide="alert-circle"></i>
                    <div>
                        <strong>${t}</strong>
                        <p>Review your notes on <em>${t}</em> and try the Smart Study guide for deeper understanding.</p>
                    </div>
                </div>
            `).join('')
            : `<div class="suggestion-card success"><i data-lucide="check-circle"></i><div><strong>Great performance!</strong><p>You've demonstrated strong understanding of all selected topics.</p></div></div>`;

        // Review answers
        $('review-answers-container').innerHTML = gradedQuestions.map((q, i) => {
            const icon = q.isCorrect ? '✅' : '❌';
            const ua = q.userAnswer || '<em>No answer given</em>';
            const optionsHTML = q.type === 'mcq'
                ? `<div class="review-options">${q.options.map(o => `
                    <span class="review-opt ${o === q.answer ? 'correct' : (o === q.userAnswer && !q.isCorrect ? 'wrong' : '')}">${o}</span>
                  `).join('')}</div>` : '';

            return `
                <div class="review-card ${q.isCorrect ? 'correct' : 'wrong'}">
                    <div class="review-header">
                        <span>${icon} Q${i + 1} <span class="q-type-tag">${q.type.toUpperCase()}</span></span>
                        <span class="review-topic">${q.topic}</span>
                    </div>
                    <p class="review-question">${q.question}</p>
                    ${optionsHTML}
                    ${!q.isCorrect || q.type !== 'mcq' ? `<p class="review-your-answer"><strong>Your answer:</strong> ${ua}</p>` : ''}
                    <p class="review-correct-answer"><strong>Correct answer:</strong> ${q.answer}</p>
                    <p class="review-explanation">${q.explanation}</p>
                </div>
            `;
        }).join('');

        if (window.lucide) lucide.createIcons();
    }

    /* ─── History ───────────────────────────────────────────── */
    function loadHistory() {
        try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
        catch { return []; }
    }

    function saveToHistory(result) {
        const hist = loadHistory();
        hist.unshift({
            id: Date.now(),
            date: new Date().toLocaleDateString(),
            topics: config.topics,
            score: result.correctCount,
            total: result.gradedQuestions.length,
            pct: Math.round((result.correctCount / result.gradedQuestions.length) * 100),
            difficulty: config.difficulty
        });
        localStorage.setItem(HISTORY_KEY, JSON.stringify(hist.slice(0, 50)));
    }

    function renderHistory() {
        const hist = loadHistory();
        const container = $('test-history-list');
        if (hist.length === 0) {
            container.innerHTML = `<p style="color:var(--text-muted); text-align:center; padding:40px;">No past tests yet. Take your first test!</p>`;
            return;
        }
        container.innerHTML = hist.map(h => {
            const color = h.pct >= 70 ? '#1DD1A1' : h.pct >= 40 ? '#FF8E53' : '#EE5253';
            return `
                <div class="history-card">
                    <div class="history-card-header">
                        <span class="history-score" style="color:${color};">${h.pct}%</span>
                        <span class="history-date">${h.date}</span>
                    </div>
                    <div class="history-topics">${h.topics.map(t => `<span class="topic-chip-sm">${t}</span>`).join('')}</div>
                    <div class="history-meta">
                        <span>${h.score}/${h.total} correct</span>
                        <span class="difficulty-badge diff-${h.difficulty}">${h.difficulty}</span>
                    </div>
                </div>
            `;
        }).join('');
    }

    /* ─── Submit & Grade ────────────────────────────────────── */
    function submitTest() {
        stopTimer();
        const result = gradeTest(currentTest.questions, currentTest.userAnswers);
        saveToHistory(result);
        showScreen('test-results-screen');
        renderResults(result.gradedQuestions, result.correctCount, result.topicScores);
    }

    /* ─── Setup Listeners ───────────────────────────────────── */
    function setupListeners() {
        // Generate test
        const genBtn = $('generate-test-btn');
        if (genBtn) {
            genBtn.addEventListener('click', () => {
                if (config.topics.length === 0) {
                    showToast('Please select at least one topic!', 'error');
                    return;
                }
                if (config.types.length === 0) {
                    showToast('Please select at least one question type!', 'error');
                    return;
                }

                genBtn.innerHTML = '<span class="pulse-animation">✨ Generating...</span>';
                genBtn.disabled = true;

                setTimeout(() => {
                    const questions = generateQuestions(config.topics, config.count, config.difficulty, config.types);

                    if (questions.length === 0) {
                        showToast('Not enough content in your notes for the selected topics. Add more notes!', 'error');
                        genBtn.innerHTML = '<i data-lucide="sparkles"></i> Generate Test';
                        genBtn.disabled = false;
                        if (window.lucide) lucide.createIcons();
                        return;
                    }

                    lastConfig = { ...config, topics: [...config.topics] };
                    currentTest.questions = questions;
                    currentTest.userAnswers = {};
                    currentTest.startTime = new Date();

                    renderQuestions(questions);
                    showScreen('test-taking-screen');
                    startTimer(config.timerMin);

                    $('test-q-counter').textContent = `0 / ${questions.length} answered`;
                    $('test-progress-fill').style.width = '0%';

                    genBtn.innerHTML = '<i data-lucide="sparkles"></i> Generate Test';
                    genBtn.disabled = false;
                    if (window.lucide) lucide.createIcons();
                }, 600); // Simulate thinking
            });
        }

        // Submit
        const submitBtn = $('submit-test-btn');
        if (submitBtn) {
            submitBtn.addEventListener('click', () => {
                const answered = Object.keys(currentTest.userAnswers).filter(k => currentTest.userAnswers[k]).length;
                const total = currentTest.questions.length;
                if (answered < total) {
                    if (!confirm(`You've answered ${answered}/${total} questions. Submit anyway?`)) return;
                }
                submitTest();
            });
        }

        // Retake
        const retakeBtn = $('retake-test-btn');
        if (retakeBtn) {
            retakeBtn.addEventListener('click', () => {
                if (!lastConfig) return;
                config = { ...lastConfig, topics: [...lastConfig.topics] };
                const questions = generateQuestions(config.topics, config.count, config.difficulty, config.types);
                currentTest.questions = questions;
                currentTest.userAnswers = {};
                renderQuestions(questions);
                showScreen('test-taking-screen');
                startTimer(config.timerMin);
                $('test-q-counter').textContent = `0 / ${questions.length} answered`;
                $('test-progress-fill').style.width = '0%';
                $('test-timer-display').style.color = '';
            });
        }

        // New Test
        const newBtn = $('new-test-btn');
        if (newBtn) {
            newBtn.addEventListener('click', () => {
                // Reset topic chip selections
                config.topics = [];
                document.querySelectorAll('.topic-chip').forEach(c => c.classList.remove('active'));
                showScreen('test-setup-screen');
                $('test-history-shortcut').classList.remove('hidden');
            });
        }

        // History shortcuts
        const histBtn = $('view-test-history-btn');
        if (histBtn) {
            histBtn.addEventListener('click', () => {
                renderHistory();
                showScreen('test-history-screen');
            });
        }

        const backBtn = $('back-to-test-setup-btn');
        if (backBtn) {
            backBtn.addEventListener('click', () => {
                config.topics = [];
                document.querySelectorAll('.topic-chip').forEach(c => c.classList.remove('active'));
                showScreen('test-setup-screen');
            });
        }
    }

    /* ─── Init ──────────────────────────────────────────────── */
    setTimeout(() => {
        setupSegControls();
        setupListeners();
    }, 300);

    return { onViewOpen };

})();
