import * as vscode from 'vscode';
import { PicoClient, PicoMessage } from '../providers/PicoClient';

interface ChatMessage {
    role: 'user' | 'assistant' | 'error';
    content: string;
    messageId?: string;
}

interface ChatSession {
    id: string;
    label: string;
    picoSessionId: string;
    messages: ChatMessage[];
    createdAt: number;
}

const STORAGE_KEY_SESSIONS = 'picoclaw.chatSessions';
const STORAGE_KEY_ACTIVE = 'picoclaw.activeSessionId';

export class ChatPanelProvider implements vscode.WebviewViewProvider {
    private view?: vscode.WebviewView;
    private sessions: ChatSession[] = [];
    private activeSessionId!: string;
    private pendingMessageIds = new Set<string>();

    constructor(
        private readonly extensionUri: vscode.Uri,
        private readonly client: PicoClient,
        private readonly workspaceRoot: string,
        private readonly context: vscode.ExtensionContext,
    ) {
        const restored = this.loadSessions();
        if (!restored) {
            const initial = this.createSession();
            this.activeSessionId = initial.id;
        }

        client.on('message.create', (msg) => this.handleServerMessage(msg));
        client.on('message.update', (msg) => this.handleServerUpdate(msg));
        client.on('typing.start', () => this.postToWebview({ type: 'status', state: 'thinking' }));
        client.on('typing.stop', () => this.postToWebview({ type: 'status', state: 'idle' }));
        client.on('error', (msg) => {
            const content = msg.payload?.message || 'Unknown error';
            const session = this.getActiveSession();
            session?.messages.push({ role: 'error', content });
            this.postToWebview({ type: 'error', content });
            this.postToWebview({ type: 'status', state: 'idle' });
            this.saveSessions();
        });
    }

    /**
     * Load sessions from persistent workspace storage.
     * Returns true if sessions were restored, false if starting fresh.
     */
    private loadSessions(): boolean {
        const stored = this.context.workspaceState.get<ChatSession[]>(STORAGE_KEY_SESSIONS);
        const activeId = this.context.workspaceState.get<string>(STORAGE_KEY_ACTIVE);
        if (stored && stored.length > 0) {
            this.sessions = stored;
            this.activeSessionId = activeId && stored.some(s => s.id === activeId)
                ? activeId
                : stored[stored.length - 1].id;
            return true;
        }
        this.activeSessionId = '';
        return false;
    }

    /** Persist current sessions to workspace storage. */
    private saveSessions(): void {
        this.context.workspaceState.update(STORAGE_KEY_SESSIONS, this.sessions);
        this.context.workspaceState.update(STORAGE_KEY_ACTIVE, this.activeSessionId);
    }

    public syncInitialSession(picoClient: PicoClient): void {
        const session = this.getActiveSession();
        if (session) {
            picoClient.setSessionId(session.picoSessionId);
        }
    }

