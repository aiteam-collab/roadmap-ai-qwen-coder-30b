// Dynamic marked & hljs detection (NPM or CDN fallback)
const marked = window.marked || { parse: (str) => str };
const hljs = window.hljs || { highlight: (c) => ({ value: c }), getLanguage: () => false, highlightElement: () => {} };

// Application State
const state = {
  currentMode: 'chat', // 'chat' | 'codegen' | 'review' | 'sql'
  backendMode: 'fastapi', // 'fastapi' | 'ollama' | 'demo'
  fastApiUrl: `http://${window.location.hostname}:8000/api/v1`,
  ollamaUrl: `http://${window.location.hostname}:11434`,
  modelName: 'qwen3-coder:30b',
  temperature: 0.2,
  systemPrompt: 'You are ROADMAP AI CODER, an expert AI software architect and coding assistant specialized in high-performance Python, FastAPI, SQL optimization, software design patterns, and security code reviews. Provide clean, production-ready code with concise explanations.',
  authToken: localStorage.getItem('roadmap_auth_token') || null,
  userEmail: localStorage.getItem('roadmap_user_email') || null,
  activeStreams: {}, // sessionId -> { fullText, startTime, ttft, textElement, row, controller }
  currentSessionId: null,
  sessions: JSON.parse(localStorage.getItem('roadmap_sessions') || '[]'),
  authMode: 'login', // 'login' | 'register'
};

// Mode Configuration Meta
const MODE_CONFIGS = {
  chat: {
    title: 'Chat with Qwen',
    icon: 'fa-comments',
    color: '#3b82f6',
    placeholder: 'Ask Qwen3 Coder anything about architecture, algorithms, or code...',
    pill: 'Chat Mode'
  },
  codegen: {
    title: 'Code Generation',
    icon: 'fa-code',
    color: '#10b981',
    placeholder: 'Describe the feature, REST API, or component you want Qwen3 Coder to generate...',
    pill: '⚡ Code Gen'
  },
  review: {
    title: 'Code Review',
    icon: 'fa-magnifying-glass-code',
    color: '#f59e0b',
    placeholder: 'Paste your code or ask Qwen to audit for security flaws, memory leaks, and performance...',
    pill: '🔍 Code Audit'
  },
  sql: {
    title: 'SQL Optimization',
    icon: 'fa-database',
    color: '#8b5cf6',
    placeholder: 'Paste your slow SQL query for EXPLAIN analysis, indexing tips, and tuning...',
    pill: '🗄️ SQL Optimizer'
  }
};

// DOM Elements Cache
const DOM = {};

document.addEventListener('DOMContentLoaded', async () => {
  initDOMElements();
  initTheme();
  initMarked();
  initEventListeners();
  await loadHistoryFromBackend();
  loadOrCreateSession();
  checkBackendStatus();
  updateUIState();
  updateAdminUI();
});

// THEME (Dark/Light Mode Toggle - Defaults to Dark)
function initTheme() {
  const savedTheme = localStorage.getItem('roadmap_theme') || 'dark';
  const isLight = savedTheme === 'light';
  document.body.classList.toggle('light-mode', isLight);
  if (DOM.themeToggle) DOM.themeToggle.checked = isLight;
}

// Initialize DOM References
function initDOMElements() {
  DOM.app = document.getElementById('app');
  DOM.sidebar = document.getElementById('sidebar');
  DOM.toggleSidebarBtn = document.getElementById('toggleSidebarBtn');
  DOM.closeSidebarBtn = document.getElementById('closeSidebarBtn');
  DOM.newChatBtn = document.getElementById('newChatBtn');
  DOM.historyList = document.getElementById('historyList');
  DOM.historySearchInput = document.getElementById('historySearchInput');
  DOM.clearHistoryBtn = document.getElementById('clearHistoryBtn');
  
  DOM.currentModeBadge = document.getElementById('currentModeBadge');
  DOM.backendModeSelect = document.getElementById('backendModeSelect');
  DOM.backendStatusPill = document.getElementById('backendStatusPill');
  DOM.statusText = document.getElementById('statusText');
  
  DOM.chatBody = document.getElementById('chatBody');
  DOM.welcomeScreen = document.getElementById('welcomeScreen');
  DOM.messagesContainer = document.getElementById('messagesContainer');
  
  DOM.inputPlusBtn = document.getElementById('inputPlusBtn');
  DOM.plusMenu = document.getElementById('plusMenu');
  DOM.plusAddFiles = document.getElementById('plusAddFiles');
  DOM.fileAttachInput = document.getElementById('fileAttachInput');
  DOM.modelSelectorInput = document.getElementById('modelSelectorInput');
  DOM.modeSelectorInput = document.getElementById('modeSelectorInput');

  DOM.userPromptInput = document.getElementById('userPromptInput');
  DOM.sendPromptBtn = document.getElementById('sendPromptBtn');
  DOM.stopStreamBtn = document.getElementById('stopStreamBtn');

  // Modals
  DOM.authModal = document.getElementById('authModal');
  DOM.authBtn = document.getElementById('authBtn');
  DOM.userProfileBar = document.getElementById('userProfileBar');
  DOM.guestLoginBtn = document.getElementById('guestLoginBtn');
  DOM.userName = document.getElementById('userName');
  DOM.userRole = document.getElementById('userRole');
  DOM.authForm = document.getElementById('authForm');
  DOM.authEmail = document.getElementById('authEmail');
  DOM.authPassword = document.getElementById('authPassword');
  DOM.authStatusMsg = document.getElementById('authStatusMsg');
  DOM.tabLogin = document.getElementById('tabLogin');
  DOM.tabRegister = document.getElementById('tabRegister');
  DOM.authSubmitBtn = document.getElementById('authSubmitBtn');
  DOM.themeToggle = document.getElementById('themeToggle');
  DOM.forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
  DOM.authPasswordLabel = document.getElementById('authPasswordLabel');

  DOM.settingsModal = document.getElementById('settingsModal');
  DOM.openSettingsBtn = document.getElementById('openSettingsBtn');
  DOM.saveSettingsBtn = document.getElementById('saveSettingsBtn');
  DOM.testConnectionBtn = document.getElementById('testConnectionBtn');
  DOM.settingFastApiUrl = document.getElementById('settingFastApiUrl');
  DOM.settingOllamaUrl = document.getElementById('settingOllamaUrl');
  DOM.settingModelName = document.getElementById('settingModelName');
  DOM.settingTemperature = document.getElementById('settingTemperature');
  DOM.tempValueDisplay = document.getElementById('tempValueDisplay');
  DOM.settingSystemPrompt = document.getElementById('settingSystemPrompt');
  DOM.settingAuthToken = document.getElementById('settingAuthToken');

  DOM.codeDiffModal = document.getElementById('codeDiffModal');
  DOM.diffOriginalCode = document.getElementById('diffOriginalCode');
  DOM.diffOptimizedCode = document.getElementById('diffOptimizedCode');
  DOM.copyOptimizedCodeBtn = document.getElementById('copyOptimizedCodeBtn');
  DOM.exportChatBtn = document.getElementById('exportChatBtn');
  DOM.toastContainer = document.getElementById('toastContainer');
}

