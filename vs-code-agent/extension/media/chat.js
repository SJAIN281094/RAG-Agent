// @ts-nocheck
(function () {
  const vscode = acquireVsCodeApi();
  const messagesEl = document.getElementById('messages');
  const welcomeEl = document.getElementById('welcome');
  const inputEl = document.getElementById('messageInput');
  const sendBtn = document.getElementById('sendBtn');
  const statusDot = document.getElementById('statusDot');

  let isStreaming = false;
  let currentResponseEl = null;
  let rawResponse = '';

  // ─── Auto-resize textarea ───
  inputEl.addEventListener('input', function () {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 150) + 'px';
  });

  // ─── Send on Enter ───
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming) sendMessage();
    }
  });

  // ─── Send button ───
  sendBtn.addEventListener('click', function () {
    if (isStreaming) {
      vscode.postMessage({ type: 'abort' });
      endResponse();
    } else {
      sendMessage();
    }
  });

  // ─── Quick action buttons ───
  document.querySelectorAll('.quick-action-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var action = btn.dataset.action;
      var text = getActionText(action);
      vscode.postMessage({ type: 'chat', text: text, action: action });
      addMessage('user', text);
    });
  });

  function getActionText(action) {
    var texts = {
      explain: 'Explain the selected code',
      fix: 'Fix any bugs in the selected code',
      refactor: 'Refactor the selected code',
      review: 'Review the selected code',
      test: 'Generate tests for the selected code',
      document: 'Add documentation to the selected code',
    };
    return texts[action] || action;
  }

  function sendMessage() {
    var text = inputEl.value.trim();
    if (!text) return;

    addMessage('user', text);
    vscode.postMessage({ type: 'chat', text: text, action: 'chat' });

    inputEl.value = '';
    inputEl.style.height = 'auto';
  }

  function addMessage(role, text, code, language) {
    if (welcomeEl) welcomeEl.style.display = 'none';

    var msgEl = document.createElement('div');
    msgEl.className = 'message ' + role;

    var label = document.createElement('div');
    label.className = 'message-label';
    label.textContent = role === 'user' ? 'You' : 'Agent';
    msgEl.appendChild(label);

    if (code) {
      var badge = document.createElement('div');
      badge.className = 'code-context';
      badge.textContent = 'Code context (' + (language || 'text') + ')';
      msgEl.appendChild(badge);
    }

    var content = document.createElement('div');
    content.className = 'message-content';
    if (role === 'user') {
      content.textContent = text;
    } else {
      content.innerHTML = renderMarkdown(text);
    }
    msgEl.appendChild(content);

    messagesEl.appendChild(msgEl);
    scrollToBottom();
    return content;
  }

  function startResponse() {
    if (welcomeEl) welcomeEl.style.display = 'none';

    isStreaming = true;
    rawResponse = '';
    sendBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
    sendBtn.classList.add('stop-btn');
    sendBtn.title = 'Stop generating';

    var msgEl = document.createElement('div');
    msgEl.className = 'message assistant';

    var label = document.createElement('div');
    label.className = 'message-label';
    label.textContent = 'Agent';
    msgEl.appendChild(label);

    var content = document.createElement('div');
    content.className = 'message-content';

    var typing = document.createElement('div');
    typing.className = 'typing-indicator';
    typing.innerHTML = '<span></span><span></span><span></span>';
    content.appendChild(typing);

    msgEl.appendChild(content);
    messagesEl.appendChild(msgEl);
    scrollToBottom();

    currentResponseEl = content;
  }

  function appendChunk(text) {
    if (!currentResponseEl) return;
    rawResponse += text;

    // Remove typing indicator on first chunk
    var typing = currentResponseEl.querySelector('.typing-indicator');
    if (typing) typing.remove();

    currentResponseEl.innerHTML = renderMarkdown(rawResponse);
    scrollToBottom();
  }

  function endResponse() {
    isStreaming = false;
    currentResponseEl = null;
    sendBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2L11 13"></path><path d="M22 2L15 22L11 13L2 9L22 2Z"></path></svg>';
    sendBtn.classList.remove('stop-btn');
    sendBtn.title = 'Send message';
  }

  function showError(text) {
    if (currentResponseEl) {
      var typing = currentResponseEl.querySelector('.typing-indicator');
      if (typing) typing.remove();
      currentResponseEl.innerHTML = '';
    }

    var errEl = document.createElement('div');
    errEl.className = 'error-msg';
    errEl.textContent = text;
    messagesEl.appendChild(errEl);
    scrollToBottom();
    endResponse();
  }

  function scrollToBottom() {
    requestAnimationFrame(function () {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    });
  }

  // ─── Markdown renderer ───
  function renderMarkdown(text) {
    if (!text) return '';

    var html = text;

    // Escape HTML
    html = html.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Fenced code blocks
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function (_, lang, code) {
      var langLabel = lang || 'code';
      var id = 'code-' + Math.random().toString(36).substr(2, 6);
      return '<pre><div class="code-header"><span class="code-lang">' + langLabel +
        '</span><button class="copy-btn" onclick="window._copyCode(\'' + id + '\')">Copy</button></div>' +
        '<code id="' + id + '">' + code.trim() + '</code></pre>';
    });

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Headings
    html = html.replace(/^######\s+(.+)$/gm, '<h6>$1</h6>');
    html = html.replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>');
    html = html.replace(/^####\s+(.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^#\s+(.+)$/gm, '<h1>$1</h1>');

    // Blockquote
    html = html.replace(/^&gt;\s+(.+)$/gm, '<blockquote>$1</blockquote>');

    // Horizontal rule
    html = html.replace(/^---$/gm, '<hr>');

    // Unordered lists
    html = html.replace(/^[-*]\s+(.+)$/gm, '<li>$1</li>');
    html = html.replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');

    // Ordered lists
    html = html.replace(/^\d+\.\s+(.+)$/gm, '<li>$1</li>');

    // Links
    html = html.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');

    // Paragraphs
    html = html.replace(/\n\n+/g, '</p><p>');
    html = '<p>' + html + '</p>';

    // Clean up
    html = html.replace(/<p>\s*<\/p>/g, '');
    html = html.replace(/<p>\s*(<h[1-6]|<pre|<ul|<ol|<blockquote|<hr)/g, '$1');
    html = html.replace(/(<\/h[1-6]>|<\/pre>|<\/ul>|<\/ol>|<\/blockquote>|<hr>)\s*<\/p>/g, '$1');

    return html;
  }

  // ─── Copy code helper ───
  window._copyCode = function (id) {
    var el = document.getElementById(id);
    if (el) {
      navigator.clipboard.writeText(el.textContent || '').then(function () {
        var btn = el.parentElement.querySelector('.copy-btn');
        if (btn) {
          btn.textContent = 'Copied!';
          setTimeout(function () { btn.textContent = 'Copy'; }, 1500);
        }
      });
    }
  };

  // ─── Tool action UI ───
  function showToolStart(tool, args) {
    var el = document.createElement('div');
    el.className = 'tool-action';
    el.id = 'tool-' + Date.now();

    var icon = { createFile: 'new file', editFile: 'editing', readFile: 'reading', listFiles: 'listing', runCommand: 'running' };
    var label = icon[tool] || tool;

    var detail = '';
    if (args && args.filePath) detail = args.filePath;
    else if (args && args.dirPath) detail = args.dirPath;
    else if (args && args.command) detail = args.command;

    el.innerHTML =
      '<div class="tool-icon">&#9881;</div>' +
      '<div class="tool-info">' +
        '<div class="tool-name">' + label + '</div>' +
        '<div class="tool-detail">' + (detail || '') + '</div>' +
      '</div>' +
      '<div class="tool-status tool-running">running...</div>';

    messagesEl.appendChild(el);
    scrollToBottom();
    return el;
  }

  function showToolEnd(tool, success, message) {
    // Find the last tool-action that is still running
    var actions = messagesEl.querySelectorAll('.tool-action');
    var el = actions[actions.length - 1];
    if (el) {
      var statusEl = el.querySelector('.tool-status');
      if (statusEl) {
        statusEl.className = 'tool-status ' + (success ? 'tool-success' : 'tool-error');
        statusEl.textContent = success ? 'done' : 'failed';
      }
    }
    scrollToBottom();
  }

  // ─── Handle messages from extension ───
  window.addEventListener('message', function (event) {
    var msg = event.data;
    switch (msg.type) {
      case 'userMessage':
        addMessage('user', msg.text, msg.code, msg.language);
        break;
      case 'responseStart':
        startResponse();
        break;
      case 'responseChunk':
        appendChunk(msg.text);
        break;
      case 'responseEnd':
        endResponse();
        break;
      case 'toolStart':
        showToolStart(msg.tool, msg.args);
        break;
      case 'toolEnd':
        showToolEnd(msg.tool, msg.success, msg.message);
        break;
      case 'error':
        showError(msg.text);
        break;
      case 'clearChat':
        messagesEl.innerHTML = '';
        if (welcomeEl) {
          messagesEl.appendChild(welcomeEl);
          welcomeEl.style.display = '';
        }
        break;
      case 'healthStatus':
        statusDot.className = 'status-dot ' + (msg.healthy ? 'connected' : 'disconnected');
        statusDot.title = msg.healthy ? 'Connected to agent' : 'Agent not reachable';
        break;
    }
  });

  // ─── Notify extension we're ready ───
  vscode.postMessage({ type: 'ready' });
})();