    resolveWebviewView(
        webviewView: vscode.WebviewView,
        _context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ): void {
        this.view = webviewView;
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this.extensionUri],
        };
        webviewView.webview.html = this.getHtml();

        webviewView.onDidChangeVisibility(() => {
            if (webviewView.visible) {
                this.restoreState();
            }
        });

        webviewView.webview.onDidReceiveMessage(async (msg) => {
            switch (msg.type) {
                case 'send':
                    this.sendToAgentFromWebview(msg.content);
                    break;
                case 'newChat':
                    await this.handleNewChat();
                    break;
                case 'switchChat':
                    await this.handleSwitchChat(msg.sessionId);
                    break;
                case 'deleteChat':
                    await this.handleDeleteChat(msg.sessionId);
                    break;
                case 'ready':
                    this.restoreState();
                    break;
            }
        });
    }

    private createSession(): ChatSession {
        const id = `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const num = this.sessions.length + 1;
        const session: ChatSession = {
            id,
            label: `Chat ${num}`,
            picoSessionId: `pico-${id}`,
            messages: [],
            createdAt: Date.now(),
        };
        this.sessions.push(session);
        return session;
    }

    private getActiveSession(): ChatSession | undefined {
        return this.sessions.find(s => s.id === this.activeSessionId);
    }

    private async handleNewChat(): Promise<void> {
        const session = this.createSession();
        this.activeSessionId = session.id;
        this.saveSessions();
        try {
            await this.client.switchSession(session.picoSessionId);
        } catch { /* auto-reconnect */ }
        this.restoreState();
    }

    private async handleSwitchChat(sessionId: string): Promise<void> {
        const target = this.sessions.find(s => s.id === sessionId);
        if (!target || target.id === this.activeSessionId) return;
        this.activeSessionId = target.id;
        this.saveSessions();
        try {
            await this.client.switchSession(target.picoSessionId);
        } catch { /* auto-reconnect */ }
        this.restoreState();
    }

    private async handleDeleteChat(sessionId: string): Promise<void> {
        if (this.sessions.length <= 1) return;
        const idx = this.sessions.findIndex(s => s.id === sessionId);
        if (idx === -1) return;
        this.sessions.splice(idx, 1);
        if (this.activeSessionId === sessionId) {
            const next = this.sessions[Math.min(idx, this.sessions.length - 1)];
            this.activeSessionId = next.id;
            try {
                await this.client.switchSession(next.picoSessionId);
            } catch { /* auto-reconnect */ }
        }
        this.saveSessions();
        this.restoreState();
    }

    private restoreState(): void {
        const session = this.getActiveSession();
        this.postToWebview({
            type: 'fullState',
            sessions: this.sessions.map(s => ({
                id: s.id,
                label: s.label,
                messageCount: s.messages.length,
            })),
            activeSessionId: this.activeSessionId,
            messages: session?.messages || [],
            connected: this.client.isConnected,
        });
    }

    /**
     * Wraps the user message with the IDE workspace context so PicoClaw
     * operates on the correct directory regardless of its own config.
     */
    private withWorkspaceContext(message: string): string {
        if (!this.workspaceRoot) return message;
        return `[Workspace: ${this.workspaceRoot}]\n\n${message}`;
    }

    private sendToAgentFromWebview(message: string): void {
        const session = this.getActiveSession();
        session?.messages.push({ role: 'user', content: message });
        this.saveSessions();
        try {
            this.client.sendMessage(this.withWorkspaceContext(message));
        } catch (err: any) {
            session?.messages.push({ role: 'error', content: err.message });
            this.saveSessions();
            this.postToWebview({ type: 'error', content: err.message });
        }
    }

    public sendToAgent(message: string, prefix?: string): void {
        const full = prefix ? `${prefix}\n\n${message}` : message;
        const session = this.getActiveSession();
        session?.messages.push({ role: 'user', content: message });
        this.saveSessions();
        this.postToWebview({ type: 'userMessage', content: message });
        try {
            this.client.sendMessage(this.withWorkspaceContext(full));
        } catch (err: any) {
            session?.messages.push({ role: 'error', content: err.message });
            this.saveSessions();
            this.postToWebview({ type: 'error', content: err.message });
        }
    }

    public updateConnectionStatus(): void {
        this.postToWebview({ type: 'connectionStatus', connected: this.client.isConnected });
    }

    /**
     * message.create = placeholder from PicoClaw. Do NOT store in history yet.
     * Create a temporary bubble in the webview so the user sees something is happening.
     */
    private handleServerMessage(msg: PicoMessage): void {
        const content = msg.payload?.content || '';
        const messageId = msg.payload?.message_id;
        if (messageId) {
            this.pendingMessageIds.add(messageId);
        }
        this.postToWebview({ type: 'pendingMessage', content, messageId });
        this.postToWebview({ type: 'status', state: 'generating' });
    }

    /**
     * message.update = final (or streaming) content from PicoClaw.
     * Now commit to session history and update the bubble.
     */
    private handleServerUpdate(msg: PicoMessage): void {
        const content = msg.payload?.content || '';
        const messageId = msg.payload?.message_id;

        const session = this.getActiveSession();
        if (session && messageId) {
            const wasPending = this.pendingMessageIds.delete(messageId);
            const existing = session.messages.find(
                m => m.role === 'assistant' && m.messageId === messageId,
            );
            if (existing) {
                existing.content = content;
            } else if (wasPending || !existing) {
                session.messages.push({ role: 'assistant', content, messageId });
            }
        } else if (session) {
            session.messages.push({ role: 'assistant', content, messageId });
        }

        this.saveSessions();
        this.postToWebview({ type: 'assistantUpdate', content, messageId });
    }

    private postToWebview(data: any): void {
        this.view?.webview.postMessage(data);
    }

    private getHtml(): string {
        return /*html*/ `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
    :root {
        --bg: var(--vscode-editor-background);
        --fg: var(--vscode-editor-foreground);
        --input-bg: var(--vscode-input-background);
        --input-border: var(--vscode-input-border);
        --btn-bg: var(--vscode-button-background);
        --btn-fg: var(--vscode-button-foreground);
        --border: var(--vscode-panel-border);
        --accent: var(--vscode-focusBorder);
        --hover-bg: var(--vscode-list-hoverBackground);
        --badge-bg: var(--vscode-badge-background);
        --badge-fg: var(--vscode-badge-foreground);
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
        font-family: var(--vscode-font-family);
        font-size: var(--vscode-font-size);
        color: var(--fg);
        background: var(--bg);
        display: flex; flex-direction: column; height: 100vh;
    }

    /* ── Header ── */
    #header {
        padding: 6px 10px; border-bottom: 1px solid var(--border);
        display: flex; align-items: center; gap: 8px; flex-shrink: 0;
    }
    #status-dot { width: 8px; height: 8px; border-radius: 50%; background: #28a745; flex-shrink: 0; }
    #status-dot.disconnected { background: #dc3545; }
    #header-title { font-weight: 600; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #new-chat-btn {
        background: var(--btn-bg); color: var(--btn-fg);
        border: none; border-radius: 4px; cursor: pointer;
        padding: 2px 8px; font-size: 14px; line-height: 1.4; flex-shrink: 0;
    }
    #new-chat-btn:hover { opacity: 0.85; }

    /* ── Session tabs ── */
    #session-bar {
        display: none; overflow-x: auto;
        border-bottom: 1px solid var(--border); flex-shrink: 0; scrollbar-width: thin;
    }
    .session-tab {
        padding: 5px 10px; cursor: pointer; white-space: nowrap; font-size: 0.85em;
        border-bottom: 2px solid transparent;
        display: flex; align-items: center; gap: 6px; flex-shrink: 0; opacity: 0.65;
    }
    .session-tab:hover { background: var(--hover-bg); opacity: 0.85; }
    .session-tab.active { border-bottom-color: var(--accent); opacity: 1; font-weight: 500; }
    .tab-close {
        font-size: 12px; cursor: pointer; opacity: 0.5;
        border: none; background: none; color: var(--fg); padding: 0 2px;
    }
    .tab-close:hover { opacity: 1; }
    .msg-count {
        font-size: 0.75em; background: var(--badge-bg); color: var(--badge-fg);
        border-radius: 8px; padding: 0 5px; min-width: 16px; text-align: center;
    }

    /* ── Status bar ── */
    #status-bar {
        display: none; padding: 6px 12px;
        border-bottom: 1px solid var(--border);
        font-size: 0.85em; opacity: 0.8;
        align-items: center; gap: 8px; flex-shrink: 0;
        background: var(--input-bg);
    }
    #status-bar.active { display: flex; }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
    .status-indicator {
        width: 6px; height: 6px; border-radius: 50%; background: var(--accent);
        animation: pulse 1.2s ease-in-out infinite;
    }
    #status-text { flex: 1; }
    #status-timer { font-variant-numeric: tabular-nums; opacity: 0.6; }

    /* ── Chat area ── */
    #chat-container { flex: 1; overflow-y: auto; padding: 12px; }
    .msg {
        margin-bottom: 12px; padding: 10px 14px; border-radius: 8px;
        line-height: 1.6; white-space: pre-wrap; word-wrap: break-word; max-width: 90%;
    }
    .msg.user {
        background: var(--btn-bg); color: var(--btn-fg);
        margin-left: auto; border-bottom-right-radius: 2px;
    }
    .msg.assistant {
        background: var(--input-bg); border: 1px solid var(--border);
        border-bottom-left-radius: 2px;
    }
    .msg.assistant.pending { opacity: 0.5; font-style: italic; }
    .msg.error {
        color: var(--vscode-errorForeground);
        border: 1px solid var(--vscode-errorForeground); font-size: 0.9em;
    }
    .empty-state {
        display: flex; align-items: center; justify-content: center;
        height: 100%; opacity: 0.4; font-style: italic; text-align: center; padding: 20px;
    }
    pre {
        background: rgba(0,0,0,0.15); padding: 8px; border-radius: 4px;
        overflow-x: auto; margin: 6px 0;
    }
    code { font-family: var(--vscode-editor-font-family); font-size: 0.9em; }

    /* ── Input area ── */
    #input-area {
        padding: 8px 12px; border-top: 1px solid var(--border);
        display: flex; gap: 6px; flex-shrink: 0;
    }
    #msg-input {
        flex: 1; padding: 8px 10px;
        background: var(--input-bg); color: var(--fg);
        border: 1px solid var(--input-border); border-radius: 6px;
        font-family: inherit; font-size: inherit;
        resize: none; min-height: 36px; max-height: 150px;
    }
    #send-btn {
        padding: 8px 16px; background: var(--btn-bg); color: var(--btn-fg);
        border: none; border-radius: 6px; cursor: pointer;
    }