// Marked Markdown Config
function initMarked() {
  marked.setOptions({
    highlight: function(code, lang) {
      const language = hljs.getLanguage(lang) ? lang : 'plaintext';
      return hljs.highlight(code, { language }).value;
    },
    gfm: true,
    breaks: true
  });
}

// Event Listeners Setup
function initEventListeners() {
  // Sidebar Toggles
  DOM.toggleSidebarBtn?.addEventListener('click', () => DOM.sidebar.classList.toggle('hidden'));
  DOM.closeSidebarBtn?.addEventListener('click', () => DOM.sidebar.classList.add('hidden'));

  // Prompt Cards Click
  document.querySelectorAll('.prompt-card').forEach(card => {
    card.addEventListener('click', () => {
      const mode = card.dataset.mode;
      const prompt = card.dataset.prompt;
      switchMode(mode);
      DOM.userPromptInput.value = prompt;
      autoResizeTextarea();
      sendMessage();
    });
  });

  // New Chat
  DOM.newChatBtn?.addEventListener('click', () => createNewSession());
  DOM.clearHistoryBtn?.addEventListener('click', () => clearAllSessions());

  // Input Box & Textarea
  DOM.userPromptInput?.addEventListener('input', () => {
    autoResizeTextarea();
  });

  DOM.userPromptInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  DOM.sendPromptBtn?.addEventListener('click', () => sendMessage());
  DOM.stopStreamBtn?.addEventListener('click', () => stopStreaming());

  // "+" Attach Menu
  DOM.inputPlusBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    DOM.plusMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    if (!DOM.plusMenu.classList.contains('hidden') && !e.target.closest('.input-plus-wrapper')) {
      DOM.plusMenu.classList.add('hidden');
    }
  });
  DOM.plusAddFiles?.addEventListener('click', () => {
    DOM.plusMenu.classList.add('hidden');
    DOM.fileAttachInput.click();
  });
  DOM.fileAttachInput?.addEventListener('change', (e) => handleFileAttach(e));

  // Model & Backend Selectors
  DOM.modelSelectorInput?.addEventListener('change', (e) => {
    state.modelName = e.target.value;
  });

  DOM.modeSelectorInput?.addEventListener('change', (e) => switchMode(e.target.value));

  DOM.backendModeSelect?.addEventListener('change', (e) => {
    state.backendMode = e.target.value;
    checkBackendStatus();
  });

  // Modals & Close Handlers
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.close;
      document.getElementById(modalId)?.classList.add('hidden');
    });
  });

  DOM.authBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    handleLogout();
  });
  DOM.userProfileBar?.addEventListener('click', () => DOM.authModal.classList.remove('hidden'));
  DOM.guestLoginBtn?.addEventListener('click', () => DOM.authModal.classList.remove('hidden'));

  // Auth Tab Switching (Sign In / Register)
  DOM.tabLogin?.addEventListener('click', () => switchAuthTab('login'));
  DOM.tabRegister?.addEventListener('click', () => switchAuthTab('register'));
  DOM.forgotPasswordBtn?.addEventListener('click', () => switchAuthTab('reset'));

  // Dark / Light Theme Toggle
  DOM.themeToggle?.addEventListener('change', () => {
    const isLight = DOM.themeToggle.checked;
    document.body.classList.toggle('light-mode', isLight);
    localStorage.setItem('roadmap_theme', isLight ? 'light' : 'dark');
  });
  DOM.openSettingsBtn?.addEventListener('click', () => openSettingsModal());
  DOM.backendStatusPill?.addEventListener('click', () => openSettingsModal());

  // Settings Handlers
  DOM.settingTemperature?.addEventListener('input', (e) => {
    DOM.tempValueDisplay.textContent = e.target.value;
  });

  DOM.saveSettingsBtn?.addEventListener('click', () => saveSettings());
  DOM.testConnectionBtn?.addEventListener('click', () => checkBackendStatus(true));

  // Auth Form Submit
  DOM.authForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleLogin();
  });

  // Search History
  DOM.historySearchInput?.addEventListener('input', (e) => {
    renderHistoryList(e.target.value.toLowerCase());
  });

  // Export Chat
  DOM.exportChatBtn?.addEventListener('click', () => exportChatSession());
}

// Switch Active Mode (Chat, CodeGen, Review, SQL)
function switchMode(mode) {
  state.currentMode = mode;
  const config = MODE_CONFIGS[mode];

  // Update Header Badge & Input Mode Selector
  DOM.currentModeBadge.innerHTML = `<i class="fa-solid ${config.icon}"></i> ${config.title}`;
  DOM.currentModeBadge.style.color = config.color;
  DOM.modeSelectorInput.value = mode;
  DOM.userPromptInput.placeholder = config.placeholder;
}

// "+" Menu: Add Photos & Files
function handleFileAttach(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const codeBlock = `\n\n\`\`\`\n// ${file.name}\n${reader.result}\n\`\`\`\n`;
    DOM.userPromptInput.value += codeBlock;
    autoResizeTextarea();
  };
  reader.readAsText(file);
  e.target.value = '';
}

// Auto-resize Input Textarea
function autoResizeTextarea() {
  const textarea = DOM.userPromptInput;
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 180) + 'px';
}

// SESSION & HISTORY MANAGEMENT
function loadOrCreateSession() {
  if (state.sessions.length === 0) {
    createNewSession();
  } else {
    state.currentSessionId = state.sessions[0].id;
    renderCurrentSessionMessages();
    renderHistoryList();
  }
}

function createNewSession() {
  const current = getCurrentSession();
  if (current && current.messages.length === 0) {
    // Already on an unused empty session - don't create a duplicate
    return;
  }

  const newSession = {
    id: 'session_' + Date.now(),
    title: 'New Session',
    mode: state.currentMode,
    createdAt: new Date().toISOString(),
    messages: []
  };
  state.sessions.unshift(newSession);
  state.currentSessionId = newSession.id;
  saveSessionsToStorage();
  renderHistoryList();
  renderCurrentSessionMessages();
}

function getCurrentSession() {
  return state.sessions.find(s => s.id === state.currentSessionId);
}

function saveSessionsToStorage(session) {
  localStorage.setItem('roadmap_sessions', JSON.stringify(state.sessions));
  syncSessionToBackend(session || getCurrentSession());
}