</style>
</head>
<body>
    <div id="header">
        <div id="status-dot"></div>
        <span id="header-title">PicoClaw</span>
        <button id="new-chat-btn" title="New Chat">+</button>
    </div>
    <div id="session-bar"></div>
    <div id="status-bar">
        <div class="status-indicator"></div>
        <span id="status-text">Thinking...</span>
        <span id="status-timer">0s</span>
    </div>
    <div id="chat-container"></div>
    <div id="input-area">
        <textarea id="msg-input" placeholder="Ask PicoClaw..." rows="1"></textarea>
        <button id="send-btn">Send</button>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const chat = document.getElementById('chat-container');
        const input = document.getElementById('msg-input');
        const sendBtn = document.getElementById('send-btn');
        const sessionBar = document.getElementById('session-bar');
        const newChatBtn = document.getElementById('new-chat-btn');
        const headerTitle = document.getElementById('header-title');
        const statusBar = document.getElementById('status-bar');
        const statusText = document.getElementById('status-text');
        const statusTimer = document.getElementById('status-timer');

        const messageElements = {};
        let timerInterval = null;
        let timerStart = 0;

        /* ── Status bar helpers ── */
        const STATUS_LABELS = {
            thinking: 'Thinking...',
            generating: 'Generating response...',
            idle: '',
        };

        function setStatus(state) {
            if (state === 'idle') {
                statusBar.classList.remove('active');
                stopTimer();
                return;
            }
            statusText.textContent = STATUS_LABELS[state] || state;
            if (!statusBar.classList.contains('active')) {
                statusBar.classList.add('active');
                startTimer();
            }
        }

        function startTimer() {
            stopTimer();
            timerStart = Date.now();
            statusTimer.textContent = '0s';
            timerInterval = setInterval(() => {
                const elapsed = Math.floor((Date.now() - timerStart) / 1000);
                if (elapsed < 60) {
                    statusTimer.textContent = elapsed + 's';
                } else {
                    const m = Math.floor(elapsed / 60);
                    const s = elapsed % 60;
                    statusTimer.textContent = m + 'm ' + s + 's';
                }
            }, 1000);
        }

        function stopTimer() {
            if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
        }

        /* ── Markdown formatting ── */
        function formatMd(text) {
            if (!text) return '';
            var bt = String.fromCharCode(96);
            var codeBlockRe = new RegExp(bt+bt+bt+'(\\\\w*)\\\\n([\\\\s\\\\S]*?)'+bt+bt+bt, 'g');
            var inlineCodeRe = new RegExp(bt+'([^'+bt+']+)'+bt, 'g');
            return text
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(codeBlockRe, '<pre><code>$2</code></pre>')
                .replace(inlineCodeRe, '<code>$1</code>')
                .replace(/\\n/g, '<br>');
        }

        function escapeHtml(text) {
            const d = document.createElement('div');
            d.textContent = text;
            return d.innerHTML;
        }

        /* ── Message rendering ── */
        function addMsg(content, cls, messageId) {
            const div = document.createElement('div');
            div.className = 'msg ' + cls;
            div.innerHTML = formatMd(content);
            chat.appendChild(div);
            chat.scrollTop = chat.scrollHeight;
            if (messageId) messageElements[messageId] = div;
            return div;
        }

        function clearChat() {
            Object.keys(messageElements).forEach(k => delete messageElements[k]);
            chat.innerHTML = '';
        }

        function showEmptyState() {
            if (chat.querySelectorAll('.msg').length === 0) {
                const el = document.createElement('div');
                el.className = 'empty-state';
                el.textContent = 'Start a conversation with PicoClaw';
                chat.appendChild(el);
            }
        }

        function removeEmptyState() {
            const el = chat.querySelector('.empty-state');
            if (el) el.remove();
        }

        /* ── Session tabs ── */
        function renderSessions(sessions, activeId) {
            sessionBar.innerHTML = '';
            if (sessions.length <= 1) { sessionBar.style.display = 'none'; return; }
            sessionBar.style.display = 'flex';
            sessions.forEach(s => {
                const tab = document.createElement('div');
                tab.className = 'session-tab' + (s.id === activeId ? ' active' : '');
                tab.innerHTML =
                    '<span>' + escapeHtml(s.label) + '</span>' +
                    (s.messageCount > 0 ? '<span class="msg-count">' + s.messageCount + '</span>' : '') +
                    (sessions.length > 1 ? '<button class="tab-close" data-id="' + s.id + '">&times;</button>' : '');
                tab.addEventListener('click', (e) => {
                    if (e.target.classList.contains('tab-close')) return;
                    vscode.postMessage({ type: 'switchChat', sessionId: s.id });
                });
                const closeBtn = tab.querySelector('.tab-close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        vscode.postMessage({ type: 'deleteChat', sessionId: closeBtn.dataset.id });
                    });
                }
                sessionBar.appendChild(tab);
            });
        }

        function renderMessages(messages) {
            clearChat();
            if (!messages || messages.length === 0) { showEmptyState(); return; }
            messages.forEach(m => addMsg(m.content, m.role, m.messageId));
        }

        /* ── Send ── */
        function send() {
            const text = input.value.trim();
            if (!text) return;
            removeEmptyState();
            addMsg(text, 'user');
            vscode.postMessage({ type: 'send', content: text });
            input.value = '';
            input.style.height = 'auto';
        }

        sendBtn.addEventListener('click', send);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
        });
        input.addEventListener('input', () => {
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 150) + 'px';
        });
        newChatBtn.addEventListener('click', () => vscode.postMessage({ type: 'newChat' }));

        /* ── Message handler ── */
        window.addEventListener('message', e => {
            const msg = e.data;
            switch (msg.type) {
                case 'fullState': {
                    renderSessions(msg.sessions, msg.activeSessionId);
                    renderMessages(msg.messages);
                    const dot = document.getElementById('status-dot');
                    if (dot) dot.className = msg.connected ? '' : 'disconnected';
                    const active = msg.sessions.find(s => s.id === msg.activeSessionId);
                    if (active) headerTitle.textContent = 'PicoClaw \u2014 ' + active.label;
                    setStatus('idle');
                    input.focus();
                    break;
                }
                case 'userMessage':
                    removeEmptyState();
                    addMsg(msg.content, 'user');
                    break;
                case 'pendingMessage': {
                    removeEmptyState();
                    if (msg.messageId && messageElements[msg.messageId]) break;
                    const el = addMsg(msg.content, 'assistant pending', msg.messageId);
                    if (msg.messageId) messageElements[msg.messageId] = el;
                    break;
                }
                case 'assistantUpdate': {
                    if (msg.messageId && messageElements[msg.messageId]) {
                        const el = messageElements[msg.messageId];
                        el.className = 'msg assistant';
                        el.innerHTML = formatMd(msg.content);
                        chat.scrollTop = chat.scrollHeight;
                    } else {
                        removeEmptyState();
                        addMsg(msg.content, 'assistant', msg.messageId);
                    }
                    break;
                }
                case 'status':
                    setStatus(msg.state);
                    break;
                case 'error':
                    removeEmptyState();
                    addMsg(msg.content, 'error');
                    setStatus('idle');
                    break;
                case 'connectionStatus': {
                    const dot = document.getElementById('status-dot');
                    if (dot) dot.className = msg.connected ? '' : 'disconnected';
                    break;
                }
            }
        });

        vscode.postMessage({ type: 'ready' });
    </script>
</body>
</html>`;
    }
}