// Push the active session to the FastAPI backend so it's tied to the logged-in account
// (best-effort: silently no-ops if backend is offline or in Demo/Direct-Ollama mode)
async function syncSessionToBackend(session) {
  if (!session || !state.userEmail || session.messages.length === 0) return;
  try {
    await fetch(`${state.fastApiUrl}/history?user_email=${encodeURIComponent(state.userEmail)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(session)
    });
  } catch (e) { /* backend offline - local copy remains source of truth */ }
}

// Pull the account's saved sessions from the backend and merge them with local ones
async function loadHistoryFromBackend() {
  if (!state.userEmail) return;
  try {
    const res = await fetch(`${state.fastApiUrl}/history?user_email=${encodeURIComponent(state.userEmail)}`);
    if (!res.ok) return;
    const data = await res.json();
    const serverSessions = data.sessions || [];
    if (serverSessions.length === 0) return;

    const serverIds = new Set(serverSessions.map(s => s.id));
    const localOnly = state.sessions.filter(s => !serverIds.has(s.id));
    state.sessions = [...serverSessions, ...localOnly];
    localStorage.setItem('roadmap_sessions', JSON.stringify(state.sessions));
  } catch (e) { /* backend offline - fall back to whatever is in localStorage */ }
}

function renderHistoryList(filterQuery = '') {
  DOM.historyList.innerHTML = '';

  const filtered = state.sessions.filter(s => 
    s.title.toLowerCase().includes(filterQuery)
  );

  if (filtered.length === 0) {
    DOM.historyList.innerHTML = `<div class="help-text" style="padding:10px; text-align:center;">No sessions found</div>`;
    return;
  }

  filtered.forEach(session => {
    const item = document.createElement('div');
    item.className = `history-item ${session.id === state.currentSessionId ? 'active' : ''}`;
    
    const config = MODE_CONFIGS[session.mode || 'chat'];

    item.innerHTML = `
      <i class="fa-solid ${config ? config.icon : 'fa-message'}" style="color:${config ? config.color : '#9ca3af'}"></i>
      <span class="title">${escapeHTML(session.title)}</span>
      <div class="history-item-actions">
        <button class="text-btn delete-session-btn" title="Delete Session"><i class="fa-solid fa-trash-can"></i></button>
      </div>
    `;

    item.addEventListener('click', (e) => {
      if (e.target.closest('.delete-session-btn')) {
        deleteSession(session.id);
        return;
      }
      state.currentSessionId = session.id;
      renderHistoryList();
      renderCurrentSessionMessages();
    });

    DOM.historyList.appendChild(item);
  });
}

function deleteSession(sessionId) {
  if (state.activeStreams[sessionId]) {
    state.activeStreams[sessionId].controller.abort();
    delete state.activeStreams[sessionId];
  }
  state.sessions = state.sessions.filter(s => s.id !== sessionId);
  if (state.currentSessionId === sessionId) {
    state.currentSessionId = state.sessions[0]?.id || null;
  }
  saveSessionsToStorage();
  loadOrCreateSession();
}

function clearAllSessions() {
  if (confirm('Clear all conversation history?')) {
    state.sessions = [];
    saveSessionsToStorage();
    createNewSession();
  }
}

// MESSAGES RENDER
function renderCurrentSessionMessages() {
  const session = getCurrentSession();
  DOM.messagesContainer.innerHTML = '';

  const activeStream = session ? state.activeStreams[session.id] : null;

  if (!session || (session.messages.length === 0 && !activeStream)) {
    DOM.welcomeScreen.classList.remove('hidden');
    DOM.messagesContainer.classList.add('hidden');
    return;
  }

  DOM.welcomeScreen.classList.add('hidden');
  DOM.messagesContainer.classList.remove('hidden');

  session.messages.forEach((msg, idx) => {
    appendMessageUI(msg.role, msg.content, msg.metrics, msg.timestamp, idx);
  });

  // If this session has a generation still running in the background, resume showing it live
  if (activeStream) {
    const placeholder = activeStream.fullText || '<i class="fa-solid fa-spinner fa-spin"></i> Connecting to Qwen3 Coder 30B...';
    const row = appendMessageUI('assistant', placeholder);
    activeStream.row = row;
    activeStream.textElement = row.querySelector('.message-text');
  }

  updateGeneratingUIForCurrentSession();
  scrollToBottom();
}

function appendMessageUI(role, content, metrics = null, timestamp = null, messageIndex = null) {
  const row = document.createElement('div');
  row.className = `message-row ${role}`;

  const avatarIcon = role === 'user' ? 'fa-user' : 'fa-robot';

  let formattedContent = role === 'assistant' ? marked.parse(content) : escapeHTML(content);

  // Action row (time / copy / retry) only shown for finalized messages, not the transient
  // "Connecting..." placeholder shown while a response is still streaming in.
  const timeLabel = timestamp ? formatMessageTime(timestamp) : '';
  const actionsHtml = timestamp ? `
    <div class="message-actions">
      <span class="message-time">${timeLabel}</span>
      <button class="msg-action-btn copy-msg-btn" title="Copy"><i class="fa-solid fa-copy"></i></button>
      <button class="msg-action-btn retry-msg-btn" title="Retry"><i class="fa-solid fa-rotate-right"></i></button>
    </div>
  ` : '';

  row.innerHTML = `
    <div class="message-avatar">
      <i class="fa-solid ${avatarIcon}"></i>
    </div>
    <div class="message-bubble">
      <div class="message-text">${formattedContent}</div>
      ${metrics ? `
        <div class="metrics-footer">
          <span><i class="fa-solid fa-gauge-high"></i> ${metrics.speed} tok/s</span>
          <span><i class="fa-solid fa-clock"></i> ${metrics.time}ms TTFT</span>
          <span><i class="fa-solid fa-microchip"></i> ${metrics.model || state.modelName}</span>
        </div>
      ` : ''}
      ${actionsHtml}
    </div>
  `;

  DOM.messagesContainer.appendChild(row);
  attachCodeBlockButtons(row);

  const copyBtn = row.querySelector('.copy-msg-btn');
  copyBtn?.addEventListener('click', () => {
    navigator.clipboard.writeText(content).catch(() => {});
    copyBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
    setTimeout(() => { copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i>'; }, 1500);
  });

  const retryBtn = row.querySelector('.retry-msg-btn');
  retryBtn?.addEventListener('click', () => {
    if (messageIndex != null) retryMessage(state.currentSessionId, messageIndex);
  });

  scrollToBottom();

  return row;
}

function formatMessageTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function attachCodeBlockButtons(container) {
  container.querySelectorAll('pre').forEach(pre => {
    if (pre.querySelector('.code-header')) return;

    const code = pre.querySelector('code');
    const lang = code?.className.replace('language-', '') || 'code';
    
    const header = document.createElement('div');
    header.className = 'code-header';
    header.innerHTML = `
      <span class="lang-name">${lang}</span>
      <div class="code-actions">
        <button class="code-btn copy-btn"><i class="fa-solid fa-copy"></i> Copy</button>
        <button class="code-btn diff-btn"><i class="fa-solid fa-code-compare"></i> View Diff</button>
      </div>
    `;

    header.querySelector('.copy-btn').addEventListener('click', () => {
      navigator.clipboard.writeText(code.innerText);
      header.querySelector('.copy-btn').innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
      setTimeout(() => {
        header.querySelector('.copy-btn').innerHTML = '<i class="fa-solid fa-copy"></i> Copy';
      }, 2000);
    });

    header.querySelector('.diff-btn').addEventListener('click', () => {
      openCodeDiffModal(code.innerText);
    });

    pre.insertBefore(header, pre.firstChild);
  });
}

function scrollToBottom() {
  DOM.chatBody.scrollTop = DOM.chatBody.scrollHeight;
}

// SEND MESSAGE CONTROLLER
// Generations are tracked per-session (state.activeStreams) rather than globally, so
// switching sessions or opening a new one never interrupts a response still in flight -
// it keeps streaming in the background and is saved to the RIGHT session when it completes.
async function sendMessage() {
  const promptText = DOM.userPromptInput.value.trim();

  if (!promptText) return;

  const session = getCurrentSession();
  if (!session) return;

  const targetSessionId = session.id;
  if (state.activeStreams[targetSessionId]) return; // already generating in this session

  // Title generation if first message
  if (session.messages.length === 0) {
    session.title = promptText.slice(0, 30) + '...';
    renderHistoryList();
  }

  // Push User Message
  session.messages.push({ role: 'user', content: promptText, timestamp: Date.now() });
  saveSessionsToStorage(session);

  DOM.welcomeScreen.classList.add('hidden');
  DOM.messagesContainer.classList.remove('hidden');
  appendMessageUI('user', promptText, null, session.messages[session.messages.length - 1].timestamp, session.messages.length - 1);

  // Clear Inputs
  DOM.userPromptInput.value = '';
  autoResizeTextarea();

  startGeneration(targetSessionId);
}

// Retry a message: for a user message, resend it as-is; for an assistant message,
// regenerate it. Both converge on truncating history back to the last user message
// and starting a fresh generation from there.
function retryMessage(sessionId, messageIndex) {
  const session = state.sessions.find(s => s.id === sessionId);
  if (!session || state.activeStreams[sessionId] || messageIndex == null) return;

  const msg = session.messages[messageIndex];
  if (!msg) return;

  const truncateAt = msg.role === 'user' ? messageIndex + 1 : messageIndex;
  session.messages = session.messages.slice(0, truncateAt);
  saveSessionsToStorage(session);

  if (state.currentSessionId === sessionId) {
    renderCurrentSessionMessages();
  }

  startGeneration(sessionId);
}

// Kicks off (or restarts) generation of an assistant reply for a session's current
// message history. Used by both sendMessage() and retryMessage().
function startGeneration(sessionId) {
  const session = state.sessions.find(s => s.id === sessionId);
  if (!session || state.activeStreams[sessionId]) return;

  const isCurrent = state.currentSessionId === sessionId;
  const assistantRow = isCurrent
    ? appendMessageUI('assistant', '<i class="fa-solid fa-spinner fa-spin"></i> Connecting to Qwen3 Coder 30B...')
    : null;

  state.activeStreams[sessionId] = {
    fullText: '',
    startTime: Date.now(),
    ttft: 0,
    textElement: assistantRow ? assistantRow.querySelector('.message-text') : null,
    row: assistantRow,
    controller: new AbortController()
  };

  updateGeneratingUIForCurrentSession();

  // Intentionally not awaited - this keeps generating independently of whatever
  // session the user navigates to next.
  if (state.backendMode === 'fastapi') {
    sendFastApiRequest(session.messages, sessionId);
  } else if (state.backendMode === 'ollama') {
    sendOllamaDirectRequest(session.messages, sessionId);
  } else {
    const lastUserMsg = [...session.messages].reverse().find(m => m.role === 'user');
    sendSimulatedDemoResponse(lastUserMsg ? lastUserMsg.content : '', sessionId);
  }
}

// Appends a streamed text chunk to a session's in-progress generation, updating the
// live DOM only if that session is the one currently being viewed.
function appendStreamChunk(sessionId, textPiece) {
  const s = state.activeStreams[sessionId];
  if (!s) return;

  s.fullText += textPiece;
  if (!s.ttft) s.ttft = Date.now() - s.startTime;

  if (state.currentSessionId === sessionId) {
    s.textElement.innerHTML = marked.parse(s.fullText);
    attachCodeBlockButtons(s.row);
    scrollToBottom();
  }
}

// Finalizes a session's generation: saves the message to the CORRECT session
// (not whatever session happens to be open right now), and notifies via toast
// if the user has since navigated away from it.
function finishStream(sessionId, opts = {}) {
  const s = state.activeStreams[sessionId];
  if (!s) return;

  const session = state.sessions.find(sess => sess.id === sessionId);
  const isCurrent = state.currentSessionId === sessionId;
  delete state.activeStreams[sessionId];

  if (opts.errorMessage) {
    if (isCurrent) {
      s.textElement.innerHTML = `<div class="metric-badge sec-fail"><i class="fa-solid fa-triangle-exclamation"></i> Error: ${escapeHTML(opts.errorMessage)}</div><p>Ensure FastAPI backend (<code>http://localhost:8000</code>) or Ollama is running.</p>`;
    } else if (session) {
      showToast('error', `Generation failed in "${session.title}"`, () => jumpToSession(sessionId));
    }
    updateGeneratingUIForCurrentSession();
    return;
  }

  if (opts.aborted) {
    if (isCurrent) {
      s.textElement.innerHTML += `<p class="help-text"><em>Generation stopped by user.</em></p>`;
    }
    updateGeneratingUIForCurrentSession();
    return;
  }

  if (!session) { updateGeneratingUIForCurrentSession(); return; } // session was deleted mid-stream

  const tokens = Math.round(s.fullText.length / 4);
  const elapsedSec = (Date.now() - s.startTime) / 1000;
  const speed = Math.round(tokens / (elapsedSec || 1));
  const metrics = { speed, time: s.ttft || 280, model: state.modelName };

  session.messages.push({ role: 'assistant', content: s.fullText, metrics, timestamp: Date.now() });
  saveSessionsToStorage(session);

  if (isCurrent) {
    renderCurrentSessionMessages();
  } else {
    renderHistoryList();
    showToast('success', `Response ready in "${session.title}"`, () => jumpToSession(sessionId));
  }

  updateGeneratingUIForCurrentSession();
}

function updateGeneratingUIForCurrentSession() {
  toggleGeneratingUI(!!state.activeStreams[state.currentSessionId]);
}

function jumpToSession(sessionId) {
  state.currentSessionId = sessionId;
  renderHistoryList();
  renderCurrentSessionMessages();
}

function showToast(type, message, onClick) {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation';
  toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHTML(message)}</span>`;
  toast.addEventListener('click', () => {
    onClick?.();
    toast.remove();
  });
  DOM.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 8000);
}

// FASTAPI BACKEND API STACK
async function sendFastApiRequest(messages, sessionId) {
  const s = state.activeStreams[sessionId];
  try {
    const response = await fetch(`${state.fastApiUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(state.authToken ? { 'Authorization': `Bearer ${state.authToken}` } : {})
      },
      body: JSON.stringify({
        model: state.modelName,
        messages: messages,
        temperature: state.temperature,
        mode: state.currentMode
      }),
      signal: s.controller.signal
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({ detail: response.statusText }));
      throw new Error(errData.detail || `FastAPI error ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      appendStreamChunk(sessionId, decoder.decode(value));
    }

    finishStream(sessionId);
  } catch (err) {
    finishStream(sessionId, err.name === 'AbortError' ? { aborted: true } : { errorMessage: err.message });
  }
}

// DIRECT OLLAMA BACKEND STACK
async function sendOllamaDirectRequest(messages, sessionId) {
  const s = state.activeStreams[sessionId];
  try {
    const formattedMessages = [
      { role: 'system', content: state.systemPrompt },
      ...messages
    ];

    const response = await fetch(`${state.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: state.modelName,
        messages: formattedMessages,
        options: { temperature: state.temperature },
        stream: true
      }),
      signal: s.controller.signal
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = await response.json();
        detail = errBody.error || '';
      } catch (e) { /* non-JSON error body */ }

      if (response.status === 404 || /not found/i.test(detail)) {
        throw new Error(`Model "${state.modelName}" is not pulled yet. Run: ollama pull ${state.modelName}`);
      }
      throw new Error(detail || `Ollama direct API error (${response.status}). Ensure Ollama is running at ${state.ollamaUrl}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunkStr = decoder.decode(value);
      const lines = chunkStr.split('\n').filter(Boolean);

      for (const line of lines) {
        try {
          const json = JSON.parse(line);
          if (json.message?.content) {
            appendStreamChunk(sessionId, json.message.content);
          }
        } catch (e) { /* partial chunk */ }
      }
    }

    finishStream(sessionId);
  } catch (err) {
    finishStream(sessionId, err.name === 'AbortError' ? { aborted: true } : { errorMessage: err.message });
  }
}

// DEMO / SIMULATED ENGINE MODE
async function sendSimulatedDemoResponse(prompt, sessionId) {
  const s = state.activeStreams[sessionId];
  let demoResponse = '';

  if (state.currentMode === 'codegen') {
    demoResponse = `### ⚡ Qwen3 Coder 30B - Code Generation Result

Here is the production-ready code implementation generated according to your architecture design:

\`\`\`python
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, EmailStr
import time

app = FastAPI(
    title="Roadmap AI Coder Service",
    version="1.0.0",
    description="Engineered with Qwen3 Coder 30B & FastAPI"
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

class UserSchema(BaseModel):
    id: int
    username: str
    email: EmailStr
    is_active: bool = True

@app.post("/api/v1/coder/execute", response_model=dict)
async def execute_code_task(payload: dict, token: str = Depends(oauth2_scheme)):
    """Executes high-performance code optimization tasks."""
    start_time = time.time()
    
    # Process code review or SQL query
    result = {
        "status": "success",
        "processed_by": "qwen3-coder:30b",
        "execution_time_ms": round((time.time() - start_time) * 1000, 2)
    }
    return result
\`\`\`

#### Key Highlights:
- Built with **FastAPI** async endpoint design pattern
- Standard **Pydantic v2** data schema validation
- Integrated OAuth2 Bearer security layer ready for JWT authentication.`;
  } else if (state.currentMode === 'review') {
    demoResponse = `### 🔍 Qwen3 Coder 30B - Code Audit & Security Review

<div class="audit-report-card">
  <div class="audit-metrics">
    <span class="metric-badge sec-warn"><i class="fa-solid fa-triangle-exclamation"></i> Security: SQL Injection Risk</span>
    <span class="metric-badge sec-pass"><i class="fa-solid fa-circle-check"></i> Syntax: Valid Python 3.11</span>
  </div>
  <p><strong>Audit Finding:</strong> Direct string concatenation in raw SQL queries exposes the database to critical SQL Injection vulnerabilities. Database connections were also left unclosed, causing memory leaks under high throughput.</p>
</div>

#### Refactored Security Patch:
\`\`\`python
import sqlite3
from typing import List, Dict, Any

def get_user_data_secure(user_id: int) -> List[Dict[str, Any]]:
    """Fetches user record using parameterized queries and proper context handling."""
    query = "SELECT id, username, email FROM users WHERE id = ?"
    
    with sqlite3.connect('app.db') as conn:
        cursor = conn.cursor()
        cursor.execute(query, (user_id,))
        columns = [col[0] for col in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]
\`\`\``;
  } else if (state.currentMode === 'sql') {
    demoResponse = `### 🗄️ Qwen3 Coder 30B - SQL Optimization Analysis

#### Performance Bottleneck:
- Missing composite index on \`orders(user_id, created_at)\` causes a full sequential table scan across 5M rows.
- Unindexed \`LEFT JOIN\` filtering on \`u.status\` forces heavy temporary tables.

#### Optimized Query:
\`\`\`sql
-- Recommended Composite Index
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_user_created 
ON orders (user_id, created_at) INCLUDE (amount);

-- Optimized Query using CTE & Filtering First
WITH ActiveUsers AS (
    SELECT id, username 
    FROM users 
    WHERE status = 'ACTIVE'
)
SELECT 
    u.id, 
    u.username, 
    COUNT(o.id) AS total_orders, 
    COALESCE(SUM(o.amount), 0) AS total_spent
FROM ActiveUsers u
JOIN orders o ON u.id = o.user_id AND o.created_at >= '2025-01-01'
GROUP BY u.id, u.username
ORDER BY total_spent DESC
LIMIT 50;
\`\`\``;
  } else {
    demoResponse = `Hello! I am **ROADMAP AI CODER**, powered by the **Qwen3 Coder 30B** model and serving via **FastAPI & Ollama architecture**.

I can assist you with:
1. ⚡ **Code Generation**: Writing clean REST APIs, Pydantic models, async services, and frontend UI components.
2. 🔍 **Code Review & Audits**: Finding security bugs (SQLi, XSS, Buffer overflows), memory leaks, and PEP8 compliance.
3. 🗄️ **SQL Optimization**: Tuning PostgreSQL/MySQL queries with EXPLAIN plans and index recommendations.

How can I help with your codebase today?`;
  }

  // Stream output character by character
  const chunks = demoResponse.split(/(.{4})/g).filter(Boolean);

  for (const chunk of chunks) {
    if (s.controller.signal.aborted) {
      finishStream(sessionId, { aborted: true });
      return;
    }
    await new Promise(r => setTimeout(r, 15));
    appendStreamChunk(sessionId, chunk);
  }

  finishStream(sessionId);
}

function stopStreaming() {
  const s = state.activeStreams[state.currentSessionId];
  if (s) s.controller.abort();
}

function toggleGeneratingUI(isGenerating) {
  if (isGenerating) {
    DOM.sendPromptBtn.classList.add('hidden');
    DOM.stopStreamBtn.classList.remove('hidden');
  } else {
    DOM.sendPromptBtn.classList.remove('hidden');
    DOM.stopStreamBtn.classList.add('hidden');
  }
}

// HEALTH CHECK / CONNECTION TEST
async function checkBackendStatus(showNotice = false) {
  DOM.statusText.textContent = 'Connecting...';
  const dot = DOM.backendStatusPill.querySelector('.status-dot');

  try {
    if (state.backendMode === 'fastapi') {
      const res = await fetch(`${state.fastApiUrl}/health`, { method: 'GET' }).catch(() => null);
      if (res && res.ok) {
        DOM.statusText.textContent = 'FastAPI: 8000 Online';
        dot.className = 'status-dot online';
        if (showNotice) alert('✅ FastAPI Backend (http://localhost:8000) is connected!');
      } else {
        DOM.statusText.textContent = 'FastAPI: Offline (Demo Active)';
        dot.className = 'status-dot offline';
        if (showNotice) alert('⚠️ Could not connect to FastAPI at http://localhost:8000. Switch to Demo Mode or launch backend/main.py!');
      }
    } else if (state.backendMode === 'ollama') {
      const res = await fetch(`${state.ollamaUrl}/api/tags`, { method: 'GET' }).catch(() => null);
      if (res && res.ok) {
        DOM.statusText.textContent = 'Ollama: 11434 Online';
        dot.className = 'status-dot online';
        if (showNotice) alert('✅ Ollama API (http://localhost:11434) is connected!');
      } else {
        DOM.statusText.textContent = 'Ollama: Offline';
        dot.className = 'status-dot offline';
        if (showNotice) alert('⚠️ Ollama is not running on port 11434.');
      }
    } else {
      DOM.statusText.textContent = 'Demo Simulated Engine';
      dot.className = 'status-dot online';
      if (showNotice) alert('✨ Interactive Demo Mode active.');
    }
  } catch (e) {
    DOM.statusText.textContent = 'Status Check Failed';
    dot.className = 'status-dot offline';
  }
}

// MODAL CONTROLLERS
const SETTINGS_ADMIN_EMAIL = 'ai_team@roadmapit.com';

function isSettingsAdmin() {
  return state.userEmail === SETTINGS_ADMIN_EMAIL;
}

function updateAdminUI() {
  const isAdmin = isSettingsAdmin();
  if (DOM.openSettingsBtn) {
    DOM.openSettingsBtn.disabled = !isAdmin;
    DOM.openSettingsBtn.title = isAdmin ? 'Backend Settings' : 'Architecture & Engine Configuration is restricted to administrators';
  }
}

function openSettingsModal() {
  if (!isSettingsAdmin()) {
    alert('Architecture & Engine Configuration is restricted to administrators.');
    return;
  }
  DOM.settingFastApiUrl.value = state.fastApiUrl;
  DOM.settingOllamaUrl.value = state.ollamaUrl;
  DOM.settingModelName.value = state.modelName;
  DOM.settingTemperature.value = state.temperature;
  DOM.tempValueDisplay.textContent = state.temperature;
  DOM.settingSystemPrompt.value = state.systemPrompt;
  DOM.settingAuthToken.value = state.authToken;
  DOM.settingsModal.classList.remove('hidden');
}

function saveSettings() {
  state.fastApiUrl = DOM.settingFastApiUrl.value.trim();
  state.ollamaUrl = DOM.settingOllamaUrl.value.trim();
  state.modelName = DOM.settingModelName.value.trim();
  state.temperature = parseFloat(DOM.settingTemperature.value);
  state.systemPrompt = DOM.settingSystemPrompt.value.trim();

  DOM.settingsModal.classList.add('hidden');
  checkBackendStatus();
}

const AUTH_MODE_CONFIG = {
  login: { btnHtml: '<i class="fa-solid fa-right-to-bracket"></i> Sign In', pwLabel: 'Password', endpoint: 'login' },
  register: { btnHtml: '<i class="fa-solid fa-user-plus"></i> Register', pwLabel: 'Password', endpoint: 'register' },
  reset: { btnHtml: '<i class="fa-solid fa-key"></i> Reset Password', pwLabel: 'New Password', endpoint: 'reset-password' }
};

function switchAuthTab(mode) {
  state.authMode = mode;
  const cfg = AUTH_MODE_CONFIG[mode] || AUTH_MODE_CONFIG.login;

  DOM.tabLogin.classList.toggle('active', mode === 'login');
  DOM.tabRegister.classList.toggle('active', mode === 'register');
  DOM.authSubmitBtn.innerHTML = cfg.btnHtml;
  DOM.authPasswordLabel.textContent = cfg.pwLabel;
  DOM.forgotPasswordBtn.classList.toggle('hidden', mode !== 'login');
  DOM.authPassword.value = '';
  DOM.authStatusMsg.classList.add('hidden');
}

async function handleLogin() {
  const email = DOM.authEmail.value.trim();
  const password = DOM.authPassword.value;
  const endpoint = (AUTH_MODE_CONFIG[state.authMode] || AUTH_MODE_CONFIG.login).endpoint;

  DOM.authSubmitBtn.disabled = true;
  DOM.authStatusMsg.classList.add('hidden');

  try {
    const response = await fetch(`${state.fastApiUrl}/auth/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.detail || `Request failed (${response.status})`);
    }

    if (state.authMode === 'reset') {
      DOM.authStatusMsg.classList.remove('hidden');
      DOM.authStatusMsg.className = 'auth-status-msg metric-badge sec-pass';
      DOM.authStatusMsg.textContent = `Password updated for ${email}. Please sign in.`;
      setTimeout(() => switchAuthTab('login'), 1400);
      return;
    }

    state.userEmail = data.email;
    state.authToken = data.access_token;

    localStorage.setItem('roadmap_user_email', state.userEmail);
    localStorage.setItem('roadmap_auth_token', state.authToken);

    updateUIState();
    updateAdminUI();

    // Restore this account's chat history from the backend instead of starting blank
    await loadHistoryFromBackend();
    loadOrCreateSession();

    DOM.authStatusMsg.classList.remove('hidden');
    DOM.authStatusMsg.className = 'auth-status-msg metric-badge sec-pass';
    DOM.authStatusMsg.textContent = state.authMode === 'register'
      ? `Account created successfully as ${state.userEmail}`
      : `Authenticated successfully as ${state.userEmail}`;

    setTimeout(() => {
      DOM.authModal.classList.add('hidden');
    }, 1000);

  } catch (err) {
    DOM.authStatusMsg.classList.remove('hidden');
    DOM.authStatusMsg.className = 'auth-status-msg metric-badge sec-fail';
    DOM.authStatusMsg.textContent = err.message || 'Could not reach FastAPI backend at ' + state.fastApiUrl;
  } finally {
    DOM.authSubmitBtn.disabled = false;
  }
}

function handleLogout() {
  state.authToken = null;
  state.userEmail = null;

  localStorage.removeItem('roadmap_auth_token');
  localStorage.removeItem('roadmap_user_email');

  updateUIState();
  updateAdminUI();

  DOM.authEmail.value = '';
  DOM.authPassword.value = '';
  switchAuthTab('login');
  DOM.authModal.classList.remove('hidden');
}

function openCodeDiffModal(codeContent) {
  DOM.diffOriginalCode.textContent = codeContent;
  DOM.diffOptimizedCode.textContent = `# Refactored by Qwen3 Coder 30B\n${codeContent}`;
  hljs.highlightElement(DOM.diffOriginalCode);
  hljs.highlightElement(DOM.diffOptimizedCode);
  DOM.codeDiffModal.classList.remove('hidden');
}

function exportChatSession() {
  const session = getCurrentSession();
  if (!session) return;

  const textContent = session.messages.map(msg => {
    const label = msg.role === 'user' ? 'You' : 'Assistant';
    return `${label}:\n${msg.content}`;
  }).join('\n\n' + '-'.repeat(40) + '\n\n');

  const dataStr = "data:text/plain;charset=utf-8," + encodeURIComponent(textContent);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `${session.title.replace(/[^a-z0-9]/gi, '_')}.txt`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

function updateUIState() {
  const isLoggedIn = !!state.userEmail;

  DOM.backendStatusPill.classList.toggle('hidden', !isLoggedIn);
  DOM.userProfileBar.classList.toggle('hidden', !isLoggedIn);
  DOM.guestLoginBtn.classList.toggle('hidden', isLoggedIn);

  if (isLoggedIn) {
    DOM.userName.textContent = state.userEmail.split('@')[0];
    DOM.userRole.textContent = 'FastAPI Auth • Logged In';
  }
}

function escapeHTML(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}
